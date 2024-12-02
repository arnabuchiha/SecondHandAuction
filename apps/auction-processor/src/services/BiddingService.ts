import { Bidding } from "@prisma/client";
import prisma from "../config/prisma";

export const createBidding = async (bid: any): Promise<Bidding> => {
  const { auctionItemId, currentPrice, bidTime, bidderUserId } = bid;
  return prisma.bidding.create({
    data: {
      auctionItemId,
      currentPrice,
      bidTime,
      bidderUserId,
    },
  });
};
