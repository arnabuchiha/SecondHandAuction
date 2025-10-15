// import { redisPub, redisSub } from "../cache";

import { logger } from "./Logger";
import { AuctionMeta } from "../interfaces/interfaceTypes";
import {
    AuctionCancelEvent,
    AuctionEndEvent,
    AuctionStartEvent,
    PreparingNextItem,
    PreparingNextRound,
    PriceUpdateEvent,
    ProductSoldEvent,
    ProductUnSoldEvent,
} from "../types/AuctionEvents";
import { createEvent } from "../utils/AuctionEventUtil";
import { redisPub, redisSub } from "../config/redis";

export class RedisEventHandler {
    constructor(
        private onPlaceBidHandler: (
            roomId: string,
            message: any
        ) => Promise<void>
    ) {}
    // Initialize Redis subscriptions for relevant channels
    subscribeToChannels() {
        redisSub.psubscribe("*|PLACE_BID", (err, count) => {
            if (err) {
                logger.error(`Failed to subscribe to pattern: ${err}`);
                return;
            }
            logger.info(
                `Subscribed to ${count} channel(s) matching pattern '*|PLACE_BID'`
            );
        });

        redisSub.psubscribe("*|REQUEST_INFO", (err, count) => {
            if (err) {
                logger.error(`Failed to subscribe to REQUEST_INFO: ${err}`);
            } else {
                logger.info("Subscribed to 'REQUEST_INFO'");
            }
        });
    }
    // Attach Redis listeners to handle incoming messages
    /*
    {
      userId:"",
      socketId:"",
      listingId:"",
      price:"",
      auctionId:""
    }

  */
    attachListeners() {
        redisSub.on("pmessage", async (pattern, channel, message) => {
            logger.info(
                `Pattern: ${pattern}, Channel: ${channel}, Message: ${message}`
            );
            logger.debug(
                `Pattern: ${pattern}, Channel: ${channel}, Message: ${message}`
            );
            console.log(channel);
            try {
                // Handle PLACE_BID events
                if (channel.includes("PLACE_BID")) {
                    const [roomId] = channel.split("|");
                    logger.info(`Received room ${roomId}`);
                    await this.onPlaceBidHandler(roomId, JSON.parse(message));
                }
            } catch (err) {
                logger.error(err);
            }

            // Additional Redis event handling logic can be added here
        });
    }

    async publishAuctionStart(roomId: string) {
        const event = createEvent<AuctionStartEvent>(
            "MAIN_AUCTION_STARTED",
            roomId,
            {
                msg: "Auction Started For the day!!",
                pauseTimer: 10000,
                auctionStatus: "LIVE",
            }
        );
        await redisPub.publish(
            `${roomId}|MAIN_AUCTION_STARTED`,
            JSON.stringify(event)
        );
    }

    async publishAuctionEnd(roomId: string) {
        const event = createEvent<AuctionEndEvent>(
            "MAIN_AUCTION_ENDED",
            roomId,
            {
                msg: "Auction Ended For the day!!",
                pauseTimer: 10000,
                auctionStatus: "COMPLETED",
            }
        );

        await redisPub.publish(
            `${roomId}|MAIN_AUCTION_ENDED`,
            JSON.stringify(event)
        );
    }
    async publishAuctionCancel(roomId: string) {
        const event = createEvent<AuctionCancelEvent>(
            "MAIN_AUCTION_CANCELLED",
            roomId,
            {
                msg: "Auction cancelled!!",
                pauseTimer: 10000,
                auctionStatus: "CANCELLED",
            }
        );

        await redisPub.publish(
            `${roomId}|MAIN_AUCTION_CANCELLED`,
            JSON.stringify(event)
        );
    }
    async publishPreparingNext(roomId: string) {
        const event = createEvent<PreparingNextItem>(
            "PREPARING_NEXT_ITEM",
            roomId,
            {
                auctionStatus: "PAUSE",
                msg: "Item was unsold",
                pauseTimer: 10000,
            }
        );
        await redisPub.publish(
            `${roomId}|PREPARING_NEXT_ITEM`,
            JSON.stringify(event)
        );
    }
    async publishPreparingRound(roomId: string) {
        const event = createEvent<PreparingNextRound>(
            "PREPARING_NEXT_ROUND",
            roomId,
            {
                auctionStatus: "ROUNDCHANGE",
                msg: "Item was unsold",
                pauseTimer: 10000,
            }
        );
        await redisPub.publish(
            `${roomId}|PREPARING_NEXT_ROUND`,
            JSON.stringify(event)
        );
    }
    async publishProductUnSold(roomId: string) {
        const event = createEvent<ProductUnSoldEvent>(
            "PRODUCT_UNSOLD",
            roomId,
            {
                auctionStatus: "UNSOLD",
                msg: "Item was unsold",
                pauseTimer: 10000,
            }
        );

        await redisPub.publish(
            `${roomId}|PRODUCT_UNSOLD`,
            JSON.stringify(event)
        );
    }
    async publishProductSold(
        roomId: string,
        userId: string,
        socketId: string,
        price: number,
        listingId: string
    ) {
        console.log("User Id: ", userId);
        const event = createEvent<ProductSoldEvent>("PRODUCT_SOLD", roomId, {
            winnerId: userId,
            socketId,
            currentPrice: price,
            listingId,
            pauseTimer: 10000,
            msg: "PLEASE WAIT FOR THE NEXT AUCTION TO START",
            auctionStatus: "SOLD",
        });
        logger.info("SOLD EVENT:" + JSON.stringify(event));
        console.log("SOLD", roomId);
        await redisPub.publish(`${roomId}|PRODUCT_SOLD`, JSON.stringify(event));
    }

    async notifyBidInvalid(roomId: string, userId: string, reason: string) {
        await redisPub.publish(
            `${roomId}|BID_INVALID`,
            JSON.stringify({
                userId,
                reason,
                msg: "Bid was not accepted.",
            })
        );
    }
    async publishPriceUpdate(roomId: string, auctionMeta: AuctionMeta) {
        const event = createEvent<PriceUpdateEvent>("PRICE_UPDATE", roomId, {
            ...auctionMeta,
        });

        await redisPub.publish(`${roomId}|PRICE_UPDATE`, JSON.stringify(event));
    }
}
