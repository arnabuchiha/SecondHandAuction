import Redis from "ioredis";
require('dotenv').config();
export const auctionCache = [{
    
    "id": "6702f8e30b310a081a28bedc",
    "auctionNo":  "Room1",
    "title": "AUCTION: MIDDLE_NETHERLANDS-SHEEP 07-10-2024 02:20",
    "description": "SHEEP",
    "startTime":  "2024-10-06T20:50:24.554Z",
    "endTime": "2024-10-06T21:20:24.554Z",
    "timer":  "10",
    "auctionCategory": "SHEEPZ",
    "region": "MIDDLE_NETHERLANDS",
    "status": "SCHEDULED",
    "createdAt": "2024-10-06T20:53:55.068Z",
    "updatedAt":  "2024-10-06T20:53:55.068Z"
    
  },
  {
    
    "id": "6702f8e30b310a081a28bedc",
    "auctionNo":  "Room2",
    "title": "AUCTION: MIDDLE_NETHERLANDS-SHEEP 07-10-2024 02:20",
    "description": "SHEEP",
    "startTime":  "2024-10-06T20:50:24.554Z",
    "endTime": "2024-10-06T21:20:24.554Z",
    "timer":  "10",
    "auctionCategory": "SHEEPZ",
    "region": "MIDDLE_NETHERLANDS",
    "status": "SCHEDULED",
    "createdAt": "2024-10-06T20:53:55.068Z",
    "updatedAt":  "2024-10-06T20:53:55.068Z"
    
  },
  {
    
    "id": "6702f8e30b310a081a28bedc",
    "auctionNo":  "Room3",
    "title": "AUCTION: MIDDLE_NETHERLANDS-SHEEP 07-10-2024 02:20",
    "description": "SHEEP",
    "startTime":  "2024-10-06T20:50:24.554Z",
    "endTime": "2024-10-06T21:20:24.554Z",
    "timer":  "10",
    "auctionCategory": "SHEEPZ",
    "region": "MIDDLE_NETHERLANDS",
    "status": "SCHEDULED",
    "createdAt": "2024-10-06T20:53:55.068Z",
    "updatedAt":  "2024-10-06T20:53:55.068Z"
    
  },
  {
    
    "id": "6702f8e30b310a081a28bedc",
    "auctionNo":  "Room4",
    "title": "AUCTION: MIDDLE_NETHERLANDS-SHEEP 07-10-2024 02:20",
    "description": "SHEEP",
    "startTime":  "2024-10-06T20:50:24.554Z",
    "endTime": "2024-10-06T21:20:24.554Z",
    "timer":  "10",
    "auctionCategory": "SHEEPZ",
    "region": "MIDDLE_NETHERLANDS",
    "status": "SCHEDULED",
    "createdAt": "2024-10-06T20:53:55.068Z",
    "updatedAt":  "2024-10-06T20:53:55.068Z"
    
  },
  {
    
    "id": "6702f8e30b310a081a28bedc",
    "auctionNo":  "Room5",
    "title": "AUCTION: MIDDLE_NETHERLANDS-SHEEP 07-10-2024 02:20",
    "description": "SHEEP",
    "startTime":  "2024-10-06T20:50:24.554Z",
    "endTime": "2024-10-06T21:20:24.554Z",
    "timer":  "10",
    "auctionCategory": "SHEEPZ",
    "region": "MIDDLE_NETHERLANDS",
    "status": "SCHEDULED",
    "createdAt": "2024-10-06T20:53:55.068Z",
    "updatedAt":  "2024-10-06T20:53:55.068Z"
    
  }];





  const redisURI = `redis://${process.env.REDIS_USERNAME}:${process.env.REDIS_PASSWORD}@${process.env.REDIS_HOST}:${process.env.REDIS_PORT}`;

  //fetching all the listings present in the auction using REST API!
  
  export const auctionListings = [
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
    "startingPrice": 100,
    "currentPrice": 100,
    "minimumPrice": 80,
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

export const currentAuctionMeta = {
  activeIndex:-1,
  maxIndex:2,
  listingId:"101",
  timeStamp:1089483048,
  price:500,
  decrementPrice:8,
  minimumPrice:420,
  status:'AVAILABLE'
};


export const sub = new Redis(redisURI);
export const pub = new Redis(redisURI);