import { CacheService } from "./CacheService";
import {
  AuctionMeta,
  Listing,
  AuctionCache,
} from "../interfaces/interfaceTypes";
import { currentAuctionMeta } from "../cache";
import AuctionService from "./AuctionService";
import { ProductStatus } from "@prisma/client";

export class AuctionMetadataService {
  private auctionService: AuctionService;
  constructor(private cacheService: CacheService) {
    this.auctionService = new AuctionService(this.cacheService);
  }

  async getCurrentAuctionMeta(roomId: string): Promise<AuctionMeta | null> {
    return await this.cacheService.get<AuctionMeta>(
      // `currentAuctionMeta_${roomId}`,
      `currentAuctionMeta:${roomId}`
    );
  }

  public async insertAuctionMetaForDay(
    auctionId: string,
    isRecovery: boolean = false
  ) {
    try {
      let auctionMeta = currentAuctionMeta;
      if (isRecovery) {
        const auctionItemIds =
          await this.auctionService.getAuctionItemIds(auctionId);
        if (auctionItemIds) {
          for (let index = 0; index < auctionItemIds.length; index++) {
            const element = auctionItemIds[index];
            const auctionItem =
              await this.auctionService.getAuctionItem(element);
            if (!auctionItem) continue;
            if (
              auctionItem?.product.status !== ProductStatus.SOLD &&
              auctionItem?.product.status !== ProductStatus.UNSOLD
            ) {
              auctionMeta = {
                ...currentAuctionMeta,
                maxIndex: index + 1,
                activeIndex: index - 1,
              };
              break;
            }
          }
        }
        console.log("Recovery Auction Meta:", auctionMeta);
      }

      await this.cacheService.set(
        `currentAuctionMeta:${auctionId}`,
        auctionMeta
      );

      return true;
    } catch (err) {
      console.error(err);
      return false;
    }
  }

  updateAuctionMeta = async (auctionMeta: AuctionMeta) => {
    console.log("Updating auction meta for", auctionMeta);
    await this.cacheService.set(
      `currentAuctionMeta:${auctionMeta.auctionId}`,
      auctionMeta
    );
  };
  deleteAuctionMeta = async (auctionId: string) => {
    await this.cacheService.delete(`currentAuctionMeta:${auctionId}`);
  };
}
