import Redis from "ioredis";

export const auctionCache = {
    
    "id": "6702f8e30b310a081a28bedc",
    "auctionNo":  "Room1",
    "title": "AUCTION: MIDDLE_NETHERLANDS-SHEEP 07-10-2024 02:20",
    "description": "SHEEP",
    "startTime":  "2024-10-06T20:50:24.554Z",
    "endTime": "2024-10-06T21:20:24.554Z",
    "timer":  "10",
    "auctionCategory": "SHEEP",
    "region": "MIDDLE_NETHERLANDS",
    "status": "SCHEDULED",
    "createdAt": "2024-10-06T20:53:55.068Z",
    "updatedAt":  "2024-10-06T20:53:55.068Z"
    
  };




  //fetching all the listings present in the auction using REST API!

  export const AuctionListings = [
    {
    "id": "6702f8e30b310a081a28bedd",
    "auctionId": "6702f8e30b310a081a28bedc",
    "listingId": "6700350054b54dc3e9eb490d",
    "startingPrice": 200,
    "currentPrice": 200,
    "minimumPrice": 160,
    "decrementPrice":  8,
    "quantity":  1,
    "status": "AVAILABLE",
    "winningBidderId": null,
    "winningBidTime": null,
    "createdAt":"2024-10-06T20:53:55.616Z",
    "updatedAt": 
      "2024-10-06T20:53:55.616Z"
  },
  {
    "id": "6702f8e30b310a081a28bedd",
    "auctionId": "6702f8e30b310a081a28bedc",
    "listingId": "6700350054b54dc3e9eb490d",
    "startingPrice": 200,
    "currentPrice": 200,
    "minimumPrice": 160,
    "decrementPrice":  8,
    "quantity":  1,
    "status": "AVAILABLE",
    "winningBidderId": null,
    "winningBidTime": null,
    "createdAt":"2024-10-06T20:53:55.616Z",
    "updatedAt": 
      "2024-10-06T20:53:55.616Z"
  },
  {
    "id": "6702f8e30b310a081a28bedd",
    "auctionId": "6702f8e30b310a081a28bedc",
    "listingId": "6700350054b54dc3e9eb490d",
    "startingPrice": 200,
    "currentPrice": 200,
    "minimumPrice": 160,
    "decrementPrice":  8,
    "quantity":  1,
    "status": "AVAILABLE",
    "winningBidderId": null,
    "winningBidTime": null,
    "createdAt":"2024-10-06T20:53:55.616Z",
    "updatedAt": 
      "2024-10-06T20:53:55.616Z"
  }
];






export const sub = new Redis(
    {
        host:'valkey-b1d14c3-ananychitranshi0701-6aa5.e.aivencloud.com',
        port:19796,
        username:'default',
        password:'AVNS_JlTDT3ZLDPLzveYRo-D'
    }
);

export const pub = new Redis(
    {
        host:'valkey-b1d14c3-ananychitranshi0701-6aa5.e.aivencloud.com',
        port:19796,
        username:'default',
        password:'AVNS_JlTDT3ZLDPLzveYRo-D'
    }
);