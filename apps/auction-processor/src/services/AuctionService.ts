import {
  Auction,
  AuctionItem,
  ProductStatus,
  ProductQualification,
} from "@prisma/client";
import prisma from "../config/prisma";
import { logger } from "./Logger";
import { RedisCacheService } from "./RedisCacheService";
import { AuctionMeta, BidderMeta } from "../interfaces/interfaceTypes";
import { AuctionItemWithDetails } from "../types/auctionTypes";
import { UTCDate } from "@date-fns/utc";
import OrderService from "./OrderService";
import orderService from "./OrderService";
import { cacheService } from "../config/redis";


export interface AuctionItemWithProduct {
  id: string;
  auctionId: string;
  productId: string;
  startingPrice: number;
  endingPrice: number;
  roundNumber: number;
  sellingPrice: number | null;
  winningBidderUserId: string | null;
  winningBidTime: Date | null;
  createdAt: Date;
  updatedAt: Date;
  // Minimal product fields
  product: {
    id: string;
    status: ProductStatus;
  };
}

class AuctionService {
  private orderService: OrderService;
  constructor(private cacheService: RedisCacheService) {
    this.orderService = new OrderService();
  }

  /**
   * Get auction data from Redis cache based on auctionId
   * @param auctionId
   */
  async getAuctionInfoById(auctionId: string): Promise<Auction | null> {
    try {
      const auctionData: Auction | null = await this.cacheService.get<Auction>(
        "auction:" + auctionId,
      );
      return auctionData;
      // return auctionData?.find((item) => item.id === auctionId) || null;
    } catch (err) {
      logger.error("Error fetching auction info:", err);
      return null;
    }
  }
  async getAuctionItems(
    auctionId: string,
  ): Promise<AuctionItemWithDetails[] | null> {
    const auctionItemIds = await this.cacheService.get<string[]>(
      // `auctionListings_${auctionId}`,
      `auctionItems:${auctionId}`,
    );
    if (!auctionItemIds) return null;
    //TODO: Add db call
    const result: AuctionItemWithDetails[] = [];
    for (const auctionItemId of auctionItemIds) {
      const auctionItem = await this.cacheService.get<AuctionItemWithDetails>(
        "auctionItem:" + auctionItemId,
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
    logger.info("Auction updated successfully", dateTime);

    const auction = await prisma.auction.update({
      data: {
        startTime: dateTime,
      },
      where: {
        id: auctionId,
      },
    });
    logger.info("Auction updated successfully" + auction);
  };

  /**
   * Update Auction Items in Cache for auction start
   * @param auctionId
   */
  insertAuctionItemsInCache = async (auctionId: string) => {
    const sortedAuctions: AuctionItemWithDetails[] = [];

    try {
      await this.insertAuctionInCache(auctionId);
      const results = await Promise.all(
        Object.entries(ProductQualification).map(([key, value]) =>
          prisma.auctionItem.findMany({
            where: {
              auctionId,
              product: {
                qualification: value,
              },
            },
            orderBy: {
              startingPrice: "desc",
            },
            include: {
              product: true,
            },
          }),
        ),
      );

      results.forEach((auctionItems) => {
        sortedAuctions.push(
          ...auctionItems.map((auctionItem) => {
            //TODO Needs review
            auctionItem.product.status = ProductStatus.QUEUED;
            return auctionItem;
          }),
        );
      });
      const auctionItemIds = [];
      for (const auctionItem of sortedAuctions) {
        auctionItemIds.push(auctionItem.id);
        await this.cacheService.set(
          "auctionItem:" + auctionItem.id,
          auctionItem,
        );
      }
      //Store the ids of all auctionItems in a new cache set
      await this.cacheService.set("auctionItems:" + auctionId, auctionItemIds);
      return sortedAuctions;
    } catch (err) {
      logger.error("Error fetching auction items:", err);
    }
  };
  /**
   * Remove auction Items from Cache and remove auction from cache
   * @param auctionId
   */
  deleteAuctionItemsFromCache = async (auctionId: string) => {
    await this.removeAuctionFromCache(auctionId);
    const auctionItemIds = await this.cacheService.get<string[] | undefined>(
      `auctionItems:${auctionId}`,
    );
    if (!auctionItemIds) return null;
    for (const auctionItemId of auctionItemIds) {
      await this.cacheService.delete(`auctionItem:${auctionItemId}`);
    }
    await this.cacheService.delete(`auctionItems:${auctionId}`);
  };
  getOngoingAuctions = async () => {
    return await this.cacheService.get<string[] | null>("ongoingAuctions");
  };
  insertOngoingAuction = async (auctionId: string) => {
    const ongoingAuctions = await this.cacheService.get<string[] | null>(
      "ongoingAuctions",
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
      "ongoingAuctions",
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
      `auctionItems:${auctionId}`,
    );
    if (auctionItemIds && auctionItemIds.length > 0) return auctionItemIds;
    return [];
  };
  getAuctionItem = async (auctionItemId: string) => {
    let auctionItem = await this.cacheService.get<AuctionItemWithDetails>(
      "auctionItem:" + auctionItemId,
    );
    if (!auctionItem) {
      auctionItem = await prisma.auctionItem.findUnique({
        where: {
          id: auctionItemId,
        },
        include: {
          product: true,
        },
      });
      this.cacheService.set("auctionItem:" + auctionItemId, auctionItem);
      return auctionItem;
    }
    return auctionItem;
  };
  insertAuctionInCache = async (auctionId: string) => {
    const auction = await prisma.auction.findUnique({
      where: {
        id: auctionId,
      },
    });
    await this.cacheService.set("auction:" + auctionId, auction);
  };
  removeAuctionFromCache = async (auctionId: string) => {
    await this.cacheService.delete("auction:" + auctionId);
  };
  updateAuctionItemStatus = async (
    auctionItemId: string,
    status: ProductStatus,
  ): Promise<AuctionItemWithProduct | null> => {
    try {
      // 1. Update the related product's status via nested update
      const updatedAuctionItem = await prisma.auctionItem.update({
        where: { id: auctionItemId },
        data: {
          product: {
            update: {
              status,
            },
          },
        },
        // 2. Select the AuctionItem fields + minimal product info (id, status)
        select: {
          id: true,
          auctionId: true,
          productId: true,
          startingPrice: true,
          endingPrice: true,
          roundNumber: true,
          sellingPrice: true,
          winningBidderUserId: true,
          winningBidTime: true,
          createdAt: true,
          updatedAt: true,
          product: {
            select: {
              id: true,
              status: true,
            },
          },
        },
      });

      // 3. If the update succeeded, sync with cache
      if (updatedAuctionItem) {
        // 3a. Fetch the existing AuctionItem from cache (if it exists)
        const auctionItemInCache = await this.cacheService.get<AuctionItemWithProduct>(
          `auctionItem:${auctionItemId}`,
        );

        // 3b. If we have it in cache already, just overwrite the product.status
        if (auctionItemInCache && updatedAuctionItem.product?.status) {
          auctionItemInCache.product.status = updatedAuctionItem.product.status;
          // Optionally update other fields here if you need them in the cache
          // e.g., auctionItemInCache.winningBidTime = updatedAuctionItem.winningBidTime;
          // ...
          
          await this.cacheService.set<AuctionItemWithProduct>(
            `auctionItem:${auctionItemId}`,
            auctionItemInCache,
          );
        } else {
          // Otherwise, just set the whole updated item in the cache
          await this.cacheService.set<AuctionItemWithProduct>(
            `auctionItem:${auctionItemId}`,
            updatedAuctionItem,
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
    bidderMeta: any,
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
  
      // Create the order with all required fields
      await prisma.order.create({
        data: {
          buyerUserId: winningBidderUserId,
          productID: auctionItem.product.id,
          auctionId: auctionId,
          status: "ORDER_PLACED",
          totalAmount: bidderMeta.price * auctionItem.product.estimatedWeight,
          operationCost: 0, // Default or calculated value
          deliveryDate: new Date(), // Default or provided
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
          sellingPrice: bidderMeta.price * auctionItem.product.estimatedWeight,
        },
        include: { product: true },
      });
  
      // Update cache
      await this.cacheService.set("auctionItem:" + auctionItemId, updatedAuctionItem);
    } catch (err) {
      console.error("Error updating auction item: " + err);
      return;
    }
  };
}
export default AuctionService;
