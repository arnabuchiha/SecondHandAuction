import {
    Auction,
    AuctionItem,
    ProductStatus,
    ProductQualification,
    AuctionStatus,
    Product,
    Prisma,
} from "@prisma/client";
import prisma from "../config/prisma";
import { logger } from "./Logger";
import { CacheService } from "./CacheService";
import { AuctionItemWithDetails } from "../types/auctionTypes";
import { addDays } from "date-fns";

export interface AuctionItemWithProduct {
    id: string;
    auctionId: string;
    productId: string;
    startingPrice: number;
    endingPrice: number;
    decrementIteration: number;
    sellingPrice: number | null;
    winningBidderUserId: string | null;
    winningBidTime: Date | null;
    createdAt: Date;
    updatedAt: Date;
    // Minimal product fields
    product: { id: string; status: ProductStatus };
}

class AuctionService {
    constructor(private cacheService: CacheService) {}
    //Added for AuctionV2
    async updateProductStatusByAuctionItem(
        auctionItemId: string,
        status: ProductStatus
    ): Promise<void> {
        const ai = await prisma.auctionItem.findUnique({
            where: { id: auctionItemId },
            select: { productId: true },
        });
        if (!ai) return;
        await prisma.product.update({
            where: { id: ai.productId },
            data: { status },
        });
    }

    // Move all UNSOLD products to QUEUED --AuctionV2
    async requeueUnsoldProductsToQueued(auctionId: string): Promise<number> {
        // 1) Do DB changes atomically; only return identifiers
        const { itemIds } = await prisma.$transaction(async (tx) => {
            const unsoldItems = await tx.auctionItem.findMany({
                where: { auctionId, product: { status: ProductStatus.UNSOLD } },
                select: { id: true, productId: true },
            });

            if (unsoldItems.length === 0) {
                return { itemIds: [] as string[] };
            }

            const itemIds = unsoldItems.map((i) => i.id);
            const productIds = unsoldItems.map((i) => i.productId);

            // Mark these auction items as Round-2 (idempotent)
            await tx.auctionItem.updateMany({
                where: { id: { in: itemIds } },
                data: { roundNumber: 2 },
            });

            // Flip UNSOLD -> QUEUED (guard by status so it’s idempotent)
            await tx.product.updateMany({
                where: { id: { in: productIds }, status: ProductStatus.UNSOLD },
                data: { status: ProductStatus.QUEUED },
            });

            return { itemIds };
        });

        // 2) After commit, compute Round-2 ordering from the subset and write cache
        if (!itemIds.length) {
            await this.cacheService.set(`auctionItems2:${auctionId}`, []);
            return 0;
        }

        const orderedIds = await this.buildOrderedIdsByQualification(
            auctionId,
            itemIds,
            ProductStatus.QUEUED
        );

        await this.cacheService.set(`auctionItems2:${auctionId}`, orderedIds);

        // 3) Refresh per-item cache so product.status shows QUEUED immediately
        if (orderedIds.length) {
            const updatedRound2Items = await prisma.auctionItem.findMany({
                where: { id: { in: orderedIds } },
                include: { product: true },
            });
            for (const ai of updatedRound2Items) {
                ai.product.status = ProductStatus.QUEUED;
                await this.cacheService.set(`auctionItem:${ai.id}`, ai);
            }
        }

        return orderedIds.length;
    }

    // For Round-2, drive only items whose product is QUEUED --AuctionV2
    async getQueuedAuctionItemIds(auctionId: string): Promise<string[]> {
        const auctionItemIds = await this.cacheService.get<string[]>(
            `auctionItems2:${auctionId}`
        );
        if (auctionItemIds && auctionItemIds.length > 0) return auctionItemIds;
        return [];
    }

    /**
     * Get auction data from Redis cache based on auctionId
     * @param auctionId
     */
    async getAuctionInfoById(auctionId: string): Promise<Auction | null> {
        try {
            const auctionData: Auction | null =
                await this.cacheService.get<Auction>("auction:" + auctionId);
            return auctionData;
            // return auctionData?.find((item) => item.id === auctionId) || null;
        } catch (err) {
            logger.error(`Error fetching auction info: ${err}`);
            return null;
        }
    }
    async getAuctionItems(
        auctionId: string
    ): Promise<AuctionItemWithDetails[] | null> {
        const auctionItemIds = await this.cacheService.get<string[]>(
            // `auctionListings_${auctionId}`,
            `auctionItems:${auctionId}`
        );
        if (!auctionItemIds) return null;
        //TODO: Add db call
        const result: AuctionItemWithDetails[] = [];
        for (const auctionItemId of auctionItemIds) {
            const auctionItem =
                await this.cacheService.get<AuctionItemWithDetails>(
                    "auctionItem:" + auctionItemId
                );
            if (!auctionItem) {
                //TODO: Get from Db
                continue;
            }
            result.push(auctionItem);
        }
        return result;
    }
    updateAuction = async (auctionId: string, dateTime: Date) => {
        logger.info(`Auction updated successfully: ${dateTime}`);

        const auction = await prisma.auction.update({
            data: { startTime: dateTime },
            where: { id: auctionId },
        });
        logger.info(`Auction updated successfully ${auction}`);
    };

    /**
     * Update Auction Items in Cache for auction start
     * @param auctionId
     */

    insertAuctionItemsInCache = async (auctionId: string) => {
        const sortedAuctions: AuctionItemWithDetails[] = [];
        /*
        This sorting order is maintained here.
        Auctions are fetched according to the sections and even within the section, we try to maintain
        the max price item first. We insert the auction item in cache according to the  order specified.
        */
        try {
            await this.insertAuctionInCache(auctionId);
            const results = await Promise.all(
                Object.entries(ProductQualification).map(([key, value]) =>
                    prisma.auctionItem.findMany({
                        where: { auctionId, product: { qualification: value } },
                        orderBy: { startingPrice: "desc" },
                        include: { product: true },
                    })
                )
            );

            results.forEach((auctionItems) => {
                sortedAuctions.push(
                    ...auctionItems.map((auctionItem) => {
                        //TODO Needs review
                        auctionItem.product.status = ProductStatus.QUEUED;
                        return auctionItem;
                    })
                );
            });
            const auctionItemIds = [];
            for (const auctionItem of sortedAuctions) {
                auctionItemIds.push(auctionItem.id);
                await this.cacheService.set(
                    "auctionItem:" + auctionItem.id,
                    auctionItem
                );
            }
            //Store the ids of all auctionItems in a new cache set
            await this.cacheService.set(
                "auctionItems:" + auctionId,
                auctionItemIds
            );
            return sortedAuctions;
        } catch (err) {
            logger.error(`Error fetching auction items: ${err}`);
        }
    };
    buildOrderedIdsByQualification = async (
        auctionId: string,
        allowedItemIds?: string[],
        statusFilter?: ProductStatus
    ): Promise<string[]> => {
        const ordered: string[] = [];
        const results = await Promise.all(
            Object.entries(ProductQualification).map(([key, qualification]) =>
                prisma.auctionItem.findMany({
                    where: {
                        auctionId,
                        ...(allowedItemIds
                            ? { id: { in: allowedItemIds } }
                            : {}),
                        product: {
                            ...(statusFilter ? { status: statusFilter } : {}),
                            qualification,
                        },
                    },
                    orderBy: [
                        { startingPrice: "desc" },
                        { createdAt: "asc" }, // stable tie-breaker
                    ],
                    select: { id: true },
                })
            )
        );

        results.forEach((items) => ordered.push(...items.map((i) => i.id)));
        return ordered;
    };
    /**
     * Moves all `IN_AUCTION` products to `QUEUED` in the database
     * and caches only those updated auction items.
     *
     * @param auctionId - The ID of the auction
     * @returns {Promise<string>} - Success or failure message
     */
    async queueInAuctionItemsInDBAndCache(
        auctionId: string,
        isRecovery: boolean = false
    ): Promise<string> {
        try {
            await this.insertAuctionInCache(auctionId);

            // 1) Detect current round from DB (cached auction has it too)
            const auction = await prisma.auction.findUnique({
                where: { id: auctionId },
                select: { id: true, auctionRound: true },
            });
            const currentRound = auction?.auctionRound ?? 1;

            // 2) Build the candidate set of auctionItem ids for this round
            //    - R1: IN_AUCTION (unless recovery, we’ll still pick the same set but won’t update DB status)
            //    - R2: QUEUED   (unsold moved to QUEUED earlier via requeueUnsoldProductsToQueued)
            let candidateItems: { id: string; productId: string }[] = [];

            if (currentRound === 1) {
                if (!isRecovery) {
                    candidateItems = await prisma.auctionItem.findMany({
                        where: {
                            auctionId,
                            product: { status: ProductStatus.IN_AUCTION },
                        },
                        select: { id: true, productId: true },
                    });

                    if (candidateItems.length === 0) {
                        logger.warn(
                            `No IN_AUCTION items found for round 1 (auction ${auctionId}).`
                        );
                        return `No auction items were moved to QUEUED for auction ID: ${auctionId}.`;
                    }

                    // 3) Move them to QUEUED in DB (only in live start, not on recovery)
                    const updated = await prisma.product.updateMany({
                        where: {
                            id: { in: candidateItems.map((i) => i.productId) },
                        },
                        data: { status: ProductStatus.QUEUED },
                    });
                    if (updated.count === 0) {
                        logger.warn(
                            `Round 1 updateMany returned 0 for auction ${auctionId}.`
                        );
                        return `No products updated for auction ID: ${auctionId}.`;
                    }
                } else {
                    // Recovery → do not mutate DB; just rehydrate all items for this auction
                    candidateItems = await prisma.auctionItem.findMany({
                        where: { auctionId },
                        select: { id: true, productId: true },
                    });
                }

                // 4) Rebuild ROUND-1 ordering, but only include items that are now QUEUED
                const allowedIds = candidateItems.map((i) => i.id);
                const orderedIds = await this.buildOrderedIdsByQualification(
                    auctionId,
                    allowedIds,
                    ProductStatus.QUEUED
                );

                // 5) Cache: per-item + the round-1 list
                const updatedAuctionItems = await prisma.auctionItem.findMany({
                    where: { id: { in: orderedIds } },
                    include: { product: true },
                });

                for (const ai of updatedAuctionItems) {
                    // ensure cached object shows QUEUED (on recovery they already are)
                    ai.product.status = ProductStatus.QUEUED;
                    await this.cacheService.set("auctionItem:" + ai.id, ai);
                }

                await this.cacheService.set(
                    "auctionItems:" + auctionId,
                    orderedIds
                );

                logger.info(
                    `Queued ${orderedIds.length} items (Round 1) for auction ${auctionId}.`
                );
                return `Successfully queued ${orderedIds.length} auction items for auction ID: ${auctionId}.`;
            }

            // === ROUND 2 ===
            // At this point, UNSOLD from R1 should already be set to QUEUED (via requeueUnsoldProductsToQueued)
            // For recovery, we do NOT touch DB — we just read & order QUEUED items.
            const queuedItems = await prisma.auctionItem.findMany({
                where: { auctionId, product: { status: ProductStatus.QUEUED } },
                select: { id: true },
            });
            const round2Ids = queuedItems.map((i) => i.id);

            // 6) Build ROUND-2 ordering (exact same grouping & sorting as R1)
            const orderedRound2Ids = await this.buildOrderedIdsByQualification(
                auctionId,
                round2Ids,
                ProductStatus.QUEUED
            );

            // 7) Cache per-item and the round-2 list key too (so recovery has a stable pointer)
            const updatedRound2Items = await prisma.auctionItem.findMany({
                where: { id: { in: orderedRound2Ids } },
                include: { product: true },
            });

            for (const ai of updatedRound2Items) {
                ai.product.status = ProductStatus.QUEUED;
                await this.cacheService.set("auctionItem:" + ai.id, ai);
            }

            // Keep both lists:
            // - auctionItems:<id>    → R1 view (kept for reference)
            // - auctionItems2:<id>   → R2 list (what your engine reads for round 2 or what recovery can use)
            await this.cacheService.set(
                "auctionItems2:" + auctionId,
                orderedRound2Ids
            );

            logger.info(
                `Rebuilt Round 2 queue with ${orderedRound2Ids.length} items for auction ${auctionId}.`
            );
            return `Successfully prepared ${orderedRound2Ids.length} Round-2 items for auction ID: ${auctionId}.`;
        } catch (err) {
            logger.error(
                `Error queuing auction items for auction ID: ${auctionId} ::: ${err}`
            );
            return `Error queuing auction items for auction ID: ${auctionId}.`;
        }
    }

    /**
     * Remove auction Items from Cache and remove auction from cache
     * @param auctionId
     */
    deleteAuctionItemsFromCacheAndDB = async (auctionId: string) => {
        // Step 1: Fetch auction item IDs from cache
        const auctionItemIds = await this.cacheService.get<
            string[] | undefined
        >(`auctionItems:${auctionId}`);

        if (!auctionItemIds || auctionItemIds.length === 0) {
            return null; // No auction items found, exit early
        }

        // Step 2: Delete auction items from database first
        try {
            await prisma.auctionItem.deleteMany({
                where: { id: { in: auctionItemIds } },
            });
        } catch (error) {
            console.error(`Error deleting auction items from DB: ${error}`);
            throw new Error("Database deletion failed. Cache not modified.");
        }

        // Step 3: Delete auction items from cache
        for (const auctionItemId of auctionItemIds) {
            await this.cacheService.delete(`auctionItem:${auctionItemId}`);
        }

        // Step 4: Delete auction items reference from cache
        await this.cacheService.delete(`auctionItems:${auctionId}`);
        await this.cacheService.delete(`auctionItems2:${auctionId}`);
        // Step 5: Remove auction from cache (if necessary)
        await this.removeAuctionFromCache(auctionId);
    };

    getOngoingAuctions = async () => {
        let ongoingAuctions = await this.cacheService.get<string[] | null>(
            "ongoingAuctions"
        );

        if (!ongoingAuctions || ongoingAuctions.length <= 0) {
            const auctions = await prisma.auction.findMany({
                where: { status: AuctionStatus.ONGOING },
                select: { id: true },
            });
            ongoingAuctions = auctions.map((a) => a.id);
            await this.cacheService.set("ongoingAuctions", ongoingAuctions);
        }
        return ongoingAuctions;
    };
    insertOngoingAuction = async (auctionId: string) => {
        const ongoingAuctions = await this.cacheService.get<string[] | null>(
            "ongoingAuctions"
        );
        if (!ongoingAuctions) {
            await this.cacheService.set("ongoingAuctions", [auctionId]);
        } else {
            await this.cacheService.set("ongoingAuctions", [
                ...ongoingAuctions,
                auctionId,
            ]);
        }
    };
    removeOngoingAuction = async (auctionId: string) => {
        let ongoingAuctions = await this.cacheService.get<string[] | null>(
            "ongoingAuctions"
        );
        if (!ongoingAuctions) {
            return;
        } else {
            ongoingAuctions = ongoingAuctions.filter((item) => {
                return item !== auctionId;
            });
            await this.cacheService.set("ongoingAuctions", ongoingAuctions);
        }
    };
    getAuctionItemIds = async (auctionId: string) => {
        const auctionItemIds = await this.cacheService.get<string[]>(
            `auctionItems:${auctionId}`
        );
        if (auctionItemIds && auctionItemIds.length > 0) return auctionItemIds;
        return [];
    };
    getAuctionRoundNumber = async (auctionId: string) => {
        let roundNumber = await prisma.auction.findUnique({
            select: {
                auctionRound: true,
            },
            where: {
                id: auctionId,
            },
        });
        return roundNumber?.auctionRound;
    };
    getAuctionItem = async (auctionItemId: string) => {
        let auctionItem = await this.cacheService.get<AuctionItemWithDetails>(
            "auctionItem:" + auctionItemId
        );
        if (!auctionItem) {
            auctionItem = await prisma.auctionItem.findUnique({
                where: { id: auctionItemId },
                include: { product: true },
            });
            this.cacheService.set("auctionItem:" + auctionItemId, auctionItem);
            return auctionItem;
        }
        return auctionItem;
    };
    insertAuctionInCache = async (auctionId: string) => {
        const auction = await prisma.auction.findUnique({
            where: { id: auctionId },
        });
        await this.cacheService.set("auction:" + auctionId, auction);
    };
    removeAuctionFromCache = async (auctionId: string) => {
        await this.cacheService.delete("auction:" + auctionId);
    };
    updateAuctionItemStatus = async (
        auctionItemId: string,
        status: ProductStatus
    ): Promise<AuctionItemWithProduct | null> => {
        try {
            // 1. Update the related product's status via nested update
            const updatedAuctionItem = await prisma.auctionItem.update({
                where: { id: auctionItemId },
                data: { product: { update: { status } } },
                // 2. Select the AuctionItem fields + minimal product info (id, status)
                select: {
                    id: true,
                    auctionId: true,
                    productId: true,
                    startingPrice: true,
                    endingPrice: true,
                    decrementIteration: true,
                    sellingPrice: true,
                    winningBidderUserId: true,
                    winningBidTime: true,
                    createdAt: true,
                    updatedAt: true,
                    product: { select: { id: true, status: true } },
                },
            });

            // 3. If the update succeeded, sync with cache
            if (updatedAuctionItem) {
                // 3a. Fetch the existing AuctionItem from cache (if it exists)
                const auctionItemInCache =
                    await this.cacheService.get<AuctionItemWithProduct>(
                        `auctionItem:${auctionItemId}`
                    );

                // 3b. If we have it in cache already, just overwrite the product.status
                if (auctionItemInCache && updatedAuctionItem.product?.status) {
                    auctionItemInCache.product.status =
                        updatedAuctionItem.product.status;
                    // Optionally update other fields here if you need them in the cache
                    // e.g., auctionItemInCache.winningBidTime = updatedAuctionItem.winningBidTime;
                    // ...

                    await this.cacheService.set<AuctionItemWithProduct>(
                        `auctionItem:${auctionItemId}`,
                        auctionItemInCache
                    );
                } else {
                    // Otherwise, just set the whole updated item in the cache
                    await this.cacheService.set<AuctionItemWithProduct>(
                        `auctionItem:${auctionItemId}`,
                        updatedAuctionItem
                    );
                }
            }

            return updatedAuctionItem;
        } catch (error) {
            logger.error(`Error updating auction item: ${error}`);
            // rethrow or return null, based on your error-handling strategy
            return null;
        }
    };

    advanceAuctionRound = async (auctionId: string): Promise<number> => {
        // read current round
        const a = await prisma.auction.findUnique({
            where: { id: auctionId },
            select: { id: true, auctionRound: true },
        });
        if (!a) throw new Error(`Auction ${auctionId} not found`);

        // business rule: only 2 rounds (R1 -> R2). If you have a maxRounds column, use that instead.
        if (a.auctionRound >= 2) {
            // no-op; already at last round
            return a.auctionRound;
        }

        // optimistic, atomic update to avoid race conditions
        const updated = await prisma.auction.update({
            where: { id: auctionId },
            data: { auctionRound: { increment: 1 } },
            select: { auctionRound: true },
        });

        // cache sync
        // await this.cacheService.set(`auction:${auctionId}`, {
        //   ...(await this.cacheService.get(`auction:${auctionId}`)),
        //   auctionRound: updated.auctionRound,
        // });

        logger.info(
            `Auction ${auctionId} advanced to round ${updated.auctionRound}`
        );
        return updated.auctionRound;
    };

    /**
     * Mark AuctionItem sold in both cache and DB
     * @param auctionId
     * @param auctionItemId
     * @param winningBidderUserId
     * @param bidderMeta
     */

    markAuctionItemSoldAndPlaceOrder = async (
        auctionId: string,
        auctionItemId: string,
        winningBidderUserId: string,
        bidderMeta: any
    ) => {
        try {
            const auctionItem = await prisma.auctionItem.findUnique({
                where: { id: auctionItemId },
                include: {
                    product: true, // Include related product
                },
            });

            if (!auctionItem || !auctionItem.product) {
                console.error("Auction item or associated product not found");
                return;
            }
            const auctionOperationalCost = await prisma.auction.findUnique({
                where: { id: auctionId },
                select: { operationalCost: true },
            });

            //check for duplicate order
            const existingOrder = await prisma.order.findFirst({
                where: {
                    productID: auctionItem.product.id,
                },
            });

            if (existingOrder) {
                logger.error(
                    `Order already exists for product ${auctionItem.product.id}`
                );
                throw new Error("An order already exists for this product");
            }

            // Create the order with all required fields
            await prisma.order.create({
                data: {
                    buyerUserId: winningBidderUserId,
                    productID: auctionItem.product.id,
                    auctionId: auctionId,
                    status: "ORDER_PLACED",
                    totalAmount: bidderMeta.price,
                    operationCost: auctionOperationalCost?.operationalCost || 0, // Default or calculated value
                    deliveryDate: addDays(new Date(), 7), // Default or provided
                    deliveryAddress: "", // Provide appropriate address
                    deliveryCost: 0, // Default or calculated
                    deliveryStatus: "PENDING", // Default delivery status
                    paymentMethod: "BANK_TRANSFER", // Default or provided
                    paymentStatus: "PENDING", // Default payment status
                },
            });

            // Update the related product's status to SOLD
            await prisma.product.update({
                where: { id: auctionItem.product.id },
                data: { status: ProductStatus.SOLD },
            });

            // Update auction item fields
            const updatedAuctionItem = await prisma.auctionItem.update({
                where: { id: auctionItemId },
                data: {
                    winningBidTime: new Date(),
                    winningBidderUserId: winningBidderUserId,
                    sellingPrice: bidderMeta.price,
                },
                include: { product: true },
            });

            // Update cache
            await this.cacheService.set(
                "auctionItem:" + auctionItemId,
                updatedAuctionItem
            );
        } catch (err) {
            console.error("Error updating auction item: " + err);
            return;
        }
    };

    updateAuctionStatusByRoomId = async (
        auctionId: string,
        status: AuctionStatus
    ): Promise<boolean> => {
        try {
            // Check if auctionId (roomId) is valid
            const auction = await prisma.auction.findUnique({
                where: { id: auctionId },
            });

            if (!auction) {
                logger.warn(`Auction with ID ${auctionId} not found.`);
                return false;
            }

            // Check if the provided status is valid
            if (!Object.values(AuctionStatus).includes(status)) {
                logger.warn(`Invalid auction status: ${status}.`);
                return false;
            }

            // Update the auction status in DB
            const updatedAuction = await prisma.auction.update({
                where: { id: auctionId },
                data: { status: status },
            });

            logger.info(
                `Auction ID ${auctionId} status updated successfully to ${status}`
            );
            return true;
        } catch (error) {
            logger.error(
                `Error updating auction status for ID ${auctionId}:, ${error}`
            );
            return false;
        }
    };

    /**
     * Cancel products that are currently in progress (queued state)
     * @param auctionId - The ID of the auction
     * @returns {Promise<number>} - Number of products updated to CANCELLED
     */
    async cancelInProgressProducts(auctionId: string): Promise<number> {
        try {
            // Retrieve auctionItemIds from cache
            const auctionItemIds = await this.cacheService.get<string[]>(
                `auctionItems:${auctionId}`
            );

            if (!auctionItemIds || auctionItemIds.length === 0) {
                logger.warn(
                    `No auction items found for auction ID: ${auctionId}`
                );
                return 0;
            }

            // Find auction items in QUEUED state
            const queuedItems = await prisma.auctionItem.findMany({
                where: {
                    id: { in: auctionItemIds },
                    product: { status: ProductStatus.QUEUED },
                },
                select: { id: true, productId: true },
            });

            if (queuedItems.length === 0) {
                logger.warn(
                    `No auction items in QUEUED state found for auction ID: ${auctionId}`
                );
                return 0;
            }

            const productIdsToCancel = queuedItems.map(
                (item) => item.productId
            );

            // Update product statuses to CANCELLED
            const updatedProducts = await prisma.product.updateMany({
                where: { id: { in: productIdsToCancel } },
                data: { status: ProductStatus.CANCELLED },
            });

            logger.info(
                `${updatedProducts.count} product(s) moved to CANCELLED state for auction ID: ${auctionId}.`
            );

            return updatedProducts.count;
        } catch (error) {
            logger.error(
                `Error cancelling in-progress products for auction ID ${auctionId}:,
        ${error}`
            );
            return 0;
        }
    }

    updateAuctionItemPrice = async (
        auctionItemId: string,
        startingPrice: number
    ) => {
        await prisma.auctionItem.update({
            where: { id: auctionItemId },
            data: { startingPrice: startingPrice },
        });
    };

    async updateAuctionProductIds(auctionId: string): Promise<void> {
        try {
            // Retrieve products with SOLD status
            const soldProducts = await prisma.product.findMany({
                where: { auctionId: auctionId, status: ProductStatus.SOLD },
                select: { id: true },
            });

            // Retrieve products with CANCELLED status
            const cancelledProducts = await prisma.product.findMany({
                where: {
                    auctionId: auctionId,
                    status: ProductStatus.CANCELLED,
                },
                select: { id: true },
            });

            // Retrieve products that are neither SOLD nor CANCELLED (i.e., unsold)
            const unsoldProducts = await prisma.product.findMany({
                where: {
                    auctionId: auctionId,
                    status: {
                        notIn: [ProductStatus.SOLD, ProductStatus.CANCELLED],
                    },
                },
                select: { id: true },
            });

            // Map the product objects to an array of product IDs
            const soldProductIds = soldProducts.map((p) => p.id);
            const cancelledProductIds = cancelledProducts.map((p) => p.id);
            const unsoldProductIds = unsoldProducts.map((p) => p.id);

            // Update the auction record with the new product ID arrays
            await prisma.auction.update({
                where: { id: auctionId },
                data: { soldProductIds, cancelledProductIds, unsoldProductIds },
            });

            logger.info(
                `Auction ${auctionId} updated with ${soldProductIds.length} sold, ${cancelledProductIds.length} cancelled, and ${unsoldProductIds.length} unsold product IDs.`
            );
        } catch (error) {
            logger.error(
                `Error updating auction product IDs for auction ${auctionId}:,
        ${error}`
            );
            throw error;
        }
    }
    async updateAuctionProductCounts(auctionId: string): Promise<void> {
        try {
            // Count the number of products with status SOLD for the given auction
            const soldCount = await prisma.product.count({
                where: { auctionId: auctionId, status: ProductStatus.SOLD },
            });

            // Count the number of products that do NOT have status SOLD (all other statuses)
            const unsoldCount = await prisma.product.count({
                where: {
                    auctionId: auctionId,
                    status: { not: ProductStatus.SOLD },
                },
            });

            // Update the auction record with the new sold and unsold counts
            await prisma.auction.update({
                where: { id: auctionId },
                data: {
                    soldCount: soldCount,
                    unsoldCount: unsoldCount,
                } as Prisma.AuctionUncheckedUpdateInput,
            });

            logger.info(
                `Auction ${auctionId} updated: soldCount=${soldCount}, unsoldCount=${unsoldCount}.`
            );
        } catch (error) {
            logger.error(
                `Error updating auction counts for auction ID ${auctionId}:,
        ${error}`
            );
            throw error;
        }
    }
}
export default AuctionService;
