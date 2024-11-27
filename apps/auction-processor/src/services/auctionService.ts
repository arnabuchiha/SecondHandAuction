import {ProductQualification} from "@prisma/client";
import prisma from "../config/prisma";
import {logger} from "./Logger";
import {redisCache} from "../config/redis";

export const updateAuction = async (auctionId: string, dateTime: Date) => {
    logger.info("Auction updated successfully",dateTime);

    const auction = await prisma.auction.update({
        data: {
            startTime: dateTime
        },
        where:{
            id: auctionId,
        }
    })
    logger.info("Auction updated successfully" + auction);
}


export const updatePrice = (price: number, dateTime: Date) => {

}


export const updateAuctionItemsInCache = async (auctionId: string) => {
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
                        startingPrice: 'desc',
                    },
                    include:{
                        product: true
                    }
                })
            )
        );

        results.forEach((auctionItems) => {
            sortedAuctions.push(...auctionItems);
        });
        await redisCache.set("auctions:" + auctionId, sortedAuctions);

    }catch(err){
        logger.error("Error fetching auction items:", err);
    }
}