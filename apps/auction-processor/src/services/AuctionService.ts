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
  async getAuctionListings(
    auctionId: string,
  ): Promise<AuctionItemWithDetails[] | null> {
    return await this.cacheService.get<AuctionItemWithDetails[]>(
      // `auctionListings_${auctionId}`,
      `auctionItems:${auctionId}`,
    );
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
      await this.cacheService.set("auctionItems:" + auctionId, sortedAuctions);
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
}
export default AuctionService;
