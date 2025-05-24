import prisma from "../config/prisma";
import { AuctionItemWithDetails } from "../types/auctionTypes";
import { addDays } from "date-fns";
import { logger } from "./Logger";
import { BidderMeta } from "../interfaces/interfaceTypes";
import {
    OrderStatus,
    DeliveryStatus,
    PaymentMethod,
    PaymentStatus,
} from "@prisma/client"; // ✅ Import Enums

class OrderService {
    constructor() {}
    placeOrder = async (
        userId: string,
        auctionItem: AuctionItemWithDetails,
        auctionId: string,
        bidderMeta: BidderMeta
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


        const existingOrder = await prisma.order.findFirst({
            where: {
                productID: auctionItem.product.id
            }
        });

        if (existingOrder) {
            logger.error(`Order already exists for product ${auctionItem.product.id}`);
            throw new Error("An order already exists for this product");
        }


        await prisma.order.create({
            data: {
                buyerUserId: buyer.id,
                productID: auctionItem.product.id,
                auctionId,
                operationCost: 0,
                totalAmount: bidderMeta.price,
                deliveryDate: addDays(new Date(), 7),
                deliveryAddress: buyer.companyAddress,
                deliveryCost: 1,
                status: OrderStatus.ORDER_PLACED,
                deliveryStatus: DeliveryStatus.PENDING,
                paymentMethod: PaymentMethod.BANK_TRANSFER,
                paymentStatus: PaymentStatus.PENDING,
            },
        });
    };
}
export default OrderService;
