import Redis from "ioredis";
import { RedisCacheService } from "../services/RedisCacheService";
require("dotenv").config();

const redisURI = `redis://${process.env.REDIS_USERNAME}:
${process.env.REDIS_PASSWORD}@${process.env.REDIS_HOST}:
${process.env.REDIS_PORT}`;
console.log(redisURI);
const redisSub = new Redis(redisURI, {
  maxRetriesPerRequest: null,
  // tls: {
  //   rejectUnauthorized: false,
  // },
});
const redisPub = new Redis(redisURI, {
  maxRetriesPerRequest: null,
  // tls: {
  //   rejectUnauthorized: false,
  // },
});
const cacheService = new RedisCacheService();
export { redisSub, redisPub, cacheService };
