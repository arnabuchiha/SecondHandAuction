import { Request, Response } from "express";
import AuctionService from "../services/AuctionService";
import { cacheService } from "../config/redis";

const auctionService = new AuctionService(cacheService);

export const scheduleAuction = async (
  req: Request,
  res: Response,
): Promise<any> => {
  const { auctionId, dateTime } = req.body;
  try {
    await auctionService.updateAuction(auctionId, dateTime);
    await auctionService.queueInAuctionItemsInDBAndCache(auctionId);
    /**
     * Schedule auction from here
     */
    res.status(200).json({ message: "Buyer created successfully" });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Failed to create buyer", error });
  }
};
