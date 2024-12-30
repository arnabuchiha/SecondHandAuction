import Redis from "ioredis";
require('dotenv').config();
export const auctionCache = [
    {
      "id": "674852b954a42cb28b7bf730",
      "title": "Auction: Male Sheep",
      "description": "Auction for all male sheep",
      "startTime": "2024-10-01T10:00:00.000Z",
      "endTime": "2024-10-01T12:00:00.000Z",
      "auctionCategory": "SHEEP_MALE",
      "operationalCost": 500,
      "decrementInterval": 120,
      "decrementPrice": 5,
      "initialPrice": 50,
      "additionalPrice": 0,
      "intervalBetweenProducts": 10,
      "intervalBetweenSections": 10,
      "status": "ONGOING",
      "createdAt": "2024-11-28T11:23:37.888Z",
      "updatedAt": "2024-11-28T11:23:37.888Z"
    },
    {
      "id": "674852b954a42cb28b7bf731",
      "title": "Auction: Female Sheep",
      "description": "Auction for all female sheep",
      "startTime": "2024-10-02T10:00:00.000Z",
      "endTime": "2024-10-02T12:00:00.000Z",
      "auctionCategory": "SHEEP_FEMALE",
      "operationalCost": 400,
      "decrementInterval": 10,
      "decrementPrice": 5,
      "initialPrice": 40,
      "additionalPrice": 0,
      "intervalBetweenProducts": 5,
      "intervalBetweenSections": 10,
      "status": "SCHEDULED",
      "createdAt": "2024-11-28T11:23:37.888Z",
      "updatedAt": "2024-11-28T11:23:37.888Z"
    },
    {
      "id": "674852b954a42cb28b7bf732",
      "title": "Auction: Rams",
      "description": "Auction for all rams",
      "startTime": "2024-10-03T10:00:00.000Z",
      "endTime": "2024-10-03T12:00:00.000Z",
      "auctionCategory": "LAMB_MALE",
      "operationalCost": 700,
      "decrementInterval": 10,
      "decrementPrice": 10,
      "initialPrice": 70,
      "additionalPrice": 10,
      "intervalBetweenProducts": 5,
      "intervalBetweenSections": 10,
      "status": "SCHEDULED",
      "createdAt": "2024-11-28T11:23:37.888Z",
      "updatedAt": "2024-11-28T11:23:37.888Z"
    },
    {
      "id": "674852b954a42cb28b7bf733",
      "title": "Auction: Ooi",
      "description": "Auction for all ooi",
      "startTime": "2024-10-04T10:00:00.000Z",
      "endTime": "2024-10-04T12:00:00.000Z",
      "auctionCategory": "LAMB_FEMALE",
      "operationalCost": 300,
      "decrementInterval": 10,
      "decrementPrice": 5,
      "initialPrice": 30,
      "additionalPrice": 0,
      "intervalBetweenProducts": 5,
      "intervalBetweenSections": 10,
      "status": "SCHEDULED",
      "createdAt": "2024-11-28T11:23:37.888Z",
      "updatedAt": "2024-11-28T11:23:37.888Z"
    }
  ];

  const redisURI = `redis://${process.env.REDIS_USERNAME}:${process.env.REDIS_PASSWORD}@${process.env.REDIS_HOST}:${process.env.REDIS_PORT}`;
  

  export const auctionListings = [
    {
    "id": "674852ba54a42cb28b7bf734",
    "productId": "674852a78a7d620d7cbf2d14",
    "auctionId": "674852b954a42cb28b7bf732",
    "startingPrice": 156,
    "minimumPrice":140,
    "finalPrice":-1,
    "winningBidderUserId":null,
    "winningBidTime":null,
    "roundNumber": 0,
    "status": "PENDING",
    "createdAt": "2024-11-28T11:23:38.011Z",
    "updatedAt": "2024-11-28T11:23:38.011Z",
    "section":"Category1"
  },
  {
    "id": "674852ba54a42cb28b7bf734",
    "productId": "674852a78a7d620d7cbf2d14",
    "auctionId": "674852b954a42cb28b7bf732",
    "startingPrice": 200,
    "minimumPrice":180,
    "finalPrice":-1,
    "winningBidderUserId":null,
    "winningBidTime":null,
    "roundNumber": 0,
    "status": "PENDING",
    "createdAt": "2024-11-28T11:23:38.011Z",
    "updatedAt": "2024-11-28T11:23:38.011Z",
    "section":"Category1"
  },
  {
    "id": "674852ba54a42cb28b7bf734",
    "productId": "674852a78a7d620d7cbf2d14",
    "auctionId": "674852b954a42cb28b7bf732",
    "startingPrice": 1000,
    "minimumPrice":900,
    "finalPrice":-1,
    "winningBidderUserId":null,
    "winningBidTime":null,
    "roundNumber": 0,
    "status": "PENDING",
    "createdAt": "2024-11-28T11:23:38.011Z",
    "updatedAt": "2024-11-28T11:23:38.011Z",
    "section":"Category1"
  }
];

export const currentAuctionMeta = {
    activeIndex:-1,
    maxIndex:2,
    listingId:"101",
    auctionId:"674852b954a42cb28b7bf730",
    listingLastRefreshed:1089483048,
    timeElapsed:0,
    originalPrice:500,
    currentPrice:-1,
    decrementPrice:8,
    decrementInterval:-1,
    minimumPrice:420,
    status:'AVAILABLE',
    roundNumber:0,
    productSection:""
  };

  
  
  
  export const sub = new Redis(redisURI);
  export const pub = new Redis(redisURI);