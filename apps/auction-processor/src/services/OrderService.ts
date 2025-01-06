import prisma from "../config/prisma";
import { AuctionItemWithDetails } from "../types/auctionTypes";
import { addDays } from "date-fns";
import { UTCDate } from "@date-fns/utc";
import { logger } from "./Logger";
import { BidderMeta } from "../interfaces/interfaceTypes";

class OrderService {
  constructor() {}
  placeOrder = async (
    userId: string,
    auctionItem: AuctionItemWithDetails,
    auctionId: string,
    bidderMeta: BidderMeta,
  ) => {
    const buyer = await prisma.buyer.findUnique({
      where: {
        userId: userId,
      },
    });
    if (!buyer) {
      logger.error("No buyer found for user: " + userId);
      return;
    }
    console.log("Place bid:", userId);
    console.log("Order:", auctionItem);
    await prisma.order.create({
      data: {
        buyerUserId: buyer.userId,
        productID: auctionItem.product.id,
        auctionId,
        totalAmount:
          bidderMeta.price * auctionItem.product.estimatedWeight ?? 0,
        deliveryDate: addDays(new UTCDate(), 7),
        deliveryAddress: buyer.companyAddress,
        deliveryCost: 1,
      },
    });
  };
}
export default OrderService;
