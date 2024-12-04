import { pub, sub } from "../cache";
import { logger } from "./Logger";
import { CurrentAuctionMeta } from "../interfaces/interfaceTypes";

export class RedisEventHandler {
  constructor(
    private onPlaceBidHandler: (roomId: string, message: any) => Promise<void>,
  ) {}
  // Initialize Redis subscriptions for relevant channels
  subscribeToChannels() {
    sub.psubscribe("*|PLACE_BID", (err, count) => {
      if (err) {
        logger.error("Failed to subscribe to pattern:", err);
        return;
      }
      logger.info(
        `Subscribed to ${count} channel(s) matching pattern '*|PLACE_BID'`,
      );
    });

    sub.psubscribe("*|REQUEST_INFO", (err, count) => {
      if (err) {
        logger.error("Failed to subscribe to REQUEST_INFO:", err);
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
    sub.on("pmessage", async (pattern, channel, message) => {
      logger.info(
        `Pattern: ${pattern}, Channel: ${channel}, Message: ${message}`,
      );
      logger.debug(
        `Pattern: ${pattern}, Channel: ${channel}, Message: ${message}`,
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
    await pub.publish(
      `${roomId}|MAIN_AUCTION_STARTED`,
      JSON.stringify({
        msg: "Auction Started For the day!!",
        pauseTimer: 10000,
        AuctionStatus: "LIVE",
      }),
    );
  }

  async publishAuctionEnd(roomId: string) {
    await pub.publish(
      `${roomId}|MAIN_AUCTION_ENDED`,
      JSON.stringify({
        msg: "Auction Ended For the day!!",
        pauseTimer: 10000,
        auctionStatus: "PAUSE",
      }),
    );
  }
  async publicPreparingNext(roomId: string) {
    await pub.publish(
      `${roomId}|PREPARING_NEXT_ITEM`,
      JSON.stringify({
        msg: "Preparing next item for auction!!",
        timestamp: Date.now(),
        pauseTimer: 20000,
        auctionStatus: "PAUSE",
      }),
    );
  }
  async publishProductUnSold(roomId: string) {
    await pub.publish(
      `${roomId}|UNSOLD`,
      JSON.stringify({
        auctionStatus: "UNSOLD",
        msg: "Item was unsold",
        pauseTimer: 10000,
      }),
    );
  }
  async publishProductSold(
    roomId: string,
    userId: string,
    socketId: string,
    price: number,
    listingId: string,
  ) {
    console.log("SOLD", roomId);
    await pub.publish(
      `${roomId}|PRODUCT_SOLD`,
      JSON.stringify({
        winnerId: userId,
        socketId: socketId,
        currentPrice: price,
        listingId,
        pauseTimer: 10000,
        msg: "PLEASE WAIT FOR THE NEXT AUCTION TO START",
        auctionStatus: "SOLD",
      }),
    );
  }

  async notifyBidInvalid(roomId: string, userId: string, reason: string) {
    await pub.publish(
      `${roomId}|BID_INVALID`,
      JSON.stringify({
        userId,
        reason,
        msg: "Bid was not accepted.",
      }),
    );
  }
  async publishPriceUpdate(roomId: string, auctionMeta: CurrentAuctionMeta) {
    await pub.publish(`${roomId}|PRICE_UPDATE`, JSON.stringify(auctionMeta));
  }
}
