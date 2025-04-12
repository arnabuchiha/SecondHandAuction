// import { redisPub, redisSub } from "../cache";

import { logger } from "./Logger";
import { AuctionMeta } from "../interfaces/interfaceTypes";
import {
    AuctionCancelEvent,
    AuctionEndEvent,
    AuctionStartEvent,
    PreparingNextItem,
    PriceUpdateEvent,
    ProductSoldEvent,
    ProductUnSoldEvent,
} from "../types/AuctionEvents";
import { createEvent } from "../utils/AuctionEventUtil";
// import { redisPub, redisSub } from "../config/redis";
import { NatsEventHandler } from "./NatsEventHandler";

export class RedisEventHandler {
    private natsHandler: NatsEventHandler;

    constructor(
        private onPlaceBidHandler: (
            roomId: string,
            message: any
        ) => Promise<void>
    ) {
        // Create a NATS handler that will be used internally
        this.natsHandler = new NatsEventHandler(onPlaceBidHandler);
    }
    
    // Initialize NATS subscriptions
    async subscribeToChannels() {
        await this.natsHandler.initialize();
        logger.info("Subscribed to channels via NATS");
    }
    
    // This is kept for backward compatibility but uses NATS internally
    attachListeners() {
        logger.info("Listeners attached via NATS");
    }

    async publishAuctionStart(roomId: string) {
        await this.natsHandler.publishAuctionStart(roomId);
    }

    async publishAuctionEnd(roomId: string) {
        await this.natsHandler.publishAuctionEnd(roomId);
    }
    
    async publishAuctionCancel(roomId: string) {
        await this.natsHandler.publishAuctionCancel(roomId);
    }
    
    async publishPreparingNext(roomId: string) {
        await this.natsHandler.publishPreparingNext(roomId);
    }
    
    async publishProductUnSold(roomId: string) {
        await this.natsHandler.publishProductUnSold(roomId);
    }
    
    async publishProductSold(
        roomId: string,
        userId: string,
        socketId: string,
        price: number,
        listingId: string
    ) {
        await this.natsHandler.publishProductSold(roomId, userId, socketId, price, listingId);
    }

    async notifyBidInvalid(roomId: string, userId: string, reason: string) {
        await this.natsHandler.notifyBidInvalid(roomId, userId, reason);
    }
    
    async publishPriceUpdate(roomId: string, auctionMeta: AuctionMeta) {
        await this.natsHandler.publishPriceUpdate(roomId, auctionMeta);
    }
}
