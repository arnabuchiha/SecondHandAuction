import { initNats, natsPublish, natsSubscribe } from "../config/nats";
import { Server } from "socket.io";
import { logger } from "./Logger";
import { createEvent } from "../utils/AuctionEventUtil";
import { ProductSoldEvent } from "../types/AuctionEvents";

export class NatsPubSubService {
  private _io: Server;
  private subscriptions: any[] = [];

  constructor(io: Server) {
    this._io = io;
  }

  async initSubscription() {
    try {
      // Initialize NATS connection
      await initNats();

      // Subscribe to all messages using wildcard
      const subscription = natsSubscribe("*.*", this.handleNatsMessage.bind(this));
      this.subscriptions.push(subscription);
      
      logger.info("Subscribed to NATS subjects");
    } catch (error) {
      logger.error("Error subscribing to NATS subjects:", error);
      throw error;
    }
  }

  /**
   * Handles messages received from NATS
   * @param subject - The subject the message was published to
   * @param message - The actual message payload
   */
  handleNatsMessage(subject: string, message: string) {
    try {
      console.log(`NATS message received - Subject: ${subject}, Message: ${message}`);

      // Parse the subject to extract roomID and topic (e.g., "room123.PRODUCT_SOLD" -> roomID = "room123", topic = "PRODUCT_SOLD")
      const [roomID, topic] = subject.split(".");
      if (!roomID || !topic) {
        throw new Error(`Invalid subject format: ${subject}`);
      }

      // Convert NATS subject format (with dots) to Socket.IO event format (with pipes)
      const eventName = `${roomID}|${topic}`;

      // Parse the message
      const parsedMessage = JSON.parse(message);

      // Handle specific events
      switch (topic) {
        case "PRODUCT_SOLD":
          this.handleProductSold(roomID, eventName, parsedMessage);
          break;

        case "PRODUCT_UNSOLD":
        case "MAIN_AUCTION_STARTED":
        case "MAIN_AUCTION_ENDED":
        case "PREPARING_NEXT_ITEM":
          this._io.to(roomID).emit(eventName, parsedMessage);
          if (topic === "MAIN_AUCTION_STARTED") {
            this._io
              .to(roomID)
              .emit(`${roomID}|AUCTION_DETAILS`, parsedMessage);
          }
          break;
        case "PRICE_UPDATE":
          this._io.to(roomID).emit(eventName, parsedMessage);
          break;
        default: {
          logger.error("Error in event handler:" + topic);
          this._io.to(roomID).emit(eventName, parsedMessage);
        }
      }
    } catch (error) {
      logger.error("Failed to handle NATS message:", error);
    }
  }

  private handleProductSold(roomID: string, eventName: string, message: any) {
    try {
      logger.info(message.data);
      const { socketId, winnerId } = message.data;

      if (!socketId || !winnerId) {
        throw new Error("Invalid PRODUCT_SOLD message format");
      }
      const event = createEvent<ProductSoldEvent>("PRODUCT_SOLD", roomID, {
        ...message.data,
      });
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

      logger.info(`PRODUCT_SOLD event processed for room: ${roomID}`);
    } catch (error) {
      logger.error("Failed to handle PRODUCT_SOLD event:" + error);
    }
  }

  /**
   * Publishes a bid to a NATS subject
   * @param channel - The channel in Redis format (e.g. "roomId|PLACE_BID")
   * @param bidderMeta - The bid metadata
   */
  async publishBid(channel: string, bidderMeta: any) {
    // Convert Redis channel format (roomId|PLACE_BID) to NATS subject format (roomId.PLACE_BID)
    const [roomId, eventType] = channel.split("|");
    const natsSubject = `${roomId}.${eventType}`;
    
    await natsPublish(natsSubject, bidderMeta);
  }

  // Clean up subscriptions when shutting down
  cleanup() {
    this.subscriptions.forEach(sub => sub.unsubscribe());
    logger.info("NATS subscriptions cleaned up");
  }
} 