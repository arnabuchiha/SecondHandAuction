import { Keyv } from "keyv";
import { createCache } from "cache-manager";
import { KeyvCacheableMemory } from "cacheable";
import KeyvMongo from "@keyv/mongo";
import KeyvRedis from "@keyv/redis";
const isLocal = process.env.NODE_ENV === "local";

const redisURI = `${isLocal ? "redis" : "rediss"}://${process.env.REDIS_USERNAME}:${process.env.REDIS_PASSWORD}@${process.env.REDIS_HOST}:${process.env.REDIS_PORT}`;

const redisSettings = {
  maxRetriesPerRequest: null,
  ...(!isLocal && { tls: { rejectUnauthorized: false } }),
};

const redisOptions = {
  url: redisURI,

  socket: {
    retryStrategy: (retries: number) => Math.min(retries * 50, 500),
    tls: !isLocal, // Enable TLS if you need to connect over SSL
  },
};

const cache = createCache({
  stores: [new Keyv({ store: new KeyvRedis(redisOptions) })],
  nonBlocking: true,
});
const persistentCache = createCache({
  stores: [
    new Keyv({
      store: new KeyvMongo({
        uri: process.env.DATABASE_URL,
        collection: "auction-cache",
      }),
    }),
  ],
  nonBlocking: true,
});
export { cache, persistentCache };
