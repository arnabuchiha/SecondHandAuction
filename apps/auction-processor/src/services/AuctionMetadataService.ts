import { RedisCacheService } from "./RedisCacheService";
import {
  AuctionMeta,
  Listing,
  AuctionCache,
} from "../interfaces/interfaceTypes";

export class AuctionMetadataService {
  constructor(private cacheService: RedisCacheService) {}

  async getCurrentAuctionMeta(roomId: string): Promise<AuctionMeta | null> {
    return await this.cacheService.get<AuctionMeta>(
      // `currentAuctionMeta_${roomId}`,
      `currentAuctionMeta:${roomId}`,
    );
  }
  updateAuctionMeta = async (auctionMeta: AuctionMeta) => {
    await this.cacheService.set(
      `currentAuctionMeta:${auctionMeta.auctionId}`,
      auctionMeta,
    );
  };
}
