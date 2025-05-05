import { Keyv } from "keyv";
import { createCache } from "cache-manager";
import { KeyvCacheableMemory } from "cacheable";
import KeyvMongo from "@keyv/mongo";
import KeyvRedis, { createKeyv, RedisClientOptions } from "@keyv/redis";
import { logger } from "../services/Logger";
const isLocal = process.env.NODE_ENV === "local";

const redisURI = `${isLocal ? "redis" : "redis"}://${process.env.REDIS_USERNAME}:${process.env.REDIS_PASSWORD}@${process.env.REDIS_HOST}:${process.env.REDIS_PORT}`;

const redisOptions: RedisClientOptions = {
    url: redisURI,
    disableOfflineQueue: true,
    pingInterval: 1000,
    socket: {
        reconnectStrategy: (retries: number) => Math.max(retries * 50, 2000),
        tls: false, // Enable TLS if you need to connect over SSL
    },
};
const keyv = createKeyv(redisOptions);
const KeyVRedisClient = keyv.store.client;
KeyVRedisClient.on("connect", () => logger.info("Redis: connecting…"));
KeyVRedisClient.on("ready", () => logger.info("Redis: ready to use"));
KeyVRedisClient.on("reconnecting", () =>
    logger.info("Redis: attempting to reconnect")
);
KeyVRedisClient.on("end", () => logger.info("Redis: disconnected"));
KeyVRedisClient.on("error", (err: any) => console.error("Redis error:", err));

keyv.on("error", (err) => {
    logger.warn("Will try to reconnect!!", err);
});
const cache = createCache({
    stores: [keyv],
    nonBlocking: true,
});
export { KeyVRedisClient };
export default cache;
