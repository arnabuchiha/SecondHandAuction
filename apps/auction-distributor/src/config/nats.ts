import { connect, NatsConnection, StringCodec, Subscription } from "nats";
import { logger } from "../services/Logger";
require("dotenv").config();

// NATS connection configuration
const natsConfig = {
    servers: process.env.NATS_URL || "nats://localhost:4222",
    token: process.env.NATS_TOKEN,
    user: process.env.NATS_USER,
    pass: process.env.NATS_PASSWORD,
    // Add reconnect options
    reconnect: true,
    maxReconnectAttempts: -1, // Unlimited reconnect attempts
    reconnectTimeWait: 2000, // 2 seconds between reconnect attempts
};

// StringCodec for encoding/decoding messages
const sc = StringCodec();

// Initialize NATS connection
let natsConn: NatsConnection | null = null;

/**
 * Connect to NATS server
 */
async function initNats() {
    try {
        natsConn = await connect(natsConfig);
        logger.info(`Connected to NATS at ${natsConfig.servers}`);
        
        // Setup connection close handler
        natsConn.closed().then(() => {
            logger.info('NATS connection closed');
        }).catch((err) => {
            logger.error(`NATS connection closed with error: ${err}`);
        });
        
        return natsConn;
    } catch (err) {
        logger.error(`Failed to connect to NATS: ${err}`);
        throw err;
    }
}

/**
 * Publish a message to a NATS subject
 */
async function natsPublish(subject: string, data: any) {
    if (!natsConn) {
        await initNats();
    }
    
    try {
        const jsonData = typeof data === 'string' ? data : JSON.stringify(data);
        natsConn?.publish(subject, sc.encode(jsonData));
        return true;
    } catch (err) {
        logger.error(`Failed to publish to ${subject}: ${err}`);
        return false;
    }
}

/**
 * Subscribe to a NATS subject
 */
function natsSubscribe(subject: string, callback: (subject: string, message: string) => void): Subscription {
    if (!natsConn) {
        throw new Error("NATS connection not established");
    }
    
    const sub = natsConn.subscribe(subject);
    
    // Process incoming messages
    (async () => {
        for await (const msg of sub) {
            const decodedMsg = sc.decode(msg.data);
            callback(msg.subject, decodedMsg);
        }
    })().catch((err) => {
        logger.error(`Error processing NATS messages: ${err}`);
    });
    
    return sub;
}

export { 
    initNats, 
    natsPublish, 
    natsSubscribe, 
    natsConn,
    sc
}; 