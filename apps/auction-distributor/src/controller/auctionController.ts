import { Request, Response } from "express";
import AuctionService from "../services/AuctionService";

const auctionService = new AuctionService();

export const getAuctionItems = async (
    req: Request,
    res: Response
): Promise<any> => {
    const { auctionId } = req.body;
    try {
        const auctionItems = await auctionService.getAuctionItems(auctionId, 1);
        /**
         * Schedule auction from here
         */
        res.status(200).json(auctionItems);
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: "Failed to create buyer", error });
    }
};
