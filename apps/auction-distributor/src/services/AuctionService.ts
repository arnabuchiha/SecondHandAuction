import {AuctionItem} from "@prisma/client";
import {redisCache} from "../config/redis";
import prisma from "../config/prisma";

class AuctionService {
    public getAuctionItems = async (auctionId: string): Promise<AuctionItem[]> => {
        let auctionItems: AuctionItem[] | null = await redisCache.get("auctions:" + auctionId)
        if (!auctionItems || auctionItems.length == 0) {
            auctionItems = await prisma.auctionItem.findMany({
                where: {
                    auctionId: auctionId,
                },
                include: {
                    product: true
                }
            })
        }
        return auctionItems;
    }
}

export = AuctionService;