import { pub, sub } from "../cache";
import { logger } from "./Logger";
import { CurrentAuctionMeta } from "../interfaces/interfaceTypes";
import {
  AuctionEndEvent,
  AuctionStartEvent,
  PreparingNextItem,
  PriceUpdateEvent,
  ProductSoldEvent,
  ProductUnSoldEvent,
} from "../types/AuctionEvents";
import { createEvent } from "../utils/AuctionEventUtil";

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
    const event = createEvent<AuctionStartEvent>(
      "MAIN_AUCTION_STARTED",
      roomId,
      {
        msg: "Auction Started For the day!!",
        pauseTimer: 10000,
        auctionStatus: "LIVE",
      },
    );
    await pub.publish(`${roomId}|MAIN_AUCTION_STARTED`, JSON.stringify(event));
  }

  async publishAuctionEnd(roomId: string) {
    const event = createEvent<AuctionEndEvent>("MAIN_AUCTION_ENDED", roomId, {
      msg: "Auction Ended For the day!!",
      pauseTimer: 10000,
      auctionStatus: "PAUSE",
    });

    await pub.publish(`${roomId}|MAIN_AUCTION_ENDED`, JSON.stringify(event));
  }
  async publicPreparingNext(roomId: string) {
    const event = createEvent<PreparingNextItem>(
      "PREPARING_NEXT_ITEM",
      roomId,
      {
        auctionStatus: "PAUSE",
        msg: "Item was unsold",
        pauseTimer: 10000,
      },
    );
    await pub.publish(`${roomId}|PREPARING_NEXT_ITEM`, JSON.stringify(event));
  }
  async publishProductUnSold(roomId: string) {
    const event = createEvent<ProductUnSoldEvent>("PRODUCT_UNSOLD", roomId, {
      auctionStatus: "UNSOLD",
      msg: "Item was unsold",
      pauseTimer: 10000,
    });

    await pub.publish(`${roomId}|PRODUCT_UNSOLD`, JSON.stringify(event));
  }
  async publishProductSold(
    roomId: string,
    userId: string,
    socketId: string,
    price: number,
    listingId: string,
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
    await pub.publish(`${roomId}|PRODUCT_SOLD`, JSON.stringify(event));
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
    const event = createEvent<PriceUpdateEvent>("PRICE_UPDATE", roomId, {
      ...auctionMeta,
    });

    await pub.publish(`${roomId}|PRICE_UPDATE`, JSON.stringify(event));
  }
}
