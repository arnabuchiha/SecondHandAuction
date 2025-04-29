import cache from "../config/CacheManagerConfig";

export class CacheService {
    constructor() {}

    // getClient is deprecated; cache-manager doesn't expose a raw client
    getClient(): any {
        return cache;
    }

    /**
     * Sets a value in Cache.
     * Automatically serializes objects to JSON.
     * @param key - Cache key
     * @param value - Value to store
     */
    async set<T>(key: string, value: T, ttl?: number): Promise<void> {
        try {
            await cache.set(key, value, ttl);
            console.log(`Data successfully set for key: ${key}`);
        } catch (error) {
            console.error(`Error setting data for key ${key}:`, error);
            throw error;
        }
    }
    /**
     * Sets a value in all stores of Cache.
     * Automatically serializes objects to JSON.
     * @param key - Cache key
     * @param value - Value to store
     */
    async setAll<T>(key: string, value: T, ttl?: number): Promise<void> {
        try {
            await cache.set(key, value, ttl);
            await cache.stores[1].set(key, value, ttl);
            console.log(`Data successfully set for key: ${key}`);
        } catch (error) {
            console.error(`Error setting data for key ${key}:`, error);
            throw error;
        }
    }
    /**
     * Gets a value from Cache.
     * Automatically deserializes JSON strings into objects.
     * @param key - Cache key
     * @returns The stored value or null if not found
     */
    async get<T>(key: string): Promise<T | null> {
        try {
            const data = await cache.get<T>(key);
            return data ?? null;
        } catch (error) {
            console.error(`Error retrieving data for key ${key}:`, error);
            throw error;
        }
    }

    /**
     * Gets a nested value from a stored object  using a dot-separated path.
     * @param key - Cache key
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
     * @param key - Cache key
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
                throw new Error(`Key ${key} not found in Cache.`);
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
     * Deletes a key from Cache.
     * @param key - Cache key
     */
    async delete(key: string): Promise<void> {
        try {
            await cache.del(key);
            console.log(`Successfully deleted key: ${key}`);
        } catch (error) {
            console.error(`Error deleting key ${key}:`, error);
            throw error;
        }
    }

    /**
     * Disconnect from Cache.
     */
    async disconnect(): Promise<void> {
        // No-op for cache-manager/Keyv
        console.log("Disconnected from cache-manager (noop for Keyv).");
    }
}
