import { Server } from "socket.io";
import { logger } from "./Logger";
import { NatsPubSubService } from "./NatsPubSubService";

export class RedisPubSubService {
  private _io: Server;
  private natsPubSub: NatsPubSubService;

  constructor(io: Server) {
    this._io = io;
    this.natsPubSub = new NatsPubSubService(io);
  }

  async initSubscription() {
    await this.natsPubSub.initSubscription();
    logger.info("Initialized subscription via NATS");
  }

  /**
   * Handles bid placement by broadcasting the bid to a NATS channel
   * @param channel - The client's channel instance
   * @param bidderMeta - The ID of the client placing the bid
   */
  async publishBid(channel: string, bidderMeta: any) {
    await this.natsPubSub.publishBid(channel, bidderMeta);
  }
}
