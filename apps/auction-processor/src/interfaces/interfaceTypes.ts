// export interface Listing{
//     id:string;
//     auctionId:string;
//     listingId:string;
//     startingPrice:number;
//     currentPrice:number;
//     minimumPrice:number;
//     decrementPrice:number;
//     quantity:number;
//     status:string;
//     winningBidderId:string|null;
//     winningBidTime:string|null;
//     createdAt:string;
//     updatedAt:string
// };

// export interface AuctionCache {
//     id: string;
//     auctionNo: string;
//     title: string;
//     description: string;
//     startTime: string; // ISO 8601 format date string
//     endTime: string;   // ISO 8601 format date string
//     timer: string;     // Timer as a string (e.g., "10")
//     auctionCategory: string;
//     region: string;
//     status: string;
//     createdAt: string; // ISO 8601 format date string
//     updatedAt: string; // ISO 8601 format date string
// }

export interface AuctionCache {
    id: string;                       // Unique identifier (mapped from _id)
    title: string;                    // Title of the auction
    description: string;              // Description of the auction
    startTime: string;                // Start time (ISO 8601 string, could be Date if you prefer)
    endTime: string;                  // End time (ISO 8601 string)
    auctionCategory: string;          // Category of the auction (Male, Female, etc.)
    operationalCost: number;          // Operational cost (in cents)
    decrementInterval: number;        // Decrement interval (in seconds)
    decrementPrice: number;           // Price decrement (in cents)
    initialPrice: number;             // Initial price (in cents)
    additionalPrice: number;          // Additional price (in cents)
    intervalBetweenProducts: number;  // Interval between products (in seconds)
    intervalBetweenSections: number;  // Interval between sections (in seconds)
    status: string;            // Auction status (Scheduled, Ongoing, etc.)
    createdAt: string;                // Date when the auction was created (ISO 8601 string)
    updatedAt: string;                // Date when the auction was last updated (ISO 8601 string)
  }

export  interface CurrentAuctionMeta {
    activeIndex: number;
    maxIndex: number;
    listingId: string;
    auctionId:string;
    listingLastRefreshed: number;
    timeElapsed:number;
    originalPrice: number;
    currentPrice:number;
    decrementPrice: number;
    minimumPrice: number;
    decrementInterval:number;
    status: string; // Assuming status can be one of these values
    roundNumber: number;
    productSection: string;
  }
  
 export interface Listing {
    id: string;
    productId: string;
    auctionId: string;
    startingPrice: number;
    roundNumber:number;
    finalPrice: number;
    winningBidderUserId: string | null;
    winningBidTime: string | null;
    status: string; 
    createdAt: string;
    updatedAt: string;
    section: string;
    minimumPrice:number; //@DOUBT 
  }

  export interface BidderMeta{
        userId:string;
        socketId:string;
        listingId:string;
        price:number;
        auctionId:string;
    }