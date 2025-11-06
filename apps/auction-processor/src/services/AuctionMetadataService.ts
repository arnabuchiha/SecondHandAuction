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
                const roundNumber =
                    await this.auctionService.getAuctionRoundNumber(auctionId);
                let auctionItemIds: string[] = [];
                if (roundNumber === 2) {
                    auctionItemIds =
                        await this.auctionService.getQueuedAuctionItemIds(
                            auctionId
                        );
                } else
                    auctionItemIds =
                        await this.auctionService.getAuctionItemIds(auctionId);
                if (auctionItemIds) {
                    let found = false;
                    for (
                        let index = 0;
                        index < auctionItemIds.length;
                        index++
                    ) {
                        const element = auctionItemIds[index];
                        const auctionItem =
                            await this.auctionService.getAuctionItem(element);
                        if (!auctionItem) continue;
                        if (
                            auctionItem?.product.status !==
                                ProductStatus.SOLD &&
                            auctionItem?.product.status !== ProductStatus.UNSOLD
                        ) {
                            const auctionData =
                                await this.auctionService.getAuctionInfoById(
                                    auctionId
                                );
                            if (!auctionData)
                                throw new Error("No auction data found");
                            auctionMeta = {
                                activeIndex: index - 1,
                                maxIndex: auctionItemIds.length - 1,
                                listingId: auctionItem.id,
                                auctionId: auctionId,
                                listingLastRefreshed: Date.now(),
                                timeElapsed: 0,
                                originalPrice: auctionItem.startingPrice,
                                currentPrice: auctionItem.startingPrice,
                                decrementPrice: auctionData.decrementPrice,
                                minimumPrice:
                                    (roundNumber === 2
                                        ? auctionItem.product.minPrice2
                                        : auctionItem.product.minPrice1) +
                                    auctionData.operationalCost / 100,
                                status: "QUEUED",
                                decrementIteration: 0,
                                decrementInterval:
                                    auctionData.decrementInterval,
                                sellerRating: 0,
                                lastItemSold: false,
                                qualification:
                                    auctionItem.product.qualification,
                                currentRoundNumber: (roundNumber ?? 1) as 1 | 2, // AuctionV2
                            };
                            found = true;
                            break;
                        }
                    }
                    if (!found) {
                        auctionMeta = {
                            ...currentAuctionMeta,
                            activeIndex: auctionItemIds.length - 1,
                            maxIndex: auctionItemIds.length - 1,
                            auctionId,
                            status: "COMPLETED",
                        };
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
