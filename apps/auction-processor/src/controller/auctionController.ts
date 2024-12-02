import { Request, Response } from "express";
import {
  updateAuction,
  updateAuctionItemsInCache,
} from "../services/AuctionService";

export const scheduleAuction = async (
  req: Request,
  res: Response,
): Promise<any> => {
  const { auctionId, dateTime } = req.body;
  try {
    await updateAuction(auctionId, dateTime);
    await updateAuctionItemsInCache(auctionId);
    /**
     * Schedule auction from here
     */
    res.status(200).json({ message: "Buyer created successfully" });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Failed to create buyer", error });
  }
};
