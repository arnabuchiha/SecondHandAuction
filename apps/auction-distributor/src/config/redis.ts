import Redis from 'ioredis';
require('dotenv').config();

const redisURI = `redis://${process.env.REDIS_USERNAME}:
${process.env.REDIS_PASSWORD}@${process.env.REDIS_HOST}:
${process.env.REDIS_PORT}`;


const redisSub = new Redis(redisURI);
const redisPub = new Redis(redisURI);
export {redisSub, redisPub};