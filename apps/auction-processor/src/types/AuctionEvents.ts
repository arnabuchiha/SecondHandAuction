import { AuctionMeta } from "../interfaces/interfaceTypes";

export interface BaseEvent {
    event: string; // e.g., 'MAIN_AUCTION_STARTED', 'PRICE_UPDATE'
    roomId: string;
    timestamp: number; // Standardize time format
    data: Record<string, any>; // Payload data
}
export interface AuctionStartEvent extends BaseEvent {
    event: "MAIN_AUCTION_STARTED";
    data: {
        msg: string;
        pauseTimer: number;
        auctionStatus: "LIVE";
    };
}

export interface AuctionEndEvent extends BaseEvent {
    event: "MAIN_AUCTION_ENDED";
    data: {
        msg: string;
        pauseTimer: number;
        auctionStatus: "COMPLETED";
    };
}

export interface AuctionCancelEvent extends BaseEvent {
    event: "MAIN_AUCTION_CANCELLED";
    data: {
        msg: string;
        pauseTimer: number;
        auctionStatus: "CANCELLED";
    };
}

export interface PriceUpdateEvent extends BaseEvent {
    event: "PRICE_UPDATE";
    data: AuctionMeta;
}

export interface ProductSoldEvent extends BaseEvent {
    event: "PRODUCT_SOLD";
    data: {
        winnerId: string;
        socketId: string;
        currentPrice: number;
        listingId: string;
        pauseTimer: number;
        msg: string;
        auctionStatus: "SOLD";
    };
}

export interface ProductUnSoldEvent extends BaseEvent {
    event: "PRODUCT_UNSOLD";
    data: {
        auctionStatus: "UNSOLD";
        msg: string;
        pauseTimer: number;
    };
}
export interface PreparingNextItem extends BaseEvent {
    event: "PREPARING_NEXT_ITEM";
    data: {
        auctionStatus: "PAUSE";
        msg: string;
        pauseTimer: number;
    };
}

export interface PreparingNextRound extends BaseEvent {
    event: "PREPARING_NEXT_ROUND";
    data: {
        auctionStatus: "ROUNDCHANGE";
        msg: string;
        pauseTimer: number;
    };
}
