import {
  Auction,
  AuctionItem,
  AuctionItemStatus,
  ProductQualification,
} from "@prisma/client";
import prisma from "../config/prisma";
import { logger } from "./Logger";
import { RedisCacheService } from "./RedisCacheService";
import { AuctionCache } from "../interfaces/interfaceTypes";
import { AuctionItemWithDetails } from "../types/auctionTypes";

class AuctionService {
  constructor(private cacheService: RedisCacheService) {}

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

  updatePrice = (price: number, dateTime: Date) => {};

  updateAuctionItemsInCache = async (auctionId: string) => {
    const sortedAuctions: any[] = [];

    try {
      await this.updateAuctionInCache(auctionId);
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
            auctionItem.status = AuctionItemStatus.PENDING;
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
      await this.cacheService.set("auctionItems:" + auctionId, auctionItemIds);
      return sortedAuctions;
    } catch (err) {
      logger.error("Error fetching auction items:", err);
    }
  };
  updateAuctionInCache = async (auctionId: string) => {
    const auction = await prisma.auction.findUnique({
      where: {
        id: auctionId,
      },
    });
    await this.cacheService.set("auction:" + auctionId, auction);
  };
  updateAuctionItemStatus = async (
    auctionItemId: string,
    status: AuctionItemStatus,
  ) => {
    const auctionItem = await this.cacheService.get<AuctionItem>(
      `auctionItem:${auctionItemId}`,
    );
    if (!auctionItem) {
      //TODO: Return from DB
      return;
    }
    auctionItem.status = status;
    await this.cacheService.set<AuctionItem>(
      `auctionItem:${auctionItemId}`,
      auctionItem,
    );
  };
}
export default AuctionService;
