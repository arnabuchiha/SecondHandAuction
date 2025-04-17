import { Keyv } from "keyv";
import { createCache } from "cache-manager";
import { KeyvCacheableMemory } from "cacheable";
import KeyvMongo from "@keyv/mongo";
// Memory store by default
const cache = createCache({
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

export default cache;
