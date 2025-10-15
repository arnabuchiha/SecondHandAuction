import { Server, Socket } from "socket.io";
import { redisPub, redisSub } from "../config/redis";
import { CacheService } from "./CacheService";
import AuctionService from "./AuctionService";
import { RedisPubSubService } from "./RedisPubSubService";
import { logger } from "./Logger";
import { CurrentAuctionMeta } from "../types/interfaceTypes";
import { ClerkExpressRequireAuth } from "@clerk/clerk-sdk-node";
import {
    clerkAuthSocketMiddleware,
    roleMiddleware,
} from "../middleware/socketClerkAuth";
import { UserRole } from "@prisma/client";
import prisma from "../config/prisma";
import { KeyVRedisClient } from "../config/CacheManagerConfig";
require("dotenv").config();

class SocketService {
    private readonly _io: Server;
    private redisCacheService: CacheService;
    private auctionService: AuctionService;
    private redisPubSubService: RedisPubSubService;

    constructor() {
        logger.info("Initializing Socket Server...");
        this.redisCacheService = new CacheService();
        this.auctionService = new AuctionService();
        this._io = new Server({
            cors: {
                allowedHeaders: ["*"],
                origin: "*",
            },
        });

        this.redisPubSubService = new RedisPubSubService(this._io);

        this.redisPubSubService.initSubscription();
    }

    /**
     * Initializes Socket.IO event listeners
     */
    public initListeners() {
        logger.info("Initializing socket event listeners...");
        this._io.use(clerkAuthSocketMiddleware);

        this._io.on("connect", (socket: any) => {
            console.log("new client", socket.data.user);
            logger.info(`New client connected: ${socket.id}`);
            this.setupSocketHandlers(socket);
        });
        KeyVRedisClient.on("reconnecting", async () => {
            logger.error(
                "Redis server disconnect. Probable crash! Reconnecting..."
            );
            this._io.emit(
                `SERVER_DOWN`,
                JSON.stringify({ message: "Redis server disconnected" })
            );
        });
    }

    private setupSocketHandlers(socket: Socket) {
        socket.on("joinRoom", async (roomID: string) => {
            // Fetch auction status first
            const auction = await prisma.auction.findUnique({
                where: { id: roomID },
                select: { status: true }, // Fetch only the status field
            });

            if (!auction) {
                return socket.emit(`${roomID}|ERROR`, {
                    message: "Auction not found",
                });
            }

            // Check if the auction is completed or canceled
            let metadata;
            if (["COMPLETED", "CANCELLED"].includes(auction.status)) {
                metadata = await this.getMetadata(roomID);
                socket.emit(`${roomID}|REQUEST_INFO`, {
                    auctionStatus: auction.status,
                });
            } else {
                // Otherwise, fetch metadata and auction details
                metadata = await this.handleJoinRoom(socket, roomID);
                socket.emit(`${roomID}|REQUEST_INFO`, metadata);
            }
            if (metadata)
                socket.emit(
                    `${roomID}|AUCTION_DETAILS`,
                    await this.auctionService.getAuctionItems(
                        roomID,
                        metadata.currentRoundNumber
                    )
                );
        });

        socket.on(`PLACE_BID`, async (bidderMeta: any) => {
            const buyer = await prisma.buyer.findFirst({
                where: {
                    user: {
                        clerkId: socket.data.user,
                    },
                },
            });

            if (!buyer) return null;

            await this.redisPubSubService.publishBid(
                `${bidderMeta.auctionId}|PLACE_BID`,
                JSON.stringify({ ...bidderMeta, userId: buyer.userId })
            );
        });
    }

    /**
     * Handles client joining a specific room
     * @param socket - The client's socket instance
     * @param roomID - The room ID the client wants to join
     */
    private async handleJoinRoom(socket: Socket, roomID: string) {
        console.log(`Client ${socket.id} is joining room: ${roomID}`);
        socket.join(roomID); // Adds the client to the specified room

        return this.getMetadata(roomID);
    }
    private async getMetadata(roomID: String) {
        const metadata: CurrentAuctionMeta | null =
            await this.redisCacheService.get(`currentAuctionMeta:${roomID}`);
        return metadata
            ? {
                  ...metadata,
                  timeElapsed: Date.now() - metadata.listingLastRefreshed,
              }
            : null;
    }
    /**
     * Getter for the Socket.IO server instance
     * @returns {Server} - The Socket.IO server instance
     */
    get io(): Server {
        return this._io;
    }
}

export default SocketService;
