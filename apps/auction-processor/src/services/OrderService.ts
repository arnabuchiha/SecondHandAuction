import prisma from "../config/prisma";
import { AuctionItemWithDetails } from "../types/auctionTypes";
import { addDays } from "date-fns";
import { UTCDate } from "@date-fns/utc";
import { logger } from "./Logger";

class OrderService {
  constructor() {}
  placeOrder = async (
    userId: string,
    auctionItem: AuctionItemWithDetails,
    auctionId: string
  ) => {
    const buyer = await prisma.buyer.findUnique({ where: { id: userId } });
    if (!buyer) {
      logger.error("No buyer found for user: " + userId);
      return;
    }
    await prisma.order.create({
      data: {
        buyerUserId: buyer.id,
        productID: auctionItem.product.id,
        auctionId: auctionId,
        totalAmount: auctionItem.finalPrice ?? 0,
        deliveryDate: addDays(new UTCDate(), 7),
        deliveryAddress: buyer.companyAddress,
        deliveryCost: 1,
      },
    });
  };
}
export default OrderService;
