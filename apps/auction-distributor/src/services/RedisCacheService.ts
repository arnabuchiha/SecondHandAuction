import Redis from "ioredis";
require("dotenv").config();
export class RedisCacheService {
    private redis: Redis;
    isLocal = process.env.NODE_ENV === "local";
    constructor() {
        const redisURI = `${this.isLocal ? "redis" : "rediss"}://${process.env.REDIS_USERNAME}:${process.env.REDIS_PASSWORD}@${process.env.REDIS_HOST}:${process.env.REDIS_PORT}`;

        const redisOptions = {
            maxRetriesPerRequest: null,
            ...(!this.isLocal && { tls: { rejectUnauthorized: false } }),
        };
        this.redis = new Redis(redisURI, redisOptions);
    }

    getClient(): Redis {
        return this.redis;
    }

    /**
     * Sets a value in Redis.
     * Automatically serializes objects to JSON.
     * @param key - Redis key
     * @param value - Value to store
     */
    async set<T>(key: string, value: T): Promise<void> {
        try {
            const serializedValue = JSON.stringify(value);
            await this.redis.set(key, serializedValue);
            console.log(`Data successfully set for key: ${key}`);
        } catch (error) {
            console.error(`Error setting data for key ${key}:`, error);
            throw error;
        }
    }

    /**
     * Gets a value from Redis.
     * Automatically deserializes JSON strings into objects.
     * @param key - Redis key
     * @returns The stored value or null if not found
     */
    async get<T>(key: string): Promise<T | null> {
        try {
            const data = await this.redis.get(key);
            return data ? JSON.parse(data) : null;
        } catch (error) {
            console.error(`Error retrieving data for key ${key}:`, error);
            throw error;
        }
    }

    /**
     * Gets a nested value from a stored object  using a dot-separated path.
     * @param key - Redis key
     * @param path - Dot-separated path to the nested property
     * @returns The nested value or undefined if not found
     */
    async getNested<T>(key: string, path: string): Promise<T | undefined> {
        try {
            const data = await this.get<any>(key);
            if (!data) return undefined;

            const keys = path.split(".");
            let result: any = data;

            for (const key of keys) {
                if (result[key] === undefined) return undefined;
                result = result[key];
            }

            return result;
        } catch (error) {
            console.error(
                `Error retrieving nested data for key ${key} at path ${path}:`,
                error
            );
            throw error;
        }
    }

    /**
     * Updates a nested value in a stored object.
     * If the key does not exist, it will throw an error.
     * @param key - Redis key
     * @param path - Dot-separated path to the nested property
     * @param newValue - New value for the nested property
     */
    async updateNested(
        key: string,
        path: string,
        newValue: any
    ): Promise<void> {
        try {
            const data = await this.get<any>(key);

            if (!data) {
                throw new Error(`Key ${key} not found in Redis.`);
            }

            const keys = path.split(".");
            let current = data;

            for (let i = 0; i < keys.length - 1; i++) {
                const key = keys[i];
                if (!current[key]) {
                    throw new Error(
                        `Path ${keys.slice(0, i + 1).join(".")} does not exist.`
                    );
                }
                current = current[key];
            }

            current[keys[keys.length - 1]] = newValue;

            await this.set(key, data);
            console.log(
                `Successfully updated nested value for key ${key} at path ${path}`
            );
        } catch (error) {
            console.error(
                `Error updating nested data for key ${key} at path ${path}:`,
                error
            );
            throw error;
        }
    }

    /**
     * Deletes a key from Redis.
     * @param key - Redis key
     */
    async delete(key: string): Promise<void> {
        try {
            await this.redis.del(key);
            console.log(`Successfully deleted key: ${key}`);
        } catch (error) {
            console.error(`Error deleting key ${key}:`, error);
            throw error;
        }
    }

    /**
     * Disconnect from Redis.
     */
    async disconnect(): Promise<void> {
        await this.redis.quit();
        console.log("Disconnected from Redis.");
    }
}
