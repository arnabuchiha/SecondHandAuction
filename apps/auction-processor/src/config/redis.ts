import Redis from "ioredis";
import { CacheService } from "../services/CacheService";
require("dotenv").config();
const isLocal = process.env.NODE_ENV === "local";

const redisURI = `${isLocal ? "redis" : "rediss"}://${process.env.REDIS_USERNAME}:${process.env.REDIS_PASSWORD}@${process.env.REDIS_HOST}:${process.env.REDIS_PORT}`;

const redisOptions = {
    maxRetriesPerRequest: null,
    ...(!isLocal && { tls: { rejectUnauthorized: false } }),
};
const redisSub = new Redis(redisURI, redisOptions);
const redisPub = new Redis(redisURI, redisOptions);
const cacheService = new CacheService();
export { redisSub, redisPub, cacheService };
