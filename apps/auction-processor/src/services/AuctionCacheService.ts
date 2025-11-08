import { Listing } from "../interfaces/interfaceTypes";
import { logger } from "./Logger";

export class AuctionCacheService {
    private auctionItemCacheRound1: Map<string, string[]>;
    private auctionItemCacheRound2: Map<string, string[]>;

    constructor() {
        this.auctionItemCacheRound1 = new Map<string, string[]>();
        this.auctionItemCacheRound2 = new Map<string, string[]>();
    }

    /**
     * Get cached auction item IDs for a specific round
     * @param auctionId - The ID of the auction
     * @param round - The round number (1 or 2)
     * @returns Array of item IDs or empty array if not found
     */
    public getCachedIds(auctionId: string, round: 1 | 2): string[] {
        const cache = round === 1 ? this.auctionItemCacheRound1 : this.auctionItemCacheRound2;
        return cache.get(auctionId) || [];
    }

    /**
     * Populate cache from database results
     * @param auctionId - The ID of the auction
     * @param items - Array of item IDs to cache
     * @param round - The round number (1 or 2)
     */
    public populateCacheFromDB(auctionId: string, items: string[], round: 1 | 2): void {
        try {
            const cache = round === 1 ? this.auctionItemCacheRound1 : this.auctionItemCacheRound2;
            cache.set(auctionId, items);
            logger.info(`Cache populated for auction ${auctionId} round ${round} with ${items.length} items`);
        } catch (error) {
            logger.error(`Error populating cache for auction ${auctionId} round ${round}: ${error}`);
        }
    }

    /**
     * Get auction item IDs for a specific round
     * @param auctionId - The ID of the auction
     * @param round - The round number (1 or 2)
     * @returns Array of item IDs
     */
    public getAuctionItemIdsForRound(auctionId: string, round: 1 | 2): string[] {
        return this.getCachedIds(auctionId, round);
    }

    /**
     * Push items to round 2 cache (for unsold items from round 1)
     * @param auctionId - The ID of the auction
     * @param itemIds - Array of unsold item IDs or single id to move to round 2
     */
    public pushToRound2Cache(auctionId: string, itemIds: string[] | string): void {
        try {
            const existing = this.auctionItemCacheRound2.get(auctionId) || [];
            const incoming = Array.isArray(itemIds) ? itemIds : [itemIds];
            // merge while preserving order, then dedupe
            const merged = [...existing, ...incoming];
            const unique = Array.from(new Set(merged));
            this.auctionItemCacheRound2.set(auctionId, unique);
            logger.info(`Pushed ${incoming.length} item(s) to round2 cache for auction ${auctionId} (total: ${unique.length})`);
        } catch (error) {
            logger.error(`Error pushing items to round 2 cache for auction ${auctionId}: ${error}`);
        }
    }

    /**
     * Remove a specific listing id from the round2 cache (used when sold in round2)
     * @param auctionId - auction id
     * @param listingId - listing id to remove
     */
    public removeFromRound2Cache(auctionId: string, listingId: string): void {
        try {
            const existing = this.auctionItemCacheRound2.get(auctionId) || [];
            const filtered = existing.filter((id) => id !== listingId);
            if (filtered.length === 0) {
                this.auctionItemCacheRound2.delete(auctionId);
            } else {
                this.auctionItemCacheRound2.set(auctionId, filtered);
            }
            logger.info(`Removed listing ${listingId} from round2 cache for auction ${auctionId}`);
        } catch (error) {
            logger.error(`Error removing listing ${listingId} from round2 cache for auction ${auctionId}: ${error}`);
        }
    }

    /**
     * Clear auction caches for a specific auction
     * @param auctionId - The ID of the auction to clear caches for
     */
    public clearAuctionCaches(auctionId: string): void {
        try {
            this.auctionItemCacheRound1.delete(auctionId);
            this.auctionItemCacheRound2.delete(auctionId);
            logger.info(`Caches cleared for auction ${auctionId}`);
        } catch (error) {
            logger.error(`Error clearing caches for auction ${auctionId}: ${error}`);
        }
    }

    /**
     * Check if auction has items in round 2
     * @param auctionId - The ID of the auction
     * @returns boolean indicating if round 2 items exist
     */
    public hasRound2Items(auctionId: string): boolean {
        const round2Items = this.getCachedIds(auctionId, 2);
        return round2Items.length > 0;
    }

    /**
     * Get the total number of items in cache for an auction by round
     * @param auctionId - The ID of the auction
     * @param round - The round number (1 or 2)
     * @returns number of cached items
     */
    public getCachedItemCount(auctionId: string, round: 1 | 2): number {
        return this.getCachedIds(auctionId, round).length;
    }
}