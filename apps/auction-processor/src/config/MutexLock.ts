import { EventEmitter } from "events";

export interface Lock<V = unknown> {
    /**
     * Acquires the lock for the specified key till TTL
     * @param key - The key to acquire the lock for
     * @param ttl - The time to live for the lock
     * @returns A promise that resolves with the value of the lock or undefined
     */
    acquire(key: string, ttl: number): Promise<V | undefined>;
    /**
     * Acquires the lock for the specified key till TTL or throws an error if the lock is already acquired
     * @param key - The key to acquire the lock for
     * @param ttl - The time to live for the lock
     * @returns A promise that resolves with the value of the lock or undefined
     */
    acquireOrFail(key: string, ttl: number): Promise<V | undefined>;
    /**
     * Releases the lock for the specified key
     * @param key - The key to release the lock for
     * @param value - The value to pass to the next waiter
     */
    release(key: string, value?: V): void;
}

export function createLock<V = unknown>(): Lock<V> {
    const locked: Record<string, boolean> = {};
    const ee = new EventEmitter();
    ee.setMaxListeners(0);

    // keep track of per-key TTL timers so we can clear them if released manually
    const timers: Record<string, NodeJS.Timeout> = {};

    // actual release logic
    function doRelease(key: string, value?: V) {
        delete locked[key];
        if (timers[key]) {
            clearTimeout(timers[key]);
            delete timers[key];
        }
        // wake up any waiters
        setImmediate(() => ee.emit(key, value));
    }

    function scheduleTtlRelease(key: string, ttl: number) {
        // clear any old timer just in case
        if (timers[key]) clearTimeout(timers[key]);
        timers[key] = setTimeout(() => doRelease(key), ttl);
    }

    return {
        acquire(key: string, ttl: number): Promise<V | undefined> {
            return new Promise((resolve) => {
                const grant = (value?: V) => {
                    locked[key] = true;
                    scheduleTtlRelease(key, ttl);
                    resolve(value);
                };

                if (!locked[key]) {
                    // immediate grant
                    return grant(undefined);
                }

                // otherwise queue up
                const tryAcquire = (value?: V) => {
                    if (!locked[key]) {
                        ee.off(key, tryAcquire);
                        grant(value);
                    }
                };
                ee.on(key, tryAcquire);
            });
        },

        acquireOrFail(key: string, ttl: number): Promise<V | undefined> {
            return new Promise((resolve, reject) => {
                if (!locked[key]) {
                    locked[key] = true;
                    scheduleTtlRelease(key, ttl);
                    resolve(undefined);
                } else {
                    reject(new Error(`Lock for "${key}" is already acquired`));
                }
            });
        },

        release(key: string, value?: V): void {
            doRelease(key, value);
        },
    };
}
