import { redisPub, redisSub } from "../config/redis";
import { Server } from "socket.io";
import { logger } from "./Logger";

export class RedisPubSubService {
  private _io: Server;

  constructor(io: Server) {
    this._io = io;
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
      console.log(`Redis message from Redis channel: ${channel}:${message}`);
      const [roomID, topic] = channel.split("|");
      const eventMap: Record<string, string> = {
        PREPARING_NEXT_ITEM: "PREPARING_NEXT_ITEM",
        PRODUCT_SOLD: "PRODUCT_SOLD",
        UNSOLD: "PRODUCT_UNSOLD",
        MAIN_AUCTION_STARTED: "MAIN_AUCTION_STARTED",
        MAIN_AUCTION_ENDED: "MAIN_AUCTION_ENDED",
      };

      const eventSuffix = eventMap[topic] || "UPDATE";
      const eventName = `${roomID}|${eventSuffix}`;

      if (eventSuffix === "PRODUCT_SOLD") {
        try {
          const winnerObj = JSON.parse(message);
          this._io.to(winnerObj.socketId).emit(eventName, {
            msg: "You are the winner!",
            auctionStatus: "SOLD",
            winnerStatus: true,
          });
          this._io.to(roomID).except(winnerObj.socketId).emit(eventName, {
            msg: "You lost the bid.",
            auctionStatus: "SOLD",
            winnerStatus: false,
          });
        } catch (error) {
          console.error("Failed to parse Redis message or emit events:", error);
        }
      } else {
        this._io.to(roomID).emit(eventName, JSON.parse(message));
      }
    } catch (error) {
      logger.error("Failed to parse Redis message or emit event:", error);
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
