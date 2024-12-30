import { AuctionItem } from "@prisma/client";
import { redisCache } from "../config/redis";
import prisma from "../config/prisma";

class AuctionService {
  public getAuctionItems = async (
    auctionId: string,
  ): Promise<AuctionItem[] | null> => {
    const auctionItemIds = await redisCache.get<string[]>(
      // `auctionListings_${auctionId}`,
      `auctionItems:${auctionId}`,
    );
    if (!auctionItemIds) return [];
    //TODO: Add db call
    const result: AuctionItem[] = [];
    for (const auctionItemId of auctionItemIds) {
      const auctionItem = await redisCache.get<AuctionItem>(
        "auctionItem:" + auctionItemId,
      );
      if (!auctionItem) {
        //TODO: Get from Db
        continue;
      }
      result.push(auctionItem);
    }
    return result;
  };
}

export = AuctionService;
