export interface Listing {
    id: string;
    auctionId: string;
    listingId: string;
    startingPrice: number;
    currentPrice: number;
    minimumPrice: number;
    decrementPrice: number;
    quantity: number;
    status: string;
    winningBidderId: string | null;
    winningBidTime: string | null;
    createdAt: string;
    updatedAt: string;
}

export interface AuctionCache {
    id: string;
    auctionNo: string;
    title: string;
    description: string;
    startTime: string; // ISO 8601 format date string
    endTime: string; // ISO 8601 format date string
    timer: string; // Timer as a string (e.g., "10")
    auctionCategory: string;
    region: string;
    status: string;
    createdAt: string; // ISO 8601 format date string
    updatedAt: string; // ISO 8601 format date string
}
export interface CurrentAuctionMeta {
    activeIndex: number;
    maxIndex: number;
    listingId: string;
    auctionId: string;
    listingLastRefreshed: number;
    timeElapsed: number;
    originalPrice: number;
    currentPrice: number;
    decrementPrice: number;
    minimumPrice: number;
    decrementInterval: number;
    status: string; // Assuming status can be one of these values
    decrementIteration: number;
    sellerRating: number;
    lastItemSold: boolean;
    qualification: string;
    currentRoundNumber: 1 | 2; // AuctionV2
}
