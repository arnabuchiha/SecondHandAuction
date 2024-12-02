import { RedisCacheService } from "./RedisCacheService";
import {
  CurrentAuctionMeta,
  Listing,
  AuctionCache,
} from "../interfaces/interfaceTypes";
import { logger } from "./Logger";

export class AuctionMetadataService {
  constructor(private cacheService: RedisCacheService) {}

  async getAuctionListings(auctionId: string): Promise<Listing[] | null> {
    return await this.cacheService.get<Listing[]>(
      // `auctionListings_${auctionId}`,
      `auctionListings`,
    );
  }

  async getCurrentAuctionMeta(
    roomId: string,
  ): Promise<CurrentAuctionMeta | null> {
    return await this.cacheService.get<CurrentAuctionMeta>(
      // `currentAuctionMeta_${roomId}`,
      `currentAuctionMeta`,
    );
  }

  // Get auction data from Redis cache based on auctionId
  async getAuctionInfoById(auctionId: string): Promise<AuctionCache | null> {
    try {
      const auctionData =
        await this.cacheService.get<AuctionCache[]>("auctionData");
      return auctionData?.find((item) => item.id === auctionId) || null;
    } catch (err) {
      logger.error("Error fetching auction info:", err);
      return null;
    }
  }

  async updateAuctionPrice(
    roomId: string,
    auctionId: string,
  ): Promise<CurrentAuctionMeta | null> {
    const auctionMeta = await this.getCurrentAuctionMeta(roomId);
    if (!auctionMeta) return null;

    const { originalPrice, roundNumber, decrementPrice, minimumPrice } =
      auctionMeta;

    // Calculate new price
    const newPrice = originalPrice - roundNumber * decrementPrice;

    if (newPrice <= minimumPrice) {
      // Mark the current listing as unsold
      const auctionListings = await this.getAuctionListings(auctionId);
      if (!auctionListings) return null;

      const listing = auctionListings[auctionMeta.activeIndex];
      listing.status = "UNSOLD";

      // Save updated listings to cache
      await this.cacheService.set(
        `auctionListings_${auctionId}`,
        auctionListings,
      );

      return null; // No further updates needed if price is below minimum
    }

    // Update the auction metadata
    const updatedMeta: CurrentAuctionMeta = {
      ...auctionMeta,
      currentPrice: newPrice,
      roundNumber: auctionMeta.roundNumber + 1,
      listingLastRefreshed: Date.now(),
    };

    await this.cacheService.set(`currentAuctionMeta_${roomId}`, updatedMeta);
    return updatedMeta;
  }
}
