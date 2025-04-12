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
import { initNats, natsPublish, natsSubscribe } from "../config/nats";

export class NatsEventHandler {
    private subscriptions: any[] = [];

    constructor(
        private onPlaceBidHandler: (
            roomId: string,
            message: any
        ) => Promise<void>
    ) {}

    // Initialize NATS and create subscriptions
    async initialize() {
        try {
            await initNats();
            this.subscribeToChannels();
            logger.info("NATS event handler initialized successfully");
        } catch (error) {
            logger.error(`Failed to initialize NATS event handler: ${error}`);
            throw error;
        }
    }

    // Subscribe to relevant NATS subjects with wildcards
    subscribeToChannels() {
        try {
            // Use wildcard to subscribe to all place bid events (roomId.PLACE_BID)
            const bidSub = natsSubscribe("*.PLACE_BID", (subject, message) => {
                this.handlePlaceBid(subject, message);
            });
            this.subscriptions.push(bidSub);

            // Subscribe to all info requests 
            const infoSub = natsSubscribe("*.REQUEST_INFO", (subject, message) => {
                this.handleRequestInfo(subject, message);
            });
            this.subscriptions.push(infoSub);

            logger.info("Subscribed to NATS subjects: *.PLACE_BID, *.REQUEST_INFO");
        } catch (error) {
            logger.error(`Failed to subscribe to NATS channels: ${error}`);
            throw error;
        }
    }

    // Process place bid message
    private async handlePlaceBid(subject: string, message: string) {
        try {
            logger.info(`Received PLACE_BID - Subject: ${subject}, Message: ${message}`);
            
            // Extract roomId from subject (e.g., "room123.PLACE_BID" -> "room123")
            const [roomId] = subject.split(".");
            
            logger.info(`Processing bid from room ${roomId}`);
            await this.onPlaceBidHandler(roomId, JSON.parse(message));
        } catch (error) {
            logger.error(`Error processing PLACE_BID message: ${error}`);
        }
    }

    // Process request info message
    private async handleRequestInfo(subject: string, message: string) {
        try {
            logger.info(`Received REQUEST_INFO - Subject: ${subject}, Message: ${message}`);
            // Handle REQUEST_INFO logic here
        } catch (error) {
            logger.error(`Error processing REQUEST_INFO message: ${error}`);
        }
    }

    // Clean up subscriptions when shutting down
    cleanup() {
        this.subscriptions.forEach(sub => sub.unsubscribe());
        logger.info("NATS subscriptions cleaned up");
    }

    // Event Publishing Methods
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
        await natsPublish(
            `${roomId}.MAIN_AUCTION_STARTED`,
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

        await natsPublish(
            `${roomId}.MAIN_AUCTION_ENDED`,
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

        await natsPublish(
            `${roomId}.MAIN_AUCTION_CANCELLED`,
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
        await natsPublish(
            `${roomId}.PREPARING_NEXT_ITEM`,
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

        await natsPublish(
            `${roomId}.PRODUCT_UNSOLD`,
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
        await natsPublish(`${roomId}.PRODUCT_SOLD`, JSON.stringify(event));
    }

    async notifyBidInvalid(roomId: string, userId: string, reason: string) {
        await natsPublish(
            `${roomId}.BID_INVALID`,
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

        await natsPublish(`${roomId}.PRICE_UPDATE`, JSON.stringify(event));
    }
} 