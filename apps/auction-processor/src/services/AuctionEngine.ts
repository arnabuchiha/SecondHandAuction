import Redis from 'ioredis';
import { auctionCache, auctionListings, currentAuctionMeta, pub, sub } from '../cache';
import { AuctionCache, Listing } from '../interfaces/interfaceTypes';
import { RedisCacheService } from './RedisCacheService';
import {logger} from "./Logger";
import { AuctionStatus } from '@prisma/client';

const intervalCache: Record<string, NodeJS.Timeout> = {};
const INTERVAL_NAME_ROOM1 = 'room1';
const delayBetweenItems = 10000;
const updateIntervals = 20000;

export interface WinnerMetaObj{
  winnerId:string,
  socketId:string,
  timestamp:string,
  listingId:number,
  currentPrice:number
}
class AuctionEngine {
  private redisCacheService: RedisCacheService;
  // private auctionId: string;
  // private auctionNo: string;
  // private auctionStartTime: string;
  // private auctionEndTime: string;
  // private auctionTimer: string;
  private auctionInfo:Record<string, typeof auctionCache[0]>;

  constructor() {
    logger.info('Initializing Auction Server...');
    this.redisCacheService = new RedisCacheService();
    // this.auctionId = '';
    // this.auctionNo = '';
    // this.auctionStartTime = '';
    // this.auctionEndTime = '';
    // this.auctionTimer = '';

    this.auctionInfo = {};

    this.globalAuctionConfig();

    sub.subscribe('ROOM_1|PLACE_BID');
    sub.subscribe('REQUEST_INFO');

    sub.on('message', async (channel, message) => {
      logger.debug(`Received message on channel: ${channel}, message: ${message}`);
      console.log('MESSAGE RECIEVED FROM SUB',channel);
      try {
        if (channel === 'ROOM_1|PLACE_BID') {
          console.log('request from place bid channel---');
          await this.updateWinnerDetails(message);
          await this.clearIntervalsAndNextProductForAuction(message);
        }
      } catch (error) {
        logger.error(`Error handling message on channel ${channel}: ${error}`);
      }
    });
  }

  private async updateWinnerDetails(winnerMeta: string) {
    try {
      const winnerObj = JSON.parse(winnerMeta);

      const auctionListings = await this.getAuctionListings();
      const currentAuctionMeta = await this.getCurrentAuctionMeta();

      const updatedData = {
        winningBidderId:winnerObj.winnerId,
        winningBidderTime: Date.now().toString(),
        status: 'SOLD',
        currentPrice:winnerObj.currentPrice
      };

      if (auctionListings && currentAuctionMeta) {
        const index = auctionListings.findIndex((item) => item.listingId === winnerObj.listingId);

        // if (index !== currentAuctionMeta.activeIndex || auctionListings[index].status !== 'AVAILABLE') {
        //   logger.warn(`Invalid bid request for listingId: ${listingId}`);
        //   return;
        // }
        // winnerId:"clientId-xoxo",
        // socketId:socketInstance.id,
        // timestamp:Date.now(),
        // listingId:101,
        // currentPrice:price

       

        auctionListings[index] = { ...auctionListings[index], ...updatedData };
        await this.redisCacheService.set('auctionListings', auctionListings);

        logger.info(`Updated winner details for listingId: ${winnerObj.listingId}`);
      }
    } catch (error) {
      // logger.error(`Error updating winner details for listingId ${listingId}: ${error}`);
    }
  }

  private getUnixTimestamp(isoDateString: string): number {
    return Math.floor(new Date(isoDateString).getTime() / 1000);
  }

  public async globalAuctionConfig() {
    try {
      const auctionData = await this.redisCacheService.get<AuctionCache[]>('auctionData');
      // console.log('xoxo',auctionData);
      if (auctionData) {
       
        this.auctionInfo = auctionData.reduce<Record<string, typeof auctionCache[0]>>(
          (acc, item) => {
            acc[item.auctionNo] = item;
            return acc;
          },
          {}
        );

        // console.log('this auction info',this.auctionInfo);


        logger.info('Global auction configuration loaded successfully.');
      } else {
        logger.warn('No auction configuration found in Redis.');
      }
    } catch (error) {
      logger.error(`Error loading global auction configuration: ${error}`);
    }
  }

  public async startMainAuction() {
    try {
      const roomId ="Room1";
      console.log('start time',this.auctionInfo);
      const auctionStartTimeUnix = this.getUnixTimestamp(this.auctionInfo[roomId].startTime);
      const auctionEndTimeUnix = this.getUnixTimestamp(this.auctionInfo[roomId].startTime);
      console.log('start time',auctionStartTimeUnix,auctionEndTimeUnix);
      const currentTimeUnix = Math.floor(Date.now() / 1000);

      await pub.publish('ROOM_1|MAIN_AUCTION_STARTED',
         JSON.stringify({ msg: 'Auction Started For the day!!',pauseTimer:10000,AuctionStatus:'LIVE' }));


      setTimeout(async () => {
        await this.prepareNextItemForAuctionWithDelay(delayBetweenItems);
      }, auctionStartTimeUnix - currentTimeUnix);

    //   setTimeout(async () => {
    //     await this.triggerAuctionEnd();
    //   }, auctionEndTimeUnix - currentTimeUnix);
    } catch (error) {
      logger.error(`Error starting main auction: ${error}`);
    }
  }

  public async triggerAuctionEnd() {
    try {
      await pub.publish('ROOM_1|MAIN_AUCTION_ENDED', JSON.stringify(
        { msg: 'Auction Ended For the day!!',
          pauseTimer:10000,
          auctionStatus:"PAUSE" }
        ));
      logger.info('Auction end triggered successfully.');
    } catch (error) {
      logger.error(`Error triggering auction end: ${error}`);
    }
  }

  private async fetchFromCache<T>(key: string): Promise<T | null> {
    try {
      return await this.redisCacheService.get<T>(key);
    } catch (error) {
      logger.error(`Error fetching key "${key}" from cache: ${error}`);
      return null;
    }
  }

  public async getCurrentAuctionMeta() {
    return await this.fetchFromCache<typeof currentAuctionMeta>('currentAuctionMeta');
  }

  public async getAuctionListings() {
    return await this.fetchFromCache<Listing[]>('auctionListings');
  }

  public async markCurrentListingUnsold(listingIndex: number) {
    try {
      const auctionListings = await this.getAuctionListings();
      if (auctionListings) {
        auctionListings[listingIndex].status = 'UNSOLD';
        await this.redisCacheService.set('auctionListings', auctionListings);

        await pub.publish('ROOM_1|UNSOLD', JSON.stringify({
            auctionStatus: 'UNSOLD',
            msg: 'Item was unsold',
            pauseTimer: 10000
          }));

        logger.info(`Marked listing at index ${listingIndex} as UNSOLD.`);
      }
    } catch (error) {
      logger.error(`Error marking listing as UNSOLD: ${error}`);
    }
  }


private async prepareNextItemForAuction() {
  try {
    await pub.publish(
      'ROOM_1|PREPARING_NEXT_ITEM',
      JSON.stringify({ msg: 'Preparing next item for auction!!',pauseTimer:20000,auctionStatus:'PAUSE' })
    );

    const auctionMeta = await this.getCurrentAuctionMeta();
    if (!auctionMeta) return;

    auctionMeta.activeIndex++;
    if (auctionMeta.activeIndex > auctionMeta.maxIndex) {
      await this.triggerAuctionEnd();
      return;
    }

    const auctionListings = await this.getAuctionListings();
    if (!auctionListings) return;

    const activeAuctionListing = auctionListings[auctionMeta.activeIndex];
    Object.assign(auctionMeta, {
      listingId: activeAuctionListing.listingId,
      price: activeAuctionListing.currentPrice,
      decrementPrice: activeAuctionListing.decrementPrice,
      minimumPrice: activeAuctionListing.minimumPrice,
    });

    await this.redisCacheService.set('currentAuctionMeta', auctionMeta);

    // Clear any existing interval to avoid overlaps
    if (intervalCache[INTERVAL_NAME_ROOM1]) {
      clearInterval(intervalCache[INTERVAL_NAME_ROOM1]);
    }
   
      const roomUpdate = setInterval(async () => {
        try {
          const auctionMetaLiveData = await this.getCurrentAuctionMeta();
          if (!auctionMetaLiveData) {
            clearInterval(roomUpdate);
            return;
          }
  
          // Decrement the price
          const updatedPrice =
            auctionMetaLiveData.price - auctionMetaLiveData.decrementPrice;
  
          // If the price falls below the minimum price, mark as UNSOLD
          if (updatedPrice < auctionMetaLiveData.minimumPrice) {
            clearInterval(roomUpdate);
            await this.markCurrentListingUnsold(auctionMetaLiveData.activeIndex);
            await this.prepareNextItemForAuctionWithDelay(delayBetweenItems);
            return;
          }
  
          // Update and publish the new price
          auctionMetaLiveData.price = updatedPrice;
          await this.redisCacheService.set('currentAuctionMeta', auctionMetaLiveData);
  
          await pub.publish(
            'ROOM_1|UPDATE',
            JSON.stringify({
              ...auctionMetaLiveData,
              timeStamp: Date.now(),
              price: updatedPrice,
            })
          );
        } catch (error) {
          logger.error(`Error in room update interval: ${error}`);
          clearInterval(roomUpdate);
        }
        
      //   Number(this.auctionTimer)
      }, updateIntervals);

      intervalCache[INTERVAL_NAME_ROOM1] = roomUpdate;
   
   

    // Store the interval reference
    

  } catch (error) {
    logger.error(`Error preparing next item for auction: ${error}`);
  }
}

private async prepareNextItemForAuctionWithDelay(delay:number){
  setTimeout(async()=>{
    await this.prepareNextItemForAuction();
  },delay);
}




  private async clearIntervalsAndNextProductForAuction(winnerMeta:string) {

    try {
      clearInterval(intervalCache[INTERVAL_NAME_ROOM1]);

      // let currentAuctionMeta = await this.getCurrentAuctionMeta();
      //check status 

      let winnerMetaObj:WinnerMetaObj = JSON.parse(winnerMeta);

      console.log('WINNER META TEST',winnerMetaObj);
     
      await pub.publish('ROOM_1|PRODUCT_SOLD', JSON.stringify({
        ...winnerMetaObj,
        pauseTimer:10000,
        msg: 'PLEASE WAIT FOR THE NEXT AUCTION TO START',
        auctionStatus:'SOLD'

      }));
      
      

      await this.prepareNextItemForAuctionWithDelay(delayBetweenItems);
      logger.info('Cleared intervals and prepared next product for auction.');
    } catch (error) {
      logger.error(`Error clearing intervals: ${error}`);
    }
  }
}

export default AuctionEngine;
