import { AuctionItem, PrismaClient } from "@prisma/client";
import { redisCache } from "../config/redis";
import prisma from "../config/prisma";
import { CurrentAuctionMeta } from "../types/interfaceTypes";

const prismaClient = new PrismaClient();

class AuctionService {
  public getAuctionItems = async (
    auctionId: string,
    roundNumber: 1 | 2,
    forceUpdate: boolean = false,
  ): Promise<AuctionItem[] | null> => {
    const meta = await redisCache.get<CurrentAuctionMeta>(
      `currentAuctionMeta:${auctionId}`,
    );
    roundNumber = meta?.currentRoundNumber || 1;
    const listKey =
      roundNumber === 1
        ? `auctionItems:${auctionId}`
        : `auctionItems2:${auctionId}`;
    let auctionItemIds = forceUpdate
      ? null
      : await redisCache.get<string[]>(listKey);

    if (!auctionItemIds) {
      // Fetch IDs from DB if cache misses or forceUpdate is true
      const dbAuctionItems = await prisma.auctionItem.findMany({
        where: { auctionId, roundNumber },
        select: { id: true },
      });

      auctionItemIds = dbAuctionItems.map((item) => item.id);

      // Store fetched IDs in cache
      await redisCache.set(listKey, auctionItemIds);
    }

    const result: AuctionItem[] = [];

    for (const auctionItemId of auctionItemIds) {
      let auctionItem = forceUpdate
        ? null
        : await redisCache.get<AuctionItem>("auctionItem:" + auctionItemId);

      if (!auctionItem) {
        // Fetch from DB if not found in cache or forceUpdate is true
        auctionItem = await prisma.auctionItem.findUnique({
          where: { id: auctionItemId },
          include: {
            product: true, // Fetch all fields inside product
          },
        });
        if (auctionItem) {
          await redisCache.set("auctionItem:" + auctionItemId, auctionItem);
          result.push(auctionItem);
        }
      } else {
        result.push(auctionItem);
      }
    }
    return result;
  };
}

export = AuctionService;
