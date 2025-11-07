import { redisPub, redisSub } from "../config/redis";
import { Server } from "socket.io";
import { logger } from "./Logger";
import { createEvent } from "../utils/AuctionEventUtil";
import { ProductSoldEvent } from "../types/AuctionEvents";
import AuctionService from "./AuctionService";

export class RedisPubSubService {
    private _io: Server;
    private auctionService: AuctionService;
    constructor(io: Server) {
        this._io = io;
        this.auctionService = new AuctionService();
    }

    initSubscription() {
        redisSub.psubscribe("*", (err, count) => {
            if (err) {
                console.error("Error subscribing to Redis channels:", err);
                return;
            }
            console.log(`Subscribed to ${count} Redis channel(s).`);
        });

        redisSub.on("pmessage", this.handleRedisMessage.bind(this));
    }
    /**
     * Handles messages received from Redis Pub/Sub
     * @param pattern - The pattern the message was published to
     * @param channel - The channel name
     * @param message - The actual message payload
     */
    handleRedisMessage(pattern: string, channel: string, message: string) {
        try {
            console.log(
                `Redis message received - Channel: ${channel}, Message: ${message}`
            );
            if (channel == "SERVER_DOWN") {
                logger.warn("Server down");
                this._io.emit("SERVER_DOWN", JSON.parse(message));
            }
            // Parse the channel to extract roomID and topic
            const [roomID, topic] = channel.split("|");
            if (!roomID || !topic) {
                throw new Error(`Invalid channel format: ${channel}`);
            }

            // Map Redis topics to event suffixes
            const eventMap: Record<string, string> = {
                PREPARING_NEXT_ITEM: "PREPARING_NEXT_ITEM",
                PREPARING_NEXT_ROUND: "PREPARING_NEXT_ROUND",
                PRODUCT_SOLD: "PRODUCT_SOLD",
                PRODUCT_UNSOLD: "PRODUCT_UNSOLD",
                MAIN_AUCTION_STARTED: "MAIN_AUCTION_STARTED",
                MAIN_AUCTION_ENDED: "MAIN_AUCTION_ENDED",
                MAIN_AUCTION_CANCELLED: "MAIN_AUCTION_CANCELLED",
            };

            // Determine event suffix and construct the event name
            const eventSuffix = eventMap[topic] || "PRICE_UPDATE";
            const eventName = `${roomID}|${eventSuffix}`;

            // Parse the message
            const parsedMessage = JSON.parse(message);

            // Handle specific events
            switch (eventSuffix) {
                case "PRODUCT_SOLD":
                    this.handleProductSold(roomID, eventName, parsedMessage);
                    break;

                case "PRODUCT_UNSOLD":
                case "MAIN_AUCTION_STARTED":
                case "MAIN_AUCTION_ENDED":
                case "MAIN_AUCTION_CANCELLED":
                case "PREPARING_NEXT_ITEM":
                    this._io.to(roomID).emit(eventName, parsedMessage);
                    if (eventSuffix === "MAIN_AUCTION_STARTED") {
                        this._io
                            .to(roomID)
                            .emit(`${roomID}|AUCTION_DETAILS`, parsedMessage);
                    }
                    break;
                case "PREPARING_NEXT_ROUND":
                    this._io.to(roomID).emit(eventName, parsedMessage);
                    (async () => {
                        this._io
                            .to(roomID)
                            .emit(
                                `${roomID}|AUCTION_DETAILS`,
                                await this.auctionService.getAuctionItems(
                                    roomID,
                                    2
                                )
                            );
                    })();

                case "PRICE_UPDATE":
                    this._io.to(roomID).emit(eventName, parsedMessage);
                    break;
                default: {
                    logger.error("Error in event handler:" + eventSuffix);
                    this._io.to(roomID).emit(eventName, parsedMessage);
                }
            }
        } catch (error) {
            logger.error("Failed to handle Redis message:");
        }
    }
    private handleProductSold(roomID: string, eventName: string, message: any) {
        try {
            logger.info(message.data);
            const { socketId, winnerId } = message.data;

            if (!socketId || !winnerId) {
                throw new Error("Invalid PRODUCT_SOLD message format");
            }
            const event = createEvent<ProductSoldEvent>(
                "PRODUCT_SOLD",
                roomID,
                {
                    ...message.data,
                }
            );
            // Emit to the winner
            this._io.to(socketId).emit(eventName, {
                ...event,
                data: {
                    ...message.data,
                    msg: "You are the winner!",
                    auctionStatus: "SOLD",
                    winnerStatus: true,
                },
            });
            // this._io.to(socketId).emit(eventName, {
            //   msg: "You are the winner!",
            //   auctionStatus: "SOLD",
            //   winnerStatus: true,
            // });

            // Emit to other participants
            this._io
                .to(roomID)
                .except(socketId)
                .emit(eventName, {
                    ...event,
                    data: {
                        ...message.data,
                        msg: "You lost the bid.",
                        auctionStatus: "SOLD",
                        winnerStatus: false,
                    },
                });
            // this._io.to(roomID).except(socketId).emit(eventName, {
            //   msg: "You lost the bid.",
            //   auctionStatus: "SOLD",
            //   winnerStatus: false,
            // });

            logger.info(`PRODUCT_SOLD event processed for room: ${roomID}`);
        } catch (error) {
            logger.error("Failed to handle PRODUCT_SOLD event:" + error);
        }
    }

    /**
     * Handles bid placement by broadcasting the bid to a Redis channel
     * @param channel - The client's channel instance
     * @param bidderMeta - The ID of the client placing the bid
     */
    async publishBid(channel: string, bidderMeta: any) {
        await redisPub.publish(channel, bidderMeta);
    }
}
