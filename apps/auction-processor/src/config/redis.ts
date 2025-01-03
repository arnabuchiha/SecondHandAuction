import Redis from "ioredis";
import { RedisCacheService } from "../services/RedisCacheService";
require("dotenv").config();

const redisURI = `rediss://${process.env.REDIS_USERNAME}:
${process.env.REDIS_PASSWORD}@${process.env.REDIS_HOST}:
${process.env.REDIS_PORT}`;

const redisSub = new Redis(redisURI);
const redisPub = new Redis(redisURI);
const cacheService = new RedisCacheService();
export { redisSub, redisPub, cacheService };
