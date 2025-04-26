import { CacheService } from "./CacheService";
import {
    AuctionMeta,
    Listing,
    AuctionCache,
} from "../interfaces/interfaceTypes";
import { currentAuctionMeta } from "../cache";

export class AuctionMetadataService {
    constructor(private cacheService: CacheService) {}

    async getCurrentAuctionMeta(roomId: string): Promise<AuctionMeta | null> {
        return await this.cacheService.get<AuctionMeta>(
            // `currentAuctionMeta_${roomId}`,
            `currentAuctionMeta:${roomId}`
        );
    }

    public async insertAuctionMetaForDay(auctionId: string) {
        try {
            await this.cacheService.set(
                `currentAuctionMeta:${auctionId}`,
                currentAuctionMeta
            );

            return true;
        } catch (err) {
            console.error(err);
            return false;
        }
    }

    updateAuctionMeta = async (auctionMeta: AuctionMeta) => {
        console.log("Updating auction meta for",auctionMeta)
        await this.cacheService.set(
            `currentAuctionMeta:${auctionMeta.auctionId}`,
            auctionMeta
        );
    };
    deleteAuctionMeta = async (auctionId: string) => {
        await this.cacheService.delete(`currentAuctionMeta:${auctionId}`);
    };
}
