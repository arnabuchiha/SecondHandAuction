import Redis from 'ioredis';
import { auctionCache, auctionListings, currentAuctionMeta, pub, sub } from '../cache';
import { AuctionCache, Listing } from '../interfaces/interfaceTypes';
import { RedisCacheService } from './RedisCacheService';
import Logger from './Logger'; // Centralized Logger

const intervalCache: Record<string, NodeJS.Timeout> = {};
const INTERVAL_NAME_ROOM1 = 'room1';

class AuctionService {
  private redisCacheService: RedisCacheService;
  // private auctionId: string;
  // private auctionNo: string;
  // private auctionStartTime: string;
  // private auctionEndTime: string;
  // private auctionTimer: string;
  private auctionInfo:Record<string, typeof auctionCache[0]>;

  constructor() {
    Logger.info('Initializing Auction Server...');
    this.redisCacheService = new RedisCacheService();
    // this.auctionId = '';
    // this.auctionNo = '';
    // this.auctionStartTime = '';
    // this.auctionEndTime = '';
    // this.auctionTimer = '';

    this.auctionInfo = {};

    this.globalAuctionConfig();

    sub.subscribe('PLACE_BID');
    sub.subscribe('REQUEST_INFO');

    sub.on('message', async (channel, message) => {
      Logger.debug(`Received message on channel: ${channel}, message: ${message}`);
      try {
        if (channel === 'PLACE_BID') {
          await this.updateWinnerDetails(message, message);
          await this.clearIntervalsAndNextProductForAuction('WinnerIdFormatHere');
        }
      } catch (error) {
        Logger.error(`Error handling message on channel ${channel}: ${error}`);
      }
    });
  }

  private async updateWinnerDetails(listingId: string, winnerBidderId: string) {
    try {
      const auctionListings = await this.getAuctionListings();
      const currentAuctionMeta = await this.getCurrentAuctionMeta();

      if (auctionListings && currentAuctionMeta) {
        const index = auctionListings.findIndex((item) => item.listingId === listingId);

        if (index !== currentAuctionMeta.activeIndex || auctionListings[index].status !== 'AVAILABLE') {
          Logger.warn(`Invalid bid request for listingId: ${listingId}`);
          return;
        }

        const updatedData = {
          winnerBidderId,
          winningBidTime: Date.now().toString(),
          status: 'SOLD',
        };

        auctionListings[index] = { ...auctionListings[index], ...updatedData };
        await this.redisCacheService.set('auctionListings', auctionListings);

        Logger.info(`Updated winner details for listingId: ${listingId}`);
      }
    } catch (error) {
      Logger.error(`Error updating winner details for listingId ${listingId}: ${error}`);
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


        Logger.info('Global auction configuration loaded successfully.');
      } else {
        Logger.warn('No auction configuration found in Redis.');
      }
    } catch (error) {
      Logger.error(`Error loading global auction configuration: ${error}`);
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

      await pub.publish('Room_1|MAIN_AUCTION_STARTED',
         JSON.stringify({ msg: 'Auction Started For the day!!' }));


      setTimeout(async () => {
        await this.prepareNextItemForAuction();
      }, auctionStartTimeUnix - currentTimeUnix);

    //   setTimeout(async () => {
    //     await this.triggerAuctionEnd();
    //   }, auctionEndTimeUnix - currentTimeUnix);
    } catch (error) {
      Logger.error(`Error starting main auction: ${error}`);
    }
  }

  public async triggerAuctionEnd() {
    try {
      await pub.publish('Room_1|AUCTION_ENDED', JSON.stringify({ msg: 'Auction Ended For the day!!' }));
      Logger.info('Auction end triggered successfully.');
    } catch (error) {
      Logger.error(`Error triggering auction end: ${error}`);
    }
  }

  private async fetchFromCache<T>(key: string): Promise<T | null> {
    try {
      return await this.redisCacheService.get<T>(key);
    } catch (error) {
      Logger.error(`Error fetching key "${key}" from cache: ${error}`);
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

        await pub.publish('Room_1|UNSOLD', JSON.stringify({
            status: 'UNSOLD',
            msg: 'Item was unsold',
          }));

        Logger.info(`Marked listing at index ${listingIndex} as UNSOLD.`);
      }
    } catch (error) {
      Logger.error(`Error marking listing as UNSOLD: ${error}`);
    }
  }


private async prepareNextItemForAuction() {
  try {
    await pub.publish(
      'Room_1|PREPARING_NEXT_ITEM',
      JSON.stringify({ msg: 'Preparing next item for auction!!' })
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
          await this.prepareNextItemForAuction();
          return;
        }

        // Update and publish the new price
        auctionMetaLiveData.price = updatedPrice;
        await this.redisCacheService.set('currentAuctionMeta', auctionMetaLiveData);

        await pub.publish(
          'Room_1|UPDATE',
          JSON.stringify({
            ...auctionMetaLiveData,
            timeStamp: Date.now(),
            price: updatedPrice,
          })
        );
      } catch (error) {
        Logger.error(`Error in room update interval: ${error}`);
        clearInterval(roomUpdate);
      }
    //   Number(this.auctionTimer)
    }, 5000);

    // Store the interval reference
    intervalCache[INTERVAL_NAME_ROOM1] = roomUpdate;

  } catch (error) {
    Logger.error(`Error preparing next item for auction: ${error}`);
  }
}




  private async clearIntervalsAndNextProductForAuction(winnerBidderId:string) {
    try {
      clearInterval(intervalCache[INTERVAL_NAME_ROOM1]);

      // let currentAuctionMeta = await this.getCurrentAuctionMeta();
      //check status 

     
      await pub.publish('Room_1|PRODUCT_SOLD', JSON.stringify({
        status: 'SOLD',
        winnerBidderId,
        msg: 'PLEASE WAIT FOR THE NEXT AUCTION TO START',
      }));
      
      

      await this.prepareNextItemForAuction();
      Logger.info('Cleared intervals and prepared next product for auction.');
    } catch (error) {
      Logger.error(`Error clearing intervals: ${error}`);
    }
  }
}

export default AuctionService;
