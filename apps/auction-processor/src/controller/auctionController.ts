
import { Request, Response } from "express";
import prisma from "../config/prisma";
import {redisCache} from "../config/redis";
import {ProductQualification} from "@prisma/client";
import AuctionService from "../services/AuctionService";
const  scheduler = require("node-schedule");
export const scheduleAuction = async (req: Request, res: Response):Promise<any> => {
    const {auctionId, dateTime} = req.body;
    try{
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

            console.log(sortedAuctions);
        } catch (error) {
            console.error("Error fetching auction items:", error);
        }
        /**
         * Schedule auction from here
         */
        await redisCache.set("auctions:" + auctionId, sortedAuctions);
        res.status(200).json({ message: "Buyer created successfully", sortedAuctions });

    }catch (error){
        console.error(error);
        res.status(500).json({ message: "Failed to create buyer", error });

    }
}