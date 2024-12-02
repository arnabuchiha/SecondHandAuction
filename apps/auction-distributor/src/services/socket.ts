import {Server, Socket} from 'socket.io';
import {redisPub, redisSub} from "../config/redis";
import { RedisCacheService } from './RedisCacheService';
import AuctionService from "./AuctionService";
require('dotenv').config();

const currentAuctionMeta = {
    activeIndex:-1,
    maxIndex:2,
    listingId:"101",
    auctionId:"674852b954a42cb28b7bf730",
    listingLastRefreshed:1089483048,
    originalPrice:500,
    currentPrice:-1,
    decrementPrice:8,
    decrementInterval:-1,
    minimumPrice:420,
    status:'AVAILABLE',
    roundNumber:0,
    productSection:""
  };

  const eventMap:any = {
    PREPARING_NEXT_ITEM: "PREPARING_NEXT_ITEM",
    PRODUCT_SOLD: "PRODUCT_SOLD",
    UNSOLD: "PRODUCT_UNSOLD",
    MAIN_AUCTION_STARTED: "MAIN_AUCTION_STARTED",
    MAIN_AUCTION_ENDED: "MAIN_AUCTION_ENDED",
};

class SocketService {
    private readonly _io: Server;
    private redisCacheService: RedisCacheService;
    private auctionService: AuctionService;
    constructor() {
        console.log("Initializing Socket Server...");
        this.redisCacheService = new RedisCacheService();
        // Initialize the Socket.IO server
        this._io = new Server({
            cors: {
                allowedHeaders: ["*"],
                origin: "*",
            },
        });
        this.auctionService = new AuctionService();
        // Subscribe to all Redis channels
        this.setupRedisSubscription();
    }

    private async fetchFromCache<T>(key: string): Promise<T | null> {
        try {
          return await this.redisCacheService.get<T>(key);
        } catch (error) {
        //   logger.error(`Error fetching key "${key}" from cache: ${error}`);
          return null;
        }
      }


    public async getCurrentAuctionMeta() {
        return await this.fetchFromCache<typeof currentAuctionMeta>('currentAuctionMeta');
      }

    /**
     * Initializes Redis Pub/Sub listeners
     */
    private setupRedisSubscription() {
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
    private handleRedisMessage(pattern: string, channel: string, message: string) {
        console.log(`Message received from channel "${channel}":`, message);
        // console.log(`Message: ${message}`);
        // console.log(`Pattern: ${pattern}`);

        const [roomID, topic] = channel.split("|"); // Assuming the channel format is RoomID|Topic
        if (roomID) {
            console.log(`Broadcasting message to room "${roomID}" with topic "${topic}".`);



            const roomName = "ROOM_1"; // This can be dynamic

            const eventSuffix = eventMap[topic] || "UPDATE";
            const eventName = `${roomName}|${eventSuffix}`;

            if(eventSuffix=='PRODUCT_SOLD'){
                try {
                    // Parse the Redis message to extract winner socket ID
                    const winnerObjFromServer = JSON.parse(message);
                    const winnerSocketId = winnerObjFromServer.socketId;
                    // console.log('winner',winnerObjFromServer,roomID)
                    console.log('emitting to client',eventName);
                    // Emit winner message
                    this._io.to(winnerObjFromServer.socketId).emit(eventName, {msg:"You are the winner!",auctionStatus:'SOLD',winnerStatus:true});

                    // Broadcast loser message to others in the room
                    this._io.to(roomID).except(winnerObjFromServer.socketId).emit(eventName, {msg:"You lost the bid.",auctionStatus:'SOLD',winnerStatus:false});
                } catch (error) {
                    console.error("Failed to parse Redis message or emit events:", error);
                }
            }
            else{
            this._io.to(roomName).emit(eventName, JSON.parse(message));
            }

        } else {
            console.warn(`Invalid channel format, unable to extract roomID: ${channel}`);
        }
    }

    /**
     * Initializes Socket.IO event listeners
     */
    public initListeners() {
        console.log("Initializing socket event listeners...");

        this._io.on("connect", (socket) => {
            console.log(`New client connected: ${socket.id}`);

            // Handle room joining
            socket.on("joinRoom", async(roomID: string) => {
                this.handleJoinRoom(socket, roomID);
                //suppose this is getting Metadata for the given roomId
                let currentLiveAuctionMeta = await this.getCurrentAuctionMeta();
                if(currentLiveAuctionMeta){
                let timeElapsed = Date.now() - currentLiveAuctionMeta.listingLastRefreshed;
                this._io.to(socket.id).emit(`${roomID}|REQUEST_INFO`,JSON.stringify({...currentLiveAuctionMeta,timeElapsed}))
                }
        });

            // Handle placing bids
            socket.on(`ROOM_1|PLACE_BID`, (bidderMeta: any) => this.handlePlaceBid(bidderMeta));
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

        let currentLiveAuctionMeta = await this.getCurrentAuctionMeta();
        socket.emit("auctionDetails", currentLiveAuctionMeta);
    }

    /**
     * Handles bid placement by broadcasting the bid to a Redis channel
     * @param socket - The client's socket instance
     * @param clientId - The ID of the client placing the bid
     */
    private async handlePlaceBid(bidderMeta:any) {
        console.log('GOT BIDDER META',JSON.parse(bidderMeta));
        //socketId Mapper Required?
        // const message = JSON.stringify({ winnerId: clientId,winnerSocketId:socket.id });
        await redisPub.publish(`ROOM_1|PLACE_BID`, bidderMeta);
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