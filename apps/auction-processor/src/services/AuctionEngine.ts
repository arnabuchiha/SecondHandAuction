import {
    AuctionCache,
    BidderMeta,
    AuctionMeta,
    Listing,
} from "../interfaces/interfaceTypes";
import { logger } from "./Logger";
import { CacheService } from "./CacheService";
import { RedisEventHandler } from "./RedisEventHandler";
import { AuctionMetadataService } from "./AuctionMetadataService";
import AuctionService from "./AuctionService";
import { Auction, AuctionStatus, ProductStatus } from "@prisma/client";
import Redis from "ioredis";
import SellerService from "./SellerService";
import { AuctionCacheService } from "./AuctionCacheService";
import { createLock, Lock } from "../config/MutexLock";

interface DelayOptions {
    intervalBetweenProducts: number;
    intervalBetweenSections: number;
}

/**
 * The AuctionEngine class orchestrates the running of auctions. It handles
 * starting the auction, processing bids, switching to the next product,
 * marking products as sold/unsold, and ultimately ending the auction.
 *
 * It relies on:
 * - `RedisCacheService` for reading/writing auction state to a Redis cache.
 * - `RedisEventHandler` for publishing/subscribing to events.
 * - `AuctionMetadataService` for managing current auction metadata.
 * - `AuctionService` for fetching auction and listing data from a database or other storage.
 *
 * TODO: Review if additional DB persistence steps are needed (like final auction summary saving).
 */
export class AuctionEngine {
    private readonly redisEventHandler: RedisEventHandler;
    private readonly redisClientInstance: Redis;
    private readonly auctionMetadataService: AuctionMetadataService;
    private readonly intervalCache: Record<string, NodeJS.Timeout>;
    private readonly mutexLock: Lock;
    private readonly sellerServiceInstance: SellerService;
    private readonly auctionCacheService: AuctionCacheService;

    constructor(
        private readonly redisCacheService: CacheService,
        private auctionService: AuctionService
    ) {
        logger.info("Initializing Auction Server...");
        // console.log(Redlock);

        this.sellerServiceInstance = new SellerService();

        // Set up services
        this.auctionMetadataService = new AuctionMetadataService(
            this.redisCacheService
        );

        // Create the Redis event handler and attach listeners
        this.redisEventHandler = new RedisEventHandler(
            this.handlePlaceBid.bind(this)
        );
        this.redisEventHandler.subscribeToChannels();
        this.redisEventHandler.attachListeners();

        this.redisClientInstance = this.redisCacheService.getClient();
        this.mutexLock = createLock();
        this.auctionCacheService = new AuctionCacheService();

        // Cache to store intervals per room (to handle price decrement intervals)
        this.intervalCache = {};
    }

    /**
     * Starts the auction in the specified room by:
     * 1. Getting auction data from the service.
     * 2. Publishing a "start" event to all connected clients in the room.
     * 3. Scheduling the preparation of the first product (with delays).
     *
     * @param auctionId - The ID of the auction.
     * @param roomId - The ID of the room where the auction is held.
     */
    public async startAuctionInRoom(
        auctionId: string,
        roomId: string
    ): Promise<void> {
        try {
            logger.info(`Starting auction ${auctionId} in room ${roomId}`);
            /**
             * Insert Auction Items and auction meta in cache
             */
            const ongoingAuctions =
                await this.auctionService.getOngoingAuctions();
            if (!ongoingAuctions || ongoingAuctions.indexOf(auctionId) == -1) {
                await this.auctionService.insertOngoingAuction(auctionId);
                await this.auctionService.queueInAuctionItemsInDBAndCache(
                    auctionId
                );
                await this.auctionMetadataService.insertAuctionMetaForDay(
                    auctionId
                );
            } else {
                await this.auctionService.queueInAuctionItemsInDBAndCache(
                    auctionId,
                    true
                );
                await this.auctionMetadataService.insertAuctionMetaForDay(
                    auctionId,
                    true
                );
                logger.info(`Previous ongoing auction found: ${auctionId}`);
            }

            // Fetch auction data (this would include intervals, decrement prices, etc.)
            const auctionData =
                await this.auctionService.getAuctionInfoById(auctionId);
            if (!auctionData) {
                logger.warn(`No auction data found for auctionId ${auctionId}`);
                return;
            }

            await this.auctionService.updateAuctionStatusByRoomId(
                auctionId,
                AuctionStatus.ONGOING
            );

            // Notify clients that the auction has started
            await this.redisEventHandler.publishAuctionStart(roomId);

            // Schedule the preparation of the first product in this room after the initial delays
            await this.prepareNextProductInRoomIdWithDelay(roomId, auctionId, {
                intervalBetweenProducts: auctionData.intervalBetweenProducts,
                intervalBetweenSections: auctionData.intervalBetweenSections,
            });
        } catch (error) {
            logger.error(`Error in startAuctionInRoom: ${error}`);
        }
    }
    public recoverOngoingAuction = async () => {
        try {
            const ongoingAuctions =
                await this.auctionService.getOngoingAuctions();
            if (!ongoingAuctions || ongoingAuctions.length === 0) {
                return;
            } else {
                ongoingAuctions.forEach((auctionId) => {
                    this.startAuctionInRoom(auctionId, auctionId);
                });
            }
        } catch (error) {
            logger.error(error);
        }
    };
    private handlePlaceBid = async (roomId: string, bidderMeta: BidderMeta) => {
        const lockKey = `lock:auction:${bidderMeta.listingId}`;
        const lockDuration = 5000; // 5 seconds as a fallback

        let lock: any = null;

        try {
            logger.debug(
                `Handling place bid in room ${roomId} with meta: ${JSON.stringify(bidderMeta)}`
            );

            // Manually acquire the lock (no retry to fail fast if lock is held)
            // If another user has the lock, this call will throw immediately.
            /*
            Once the lock is acquired for a given key(here key is having a unique
            listingId which identifies which listing was the bid for. If again one more user tries to
            make a bid for the same listing then the lock won't allow it. Hence, preventing the race condition
            */
            lock = await this.mutexLock.acquireOrFail(lockKey, lockDuration);

            // Extract fields
            const { listingId, auctionId } = bidderMeta;

            //Checking multiple conditions before declaring the bid as a valid one.

            // 1. Fetch auction listings
            const auctionListings =
                await this.auctionService.getAuctionItems(auctionId);
            if (!auctionListings || auctionListings.length === 0) {
                logger.warn(`No listings found for auctionId ${auctionId}`);
                return;
            }

            // 2. Find the specific listing being bid on
            const auctionListingForBid = auctionListings.find(
                (item) => item.id === listingId
            );
            if (!auctionListingForBid) {
                logger.warn(
                    `Listing ${listingId} not found in auction ${auctionId}`
                );
                return;
            }

            // 3. Get auction data
            const auctionData =
                await this.auctionService.getAuctionInfoById(auctionId);
            if (!auctionData) {
                logger.warn(`No auction data found for auctionId ${auctionId}`);
                return;
            }

            // 4. Find the item index
            const itemIndex = auctionListings.findIndex(
                (item) => item.id === listingId
            );
            if (itemIndex === -1) {
                logger.warn(
                    `Listing ${listingId} index not found in auction ${auctionId}`
                );
                return;
            }

            // 5. Get current auction meta
            const auctionMeta =
                await this.auctionMetadataService.getCurrentAuctionMeta(roomId);
            if (!auctionMeta) {
                logger.warn(`No current auction meta found for room ${roomId}`);
                return;
            }

            // 6. Ensure the listing is in QUEUED state
            if (auctionMeta.status !== "QUEUED") {
                logger.warn(
                    `Listing is not in QUEUED state for room ${roomId}`
                );
                return;
            }

            // 7. Verify that the listing/auction match
            if (
                auctionMeta.listingId !== listingId ||
                auctionMeta.auctionId !== auctionId
            ) {
                logger.warn(
                    `Bid for listing ${listingId} does not match current listing ${auctionMeta.listingId}`
                );
                return;
            }

            // 8. Set current price from auction meta to the bidderMeta
            bidderMeta.price = auctionMeta.currentPrice;

            auctionMeta.lastItemSold = true;
            // set AuctionMeta lastItemSold to false --
            await this.auctionMetadataService.updateAuctionMeta(auctionMeta);

            // 9. Mark as sold and notify
            const updateStatus =
                await this.markCurrentListingSoldAndNotifyUsers(
                    listingId,
                    itemIndex,
                    roomId,
                    bidderMeta
                );

            // 10. If success, prepare the next product
            if (updateStatus) {
                await this.prepareNextProductInRoomIdWithDelay(
                    roomId,
                    auctionId,
                    {
                        intervalBetweenProducts:
                            auctionData.intervalBetweenProducts,
                        intervalBetweenSections:
                            auctionData.intervalBetweenSections,
                    }
                );
            }
        } catch (error: any) {
            // If we failed to acquire the lock (e.g., another user owns it),
            // redlock throws an error (usually "ExecutionError" or similar).
            if (error.message === "ExecutionError") {
                logger.warn(
                    `Failed to acquire lock for listing ${bidderMeta.listingId}. Another user likely already placed a bid.`
                );
                // We return here so we don't proceed with the update logic.
                return;
            }

            // Otherwise, log and re-throw unexpected errors
            logger.error(`Error in handlePlaceBid: ${error}`);
            throw error;
        } finally {
            // We release the lock ONLY after our code finishes (success or error).
            if (lock) {
                try {
                    await lock.release();
                    logger.debug(
                        `Lock released for listing ${bidderMeta.listingId}`
                    );
                } catch (releaseError) {
                    logger.error(
                        `Error releasing the lock for listing ${bidderMeta.listingId}: ${releaseError}`
                    );
                }
            }
        }
    };

    /**
     * Marks the current listing as SOLD, updates the listing with the winning bidder information,
     * notifies all connected clients, and updates the DB status.
     *
     * @param auctionItemId
     * @param itemIndex - The index of the sold item in the `auctionItems` array.
     * @param roomId - The ID of the room where the auction is held.
     * @param bidderMeta - Metadata about the bidder who won.
     * @returns A boolean indicating whether the update was successful.
     */
    private async markCurrentListingSoldAndNotifyUsers(
        auctionItemId: string,
        itemIndex: number,
        roomId: string,
        bidderMeta: BidderMeta
    ): Promise<boolean> {
        try {
            logger.debug(`Marking listing at index ${itemIndex} as SOLD.`);
            const { userId, socketId, listingId, price, auctionId } =
                bidderMeta;
            this.clearExistingInterval(roomId);

            // Store the updated state back into the cache (if needed)
            await this.auctionService.markAuctionItemSoldAndPlaceOrder(
                auctionId,
                auctionItemId,
                userId,
                bidderMeta
            );

            // Update the database with the new status
            //AuctionV1
            // await this.auctionService.updateAuctionItemStatus(
            //     auctionItemId,
            //     ProductStatus.SOLD
            // );
            //Auction-v2
            await this.auctionService.updateProductStatusByAuctionItem(
                auctionItemId,
                ProductStatus.SOLD
            );
            
            // Remove from Round-2 cache if it was there
            // this.auctionCacheService.removeFromRound2Cache(auctionId, auctionItemId);

            // Notify all participants that the product was sold
            await this.redisEventHandler.publishProductSold(
                roomId,
                userId,
                socketId,
                price,
                listingId
            );

            logger.info(
                `Listing ${listingId} sold to user ${userId} for price ${price}`
            );
            return true;
        } catch (err) {
            logger.error(
                `Error in markCurrentListingSoldAndNotifyUsers: ${err}`
            );
            return false;
        }
    }

    /**
     * Marks the current listing as UNSOLD if it does not meet the minimum price
     * and notifies participants that no one won the product.
     *
     * @param roomId - The ID of the room where the auction is held.
     * @param auctionId - The ID of the auction.
     * @param listingIndex - The index of the listing to be marked UNSOLD.
     */
    private async markCurrentListingUnsold(
        roomId: string,
        auctionId: string,
        listingIndex: number
    ): Promise<void> {
        try {
            logger.debug(`Marking listing at index ${listingIndex} as UNSOLD.`);
            const auctionMeta = await this.auctionMetadataService.getCurrentAuctionMeta(roomId);
            const currentRound = auctionMeta?.currentRoundNumber ?? 1;

            const auctionItems =
                await this.auctionService.getAuctionItems(auctionId);
            if (auctionItems && auctionItems[listingIndex]) {
                auctionItems[listingIndex].product.status =
                    ProductStatus.UNSOLD;

                // Update DB status
                //AuctionV1
                // await this.auctionService.updateAuctionItemStatus(
                //     auctionItems[listingIndex].id,
                //     ProductStatus.UNSOLD
                // );

                //AuctionV2

                await this.auctionService.updateProductStatusByAuctionItem(
                    auctionItems[listingIndex].id,
                    ProductStatus.UNSOLD
                );

                // Notify participants that the product was not sold
                await this.redisEventHandler.publishProductUnSold(roomId);

                // Push to Round-2 cache only if this is Round-1
                if (currentRound === 1) {
                    const unsoldItemId = auctionItems[listingIndex].id;
                    this.auctionCacheService.pushToRound2Cache(auctionId, unsoldItemId);
                    logger.info(`Added unsold item ${unsoldItemId} to Round-2 cache`);
                }

                logger.info(`Listing at index ${listingIndex} is now UNSOLD.`);
            }
        } catch (error) {
            logger.error(`Error marking listing as UNSOLD: ${error}`);
        }
    }

    /**
     * Prepares the next product in the given room after specified delays.
     * This involves:
     * 1. Waiting a short delay.
     * 2. Announcing that we're preparing the next product.
     * 3. After another delay, calling `prepareNextProductInRoomId` to move on.
     *
     * @param roomId - The ID of the room where the auction is held.
     * @param auctionId - The ID of the auction.
     * @param delayOptions - Options for delays between products and sections.
     */
    private async prepareNextProductInRoomIdWithDelay(
        roomId: string,
        auctionId: string,
        delayOptions: DelayOptions
    ): Promise<void> {
        logger.debug(
            `Scheduling next product preparation in room ${roomId} with delays: ${JSON.stringify(
                delayOptions
            )}`
        );

        // First, a short fixed delay before announcing preparation
        setTimeout(async () => {
            await this.redisEventHandler.publishPreparingNext(roomId);

            // After publishing preparation message, wait for the intervalBetweenProducts before showing next product
            // setTimeout(async () => {
            // await this.prepareNextProductInRoomId(roomId, auctionId,delayOptions);
            // }, delayOptions.intervalBetweenProducts * 1000);

            await this.prepareNextProductInRoomId(
                roomId,
                auctionId,
                delayOptions
            );
        }, 2000);
    }

    /**
     * Prepares the next product to be auctioned in the room. This involves:
     * 1. Stopping any price decrement interval of the previous product.
     * 2. Checking if we've reached the last product; if so, end the auction.
     * 3. Otherwise, start updating the next product's price at regular intervals.
     *
     * @param roomId - The ID of the room where the auction is held.
     * @param auctionId - The ID of the auction.
     */
    // private async prepareNextProductInRoomId(
    //     roomId: string,
    //     auctionId: string,
    //     delayOptions: DelayOptions
    // ): Promise<void> {
    //     try {
    //         logger.debug(
    //             `Preparing next product in room ${roomId} for auction ${auctionId}.`
    //         );

    //         /*
    //         Set Interval is used to trigger event which provide regular updates of the new price
    //         Once the product is sold or the min threshold is reached we need to clear the previous interval
    //         as no more regular updates for that product would be required
    //         */

    //         this.clearExistingInterval(roomId);

    //         // Get the last known auction metadata to find out which product we finished with
    //         const previousAuctionMeta =
    //             await this.auctionMetadataService.getCurrentAuctionMeta(roomId);

    //         if (!previousAuctionMeta) {
    //             // let insertStatus =
    //             //   await this.auctionMetadataService.insertAuctionMetaForDay(roomId);
    //             // console.log("insert Status ---->", insertStatus);
    //             logger.warn(
    //                 `No previous auction meta found for room ${roomId}. Cannot proceed.`
    //             );
    //             return;
    //         }

    //         const auctionData =
    //             await this.auctionService.getAuctionInfoById(auctionId);
    //         if (!auctionData) {
    //             logger.warn(`No auction data found for auctionId ${auctionId}`);
    //             return;
    //         }

    //         // Fetch all the auction items and ensure the next product exists
    //         // const auctionItemIds =
    //         //     await this.auctionService.getAuctionItemIds(auctionId);
    //         //AuctionV2
    //         const currentRound = previousAuctionMeta.currentRoundNumber ?? 1;

    //         const auctionItemIds =
    //     currentRound === 2
    //     ? await this.auctionService.getQueuedAuctionItemIds(auctionId)
    //     : await this.auctionService.getAuctionItemIds(auctionId);

    //         // if (
    //         //     await this.checkAndHandleIfAuctionEnd(
    //         //         roomId,
    //         //         previousAuctionMeta,
    //         //         auctionItemIds
    //         //     )
    //         // ) {
    //         //     return;
    //         // }

    //         if (
    //         await this.checkAndHandleIfAuctionEnd(
    //             roomId,
    //             previousAuctionMeta,
    //             auctionItemIds,
    //             auctionData
    //         )
    //         ) {
    //         return; // handled: either started Round-2 or ended auction
    //         }

    //         // Move to the next product
    //         const nextProductIndex = previousAuctionMeta.activeIndex + 1;

    //         const activeAuctionItem = await this.auctionService.getAuctionItem(
    //             auctionItemIds[nextProductIndex]
    //         );
    //         if (!activeAuctionItem) return;
    //         // Fetch general auction data

    //         const sellerUserId = activeAuctionItem.product.sellerUserId;
    //         let sellerRating = 0;
    //         if (sellerUserId) {
    //             sellerRating =
    //                 await this.sellerServiceInstance.getSellerRating(
    //                     sellerUserId
    //                 );
    //         }

    //         //check if last item was sold and add the extra price if LastItem was sold.
    //         let calculatedStartingPrice = activeAuctionItem.startingPrice;
    //         if (
    //             previousAuctionMeta.lastItemSold &&
    //             previousAuctionMeta.activeIndex > -1
    //         ) {
    //             calculatedStartingPrice +=
    //                 auctionData &&
    //                 (auctionData.additionalPrice
    //                     ? auctionData.additionalPrice / 100
    //                     : 0);
    //         }
    //         await this.auctionService.updateAuctionItemPrice(
    //             activeAuctionItem.id,
    //             calculatedStartingPrice
    //         );
    //         // Build new auction metadata for the next product
    //         //CHANGE STATUS FROM AVAILABLE TO QUEUED

    //         // AuctionV2
    //         const currentRound = previousAuctionMeta?.currentRoundNumber ?? 1;

    //         // AuctionV2
    //         const chosenMinPrice =
    //             currentRound === 2
    //             ? activeAuctionItem.product.minPrice2
    //             : activeAuctionItem.product.minPrice1;

    //         const newAuctionMeta: AuctionMeta = {
    //             activeIndex: nextProductIndex,
    //             maxIndex: auctionItemIds.length - 1,
    //             listingId: activeAuctionItem.id,
    //             auctionId: auctionData.id,
    //             listingLastRefreshed: Date.now(),
    //             timeElapsed: 0,
    //             originalPrice: calculatedStartingPrice,
    //             currentPrice: calculatedStartingPrice,
    //             decrementPrice: auctionData.decrementPrice,
    //             minimumPrice:
    //                 chosenMinPrice +
    //                 auctionData.operationalCost / 100,
    //             status: "QUEUED",
    //             decrementIteration: 0,
    //             decrementInterval: auctionData.decrementInterval,
    //             sellerRating: sellerRating,
    //             lastItemSold: previousAuctionMeta.lastItemSold,
    //             qualification: activeAuctionItem.product.qualification,
    //             currentRoundNumber: currentRound, // AuctionV2
    //         };

    //         // Store the new metadata in the cache
    //         await this.auctionMetadataService.updateAuctionMeta(newAuctionMeta);

    //         logger.debug(
    //             `Starting price update interval for listing ${newAuctionMeta.listingId} in room ${roomId}.`
    //         );

    //         //Verification
    //         //Added NEW TIMEOUT HERE

    //         /*
    //         if there is a change in listing section then we need to use
    //         intervalBetweenSections
    //         else
    //         we use intervalBetweenProducts
    //         */

    //         let delayTimer = delayOptions.intervalBetweenProducts;
    //         if (
    //             newAuctionMeta.qualification !=
    //             previousAuctionMeta.qualification
    //         ) {
    //             delayTimer = delayOptions.intervalBetweenSections;
    //         }

    //         await this.delay(delayTimer * 1000);

    //         // Run the update handler once immediately (so clients see the initial price)
    //         const updateHandler = this.priceUpdateHandler(
    //             roomId,
    //             auctionId,
    //             auctionData
    //         );
    //         await updateHandler();

    //         // Set an interval for decrementing the price
    //         this.intervalCache[roomId] = setInterval(
    //             updateHandler,
    //             auctionData.decrementInterval * 1000
    //         );
    //     } catch (error) {
    //         logger.error(`Error in prepareNextProductInRoomId: ${error}`);
    //     }
    // }

    /**
     * AuctionV2
     * Prepares the next product to be auctioned in the room. This involves:
     * 1) Stopping any price decrement interval of the previous product.
     * 2) Determining the correct item list for the current round (R1: all, R2: QUEUED/unsold).
     * 3) If we've reached the end of the current round, hand off to the round-switch logic or end the auction.
     * 4) Otherwise, prime the next product's meta (round-aware min price), wait the inter-product/section delay,
     *    publish the first price tick, and start the decrement interval.
     */
    private async prepareNextProductInRoomId(
        roomId: string,
        auctionId: string,
        delayOptions: DelayOptions
    ): Promise<void> {
        try {
            logger.debug(
                `Preparing next product in room ${roomId} for auction ${auctionId}.`
            );

            // 1) Stop any previous interval to avoid overlaps
            this.clearExistingInterval(roomId);

            // 2) Load the latest meta and auction data
            const previousAuctionMeta =
                await this.auctionMetadataService.getCurrentAuctionMeta(roomId);
            if (!previousAuctionMeta) {
                logger.warn(
                    `No previous auction meta found for room ${roomId}. Cannot proceed.`
                );
                return;
            }

            const auctionData =
                await this.auctionService.getAuctionInfoById(auctionId);
            if (!auctionData) {
                logger.warn(`No auction data found for auctionId ${auctionId}`);
                return;
            }

            // 3) Pick the correct item list per round:
            //    Round-1 → full item list; Round-2 → items from Round-2 cache (items that went UNSOLD in Round-1)
            const currentRound = previousAuctionMeta.currentRoundNumber ?? 1;
            
            // Try to get IDs from cache first
            let auctionItemIds = this.auctionCacheService.getAuctionItemIdsForRound(auctionId, currentRound);
            
            // If cache miss, fall back to DB and populate cache for future
            if (!auctionItemIds || auctionItemIds.length === 0) {
                logger.debug(`Cache miss for auction ${auctionId} round ${currentRound}, fetching from DB`);
                const dbIds = currentRound === 2
                    ? await this.auctionService.getQueuedAuctionItemIds(auctionId)
                    : await this.auctionService.getAuctionItemIds(auctionId);
                    
                if (dbIds && dbIds.length > 0) {
                    this.auctionCacheService.populateCacheFromDB(auctionId, dbIds, currentRound);
                    auctionItemIds = dbIds;
                } else {
                    auctionItemIds = [];
                }
            }

            // 4) If we're at the end of the list for this round, either switch into Round-2 or end the auction
            if (
                await this.checkAndHandleIfAuctionEnd(
                    roomId,
                    previousAuctionMeta,
                    auctionItemIds,
                    auctionData
                )
            ) {
                return; // handled: either started Round-2 or ended auction
            }

            // 5) Advance to the next product
            const nextProductIndex = previousAuctionMeta.activeIndex + 1;
            const nextAuctionItemId = auctionItemIds[nextProductIndex];
            if (!nextAuctionItemId) {
                logger.warn(
                    `Next auction item id not found at index ${nextProductIndex} for room ${roomId}.`
                );
                await this.triggerAuctionEnd(roomId);
                return;
            }

            const activeAuctionItem =
                await this.auctionService.getAuctionItem(nextAuctionItemId);
            if (!activeAuctionItem) {
                logger.warn(
                    `Active auction item ${nextAuctionItemId} not found for auction ${auctionId}.`
                );
                return;
            }

            // 6) Optionally enrich with seller rating (used by clients)
            const sellerUserId = activeAuctionItem.product.sellerUserId;
            let sellerRating = 0;
            if (sellerUserId) {
                sellerRating =
                    await this.sellerServiceInstance.getSellerRating(
                        sellerUserId
                    );
            }

            // 7) Compute the starting price.
            //    Carry over your existing rule: if the last item was sold, add "additionalPrice" bump for the next product.
            let calculatedStartingPrice = activeAuctionItem.startingPrice;
            if (
                previousAuctionMeta.lastItemSold &&
                previousAuctionMeta.activeIndex > -1
            ) {
                calculatedStartingPrice += auctionData.additionalPrice
                    ? auctionData.additionalPrice / 100
                    : 0;
            }
            await this.auctionService.updateAuctionItemPrice(
                activeAuctionItem.id,
                calculatedStartingPrice
            );

            // 8) Choose the round-aware minimum price (minPrice1 for R1, minPrice2 for R2),
            //    then add operational cost (cents → currency).
            const chosenMinPrice =
                currentRound === 2
                    ? activeAuctionItem.product.minPrice2
                    : activeAuctionItem.product.minPrice1;

            // 9) Build and persist the new meta for the now-QUEUED next product
            const newAuctionMeta: AuctionMeta = {
                activeIndex: nextProductIndex,
                maxIndex: auctionItemIds.length - 1,
                listingId: activeAuctionItem.id,
                auctionId: auctionData.id,
                listingLastRefreshed: Date.now(),
                timeElapsed: 0,
                originalPrice: calculatedStartingPrice,
                currentPrice: calculatedStartingPrice,
                decrementPrice: auctionData.decrementPrice, // in cents; downstream divides by 100
                minimumPrice:
                    chosenMinPrice + auctionData.operationalCost / 100,
                status: "QUEUED",
                decrementIteration: 0,
                decrementInterval: auctionData.decrementInterval, // seconds
                sellerRating,
                lastItemSold: previousAuctionMeta.lastItemSold,
                qualification: activeAuctionItem.product.qualification,
                currentRoundNumber: currentRound, // carry round into the new meta
            };

            await this.auctionMetadataService.updateAuctionMeta(newAuctionMeta);
            logger.debug(
                `Prepared listing ${newAuctionMeta.listingId} (round ${currentRound}) in room ${roomId}.`
            );

            // 10) Determine the appropriate pre-show delay:
            //     If the qualification/section changes → intervalBetweenSections, else intervalBetweenProducts.
            let delayTimer = delayOptions.intervalBetweenProducts;
            if (
                newAuctionMeta.qualification !==
                previousAuctionMeta.qualification
            ) {
                delayTimer = delayOptions.intervalBetweenSections;
            }

            await this.delay(delayTimer * 1000);

            // 11) Publish the first "tick" immediately so clients see the initial price,
            //     then start the decrement interval
            const updateHandler = this.priceUpdateHandler(
                roomId,
                auctionId,
                auctionData
            );
            await updateHandler();

            this.intervalCache[roomId] = setInterval(
                updateHandler,
                auctionData.decrementInterval * 1000
            );
        } catch (error) {
            logger.error(`Error in prepareNextProductInRoomId: ${error}`);
        }
    }

    /**
     * Check If no products are available to trigger auction end
     * @param roomId
     * @param previousAuctionMeta
     * @param auctionItemIds
     */
    // private checkAndHandleIfAuctionEnd = async (
    //     roomId: string,
    //     previousAuctionMeta: AuctionMeta,
    //     auctionItemIds: string[] | null,
    //     auctionData: Auction
    // ): Promise<boolean> => {
    //     // Check if we have reached the last product in the auction
    //     if (previousAuctionMeta.activeIndex >= previousAuctionMeta.maxIndex) {
    //         logger.info(
    //             `All products have been auctioned in room ${roomId}. Triggering auction end.`
    //         );
    //         await this.triggerAuctionEnd(roomId);
    //         return true;
    //     }

    //     // Move to the next product
    //     const nextProductIndex = previousAuctionMeta.activeIndex + 1;

    //     if (!auctionItemIds || !auctionItemIds[nextProductIndex]) {
    //         logger.info(
    //             `No more products found for room ${roomId}. Triggering auction end.`
    //         );
    //         await this.triggerAuctionEnd(roomId);
    //         return true;
    //     }
    //     return false;
    // };

    private checkAndHandleIfAuctionEnd = async (
        roomId: string,
        previousAuctionMeta: AuctionMeta,
        auctionItemIds: string[] | null,
        auctionData: Auction
    ): Promise<boolean> => {
        const noNextItem =
            !auctionItemIds ||
            previousAuctionMeta.activeIndex >= previousAuctionMeta.maxIndex ||
            !auctionItemIds[previousAuctionMeta.activeIndex + 1];

        if (!noNextItem) return false;

        const isRound1 = (previousAuctionMeta.currentRoundNumber ?? 1) === 1;
        const allowsRound2 = (auctionData.auctionRound ?? 1) <= 2;

        console.log("Round 2 check data", {
            isRound1,
            allowsRound2,
            auctionRound: auctionData.auctionRound,
        });

        if (isRound1) {
            // increment auctionRound in DB
            await this.auctionService.advanceAuctionRound(auctionData.id);
            logger.info(
                `Auction ${auctionData.id} moving to Round-2. Re-queuing unsold products.`
            );

            // Flip all UNSOLD products to QUEUED for Round-2
            const requeued =
                await this.auctionService.requeueUnsoldProductsToQueued(
                    auctionData.id
                );

            if (requeued > 0) {
                console.log("==> Round switch");
                await this.redisEventHandler.publishPreparingRound(roomId);
                //Interval between rounds
                const gap = Math.max(0, auctionData.intervalBetweenRounds ?? 0);
                if (gap > 0) await this.delay(gap * 1000);

                // Reset meta to Round-2; the next prepare() computes ids again from QUEUED set
                await this.auctionMetadataService.updateAuctionMeta({
                    ...previousAuctionMeta,
                    currentRoundNumber: 2, // switch to Round-2
                    activeIndex: -1, // prepare() will advance to 0
                    maxIndex: requeued, // temporary; prepare() recalculates against fresh ids
                    lastItemSold: false,
                    listingId: "",
                    listingLastRefreshed: Date.now(),
                    timeElapsed: 0,
                    decrementIteration: 0,
                });
                await this.prepareNextProductInRoomIdWithDelay(
                    roomId,
                    auctionData.id,
                    {
                        intervalBetweenProducts:
                            auctionData.intervalBetweenProducts,
                        intervalBetweenSections:
                            auctionData.intervalBetweenSections,
                    }
                );
                return true; // handled (don’t end)
            }
        }

        // Either no Round-2 or nothing re-queued → end auction
        await this.triggerAuctionEnd(roomId);
        return true;
    };

    /**
     * This function updates the price at regular intervals, decrementing it until
     * it hits the minimum price. If the price reaches minimum and no one bids,
     * the listing is marked as UNSOLD, and we move on to the next product.
     * @param roomId
     * @param auctionId
     * @param auctionData
     */
    private priceUpdateHandler = (
        roomId: string,
        auctionId: string,
        auctionData: Auction
    ) => {
        return async () => {
            try {
                const auctionMetaLiveData =
                    await this.auctionMetadataService.getCurrentAuctionMeta(
                        roomId
                    );

                if (!auctionMetaLiveData) {
                    logger.warn(
                        `No live auction meta found for room ${roomId}, clearing interval.`
                    );
                    this.clearExistingInterval(roomId);
                    return;
                }

                const updatedPrice =
                    auctionMetaLiveData.originalPrice -
                    auctionMetaLiveData.decrementIteration *
                        (auctionMetaLiveData.decrementPrice / 100);

                // If we've reached or passed the minimum price without a bid, mark UNSOLD and move on
                if (updatedPrice < auctionMetaLiveData.minimumPrice) {
                    auctionMetaLiveData.lastItemSold = false;
                    // set AuctionMeta lastItemSold to false
                    await this.auctionMetadataService.updateAuctionMeta(
                        auctionMetaLiveData
                    );

                    logger.info(
                        `Listing ${auctionMetaLiveData.listingId} reached minimum price without bids. Marking UNSOLD.`
                    );
                    if (this.intervalCache[roomId]) {
                        clearInterval(this.intervalCache[roomId]);
                    }
                    await this.markCurrentListingUnsold(
                        roomId,
                        auctionId,
                        auctionMetaLiveData.activeIndex
                    );

                    await this.prepareNextProductInRoomIdWithDelay(
                        roomId,
                        auctionId,
                        {
                            intervalBetweenProducts:
                                auctionData.intervalBetweenProducts,
                            intervalBetweenSections:
                                auctionData.intervalBetweenSections,
                        }
                    );
                    return;
                }

                // If we haven't reached the minimum price, increment round number and update price
                const updateddecrementIteration =
                    auctionMetaLiveData.decrementIteration + 1;
                const newMetaForPublishing: AuctionMeta = {
                    ...auctionMetaLiveData,
                    listingLastRefreshed: Date.now(),
                    currentPrice: updatedPrice,
                    decrementIteration: updateddecrementIteration,
                };

                // Publish updated price to all clients
                await this.redisEventHandler.publishPriceUpdate(
                    roomId,
                    newMetaForPublishing
                );

                // Store the updated metadata in cache
                await this.auctionMetadataService.updateAuctionMeta(
                    newMetaForPublishing
                );
                logger.debug(
                    `Price updated for listing ${newMetaForPublishing.listingId} in room ${roomId}. Current price: ${updatedPrice}`
                );
            } catch (err) {
                logger.error(`Error in updateHandler: ${err}`);
            }
        };
    };
    /**
     * Clear any previous interval to avoid overlapping intervals
     * @param roomId
     * @private
     */
    private clearExistingInterval(roomId: string) {
        if (this.intervalCache[roomId]) {
            console.log("CLEAR INTERVAL RAN!");
            clearInterval(this.intervalCache[roomId]);
        }
    }

    /**
     * Triggers the end of the auction for a specified room.
     * This will:
     * 1. Clear any price decrement intervals.
     * 2. Notify clients that the auction has ended.
     *
     * TODO: Save final auction results to DB if needed (aggregate data, final reports).
     *
     * @param roomId - The ID of the room where the auction is held.
     */

    /*
    isForced is true if the admin tries to trigger the auctionEnd via the specified endpoint
    */
    public async triggerAuctionEnd(
        roomId: string,
        isForced: boolean = false
    ): Promise<void> {
        // Clear any ongoing intervals for this room

        try {
            if (this.intervalCache[roomId])
                clearInterval(this.intervalCache[roomId]);
            if (!isForced)
                // Notify all clients that the auction has ended
                await this.redisEventHandler.publishAuctionEnd(roomId);
            else await this.redisEventHandler.publishAuctionCancel(roomId);
            //TODO: update the auction status based on isForced flag
            // update the remaining auction item to cancelled in case the auction is forced

            if (isForced) {
                await this.auctionService.cancelInProgressProducts(roomId);
            }

            await this.auctionService.deleteAuctionItemsFromCacheAndDB(roomId);
            await this.auctionService.removeOngoingAuction(roomId);
            await this.auctionMetadataService.deleteAuctionMeta(roomId);
            const updatedAuctionStatus: AuctionStatus = isForced
                ? "CANCELLED"
                : "COMPLETED";
            await this.auctionService.updateAuctionStatusByRoomId(
                roomId,
                updatedAuctionStatus
            );

            //Update sold unsold count
            await this.auctionService.updateAuctionProductIds(roomId);

            logger.info(`Auction ended successfully in room ${roomId}.`);

            // TODO: Save to DB - possibly store final auction results, winners of each product, unsold items, etc.
        } catch (error) {
            logger.error(`Error triggering auction end: ${error}`);
        }
    }

    /**
     * Utility method to introduce a delay using a Promise.
     *
     * @param ms - The delay in milliseconds.
     * @returns A promise that resolves after the specified delay.
     */
    private delay(ms: number): Promise<void> {
        return new Promise((resolve) => setTimeout(resolve, ms));
    }
}
