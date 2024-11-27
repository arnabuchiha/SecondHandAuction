import {Server, Socket} from 'socket.io';
import {redisPub, redisSub} from "../config/redis";
require('dotenv').config();

class SocketService {
    private readonly _io: Server;

    constructor() {
        console.log("Initializing Socket Server...");

        // Initialize the Socket.IO server
        this._io = new Server({
            cors: {
                allowedHeaders: ["*"],
                origin: "*",
            },
        });

        // Subscribe to all Redis channels
        this.setupRedisSubscription();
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
        console.log(`Message: ${message}`);
        console.log(`Pattern: ${pattern}`);

        const [roomID, topic] = channel.split("|"); // Assuming the channel format is RoomID|Topic
        if (roomID) {
            console.log(`Broadcasting message to room "${roomID}" with topic "${topic}".`);
            this._io.to(roomID).emit(topic || "UPDATE", JSON.parse(message));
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
            socket.on("joinRoom", (roomID: string) => this.handleJoinRoom(socket, roomID));

            // Handle placing bids
            socket.on("PLACE_BID", (clientId: string) => this.handlePlaceBid(socket, clientId));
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
        socket.emit("auctionDetails", {"auctionDetails":"value"})
    }

    /**
     * Handles bid placement by broadcasting the bid to a Redis channel
     * @param socket - The client's socket instance
     * @param clientId - The ID of the client placing the bid
     */
    private async handlePlaceBid(socket: any, clientId: string) {
        console.log(`Client ${socket.id} placed a bid.`);
        const message = JSON.stringify({ winnerId: clientId });
        await redisPub.publish("PLACE_BID", message);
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