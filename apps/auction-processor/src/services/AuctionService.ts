import { Auction, AuctionItem, ProductQualification } from "@prisma/client";
import prisma from "../config/prisma";
import { logger } from "./Logger";
import { RedisCacheService } from "./RedisCacheService";
import { AuctionCache } from "../interfaces/interfaceTypes";

class AuctionService {
  constructor(private cacheService: RedisCacheService) {}

  /**
   * Get auction data from Redis cache based on auctionId
   * @param auctionId
   */
  async getAuctionInfoById(auctionId: string): Promise<AuctionCache | null> {
    try {
      const auctionData =
        await this.cacheService.get<AuctionCache[]>("auctionData");
      return auctionData?.find((item) => item.id === auctionId) || null;
    } catch (err) {
      logger.error("Error fetching auction info:", err);
      return null;
    }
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
              auction: true,
            },
          }),
        ),
      );

      results.forEach((auctionItems) => {
        sortedAuctions.push(...auctionItems);
      });
      await this.cacheService.set("auction:" + auctionId, sortedAuctions);
      return sortedAuctions;
    } catch (err) {
      logger.error("Error fetching auction items:", err);
    }
  };
}
export default AuctionService;
