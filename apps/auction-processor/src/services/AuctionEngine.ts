import { pub, sub } from "../cache";
import { AuctionCache, BidderMeta, CurrentAuctionMeta, Listing } from "../interfaces/interfaceTypes";
import { logger } from "./Logger";
import { RedisCacheService } from "./RedisCacheService";

const intervalCache: Record<string, NodeJS.Timeout> = {};

export class AuctionEngine {
  private redisCacheService: RedisCacheService;
  

  constructor() {
    logger.info("Initializing Auction Server...");
    this.redisCacheService = new RedisCacheService();
    this.initRedisSubscriptions();
    this.attachRedisListeners();
  }

  // Fetches the data from Redis Cache and returns it
  private async fetchFromCache<T>(key: string): Promise<T | null> {
    try {
      return await this.redisCacheService.get<T>(key);
    } catch (error) {
      logger.error(`Error fetching key "${key}" from cache: ${error}`);
      return null;
    }
  }

  // Initialize Redis subscriptions for relevant channels
  private initRedisSubscriptions() {
    sub.subscribe("ROOM_1|PLACE_BID", (err, count) => {
      if (err) {
        logger.error("Failed to subscribe to pattern:", err);
        return;
      }
      logger.info(`Subscribed to ${count} channel(s) matching pattern 'ROOM_[1-4]|PLACE_BID'`);
    });

    sub.subscribe("ROOM_[1-4]|REQUEST_INFO", (err, count) => {
      if (err) {
        logger.error("Failed to subscribe to REQUEST_INFO:", err);
      } else {
        logger.info("Subscribed to 'REQUEST_INFO'");
      }
    });
  }

  // Attach Redis listeners to handle incoming messages
/*
  {
    userId:"",
    socketId:"",
    listingId:"",
    price:"",
    auctionId:""
  }

*/
  
  private attachRedisListeners() {
    sub.on("message", async (channel, message) => {
        logger.info(`Received message on channel: ${channel}, message: ${message}`);
      logger.debug(`Received message on channel: ${channel}, message: ${message}`);
      if (channel.includes("PLACE_BID")) {
        const [roomId,_] = channel.split('|');
        console.log('within place bid');
        await this.handlePlaceBidForRoomId(roomId,JSON.parse(message));
      }
      // Handle PLACE_BID for all rooms here (you can add more logic based on your requirements)
    });
  }

  private async handlePlaceBidForRoomId(roomId:string,bidderMeta:BidderMeta){
    console.log('within handle place bid',bidderMeta);
    let{userId,socketId,listingId,price,auctionId} = bidderMeta;
    console.log('within handle place bid0011');
    let auctionListings = await this.getAuctionListings(auctionId);
    if(!auctionListings) return;
    console.log('within handle place bid00110');
    let auctionListingForBid = auctionListings.find(item => item.id === listingId);
    console.log('within handle place bid011',auctionId);
    let auctionData = await this.getAuctionInfoById(auctionId);
    if(!auctionData) return ;

    console.log('within handle place bid11');

    let itemIndex = auctionListings.findIndex(item => item.id === listingId);
    if(itemIndex==-1) return;
    if(!auctionListingForBid) return ;

    console.log('within handle place bid22');

    let auctionMeta = await this.getCurrentAuctionMeta(roomId);
    if(!auctionMeta) return ;

    if(auctionMeta.listingId!=listingId || auctionMeta.auctionId!=auctionId){
        //listingId not matching send a notification to the user!
        return;
    }

    console.log('within handle place bid33',auctionListingForBid.status);

    if(auctionListingForBid.status=='SOLD'){
        //send to the user that the product is not available for auction 
        //already sold
        return;
    }

    console.log('within handle place bid244');

    let updateStatus = await this.markCurrentListingSoldAndNotifyUsers(auctionListings,itemIndex,roomId,bidderMeta);
    if(updateStatus){
        await this.prepareNextProductInRoomIdWithDelay(roomId, auctionId,
            {
            intervalBetweenProducts:auctionData.intervalBetweenProducts,
            intervalBetweenSections:auctionData.intervalBetweenSections
        }
        )
    }

   









  }

  public async markCurrentListingSoldAndNotifyUsers(auctionListings:Listing[],itemIndex:number,roomId: string, bidderMeta:BidderMeta){
    try{
    let{userId,socketId,listingId,price,auctionId} = bidderMeta;

     //else mark this user as the winner in cache and then in DB
     auctionListings[itemIndex].winningBidderUserId = userId;
     auctionListings[itemIndex].winningBidTime = Date.now().toString();
     auctionListings[itemIndex].status = "SOLD";



     //notify users 
        await pub.publish(
        `${roomId}|PRODUCT_SOLD`,
        JSON.stringify({
          winnerId:userId,
          socketId:socketId,
          currentPrice:price,
          listingId,
          pauseTimer: 10000,
          msg: "PLEASE WAIT FOR THE NEXT AUCTION TO START",
          auctionStatus: "SOLD",
        })
      );

      return true;
    }
    catch(err){
        console.error(err);
        return false;
    }


  }

  // Get auction data from Redis cache based on auctionId
  public async getAuctionInfoById(auctionId: string): Promise<AuctionCache | null> {
    try {
      const auctionData = await this.redisCacheService.get<AuctionCache[]>("auctionData");
      return auctionData?.find(item => item.id === auctionId) || null;
    } catch (err) {
      logger.error("Error fetching auction info:", err);
      return null;
    }
  }

  // Get current auction metadata for a specific room
  public async getCurrentAuctionMeta(roomId: string): Promise<CurrentAuctionMeta | null> {
    return this.fetchFromCache<CurrentAuctionMeta>("currentAuctionMeta");
  }

  // Trigger the end of the auction for a specific room
  public async triggerAuctionEnd(roomId: string): Promise<void> {
    if (intervalCache[roomId]) clearInterval(intervalCache[roomId]);
    const topic = `${roomId}|MAIN_AUCTION_ENDED`;
    try {
      await pub.publish(
        topic,
        JSON.stringify({
          msg: "Auction Ended For the day!!",
          pauseTimer: 10000,
          auctionStatus: "PAUSE",
        })
      );
      logger.info("Auction end triggered successfully.");
    } catch (error) {
      logger.error(`Error triggering auction end: ${error}`);
    }
  }

  // Get the auction listings for a specific auctionId
  public async getAuctionListings(auctionId: string): Promise<Listing[] | null> {
    return this.fetchFromCache<Listing[]>("auctionListings");
  }

  // Mark a listing as UNSOLD
  public async markCurrentListingUnsold(roomId: string, auctionId: string, listingIndex: number): Promise<void> {
    try {
      const topic = `${roomId}|UNSOLD`;
      const auctionListings = await this.getAuctionListings(auctionId);
      if (auctionListings && auctionListings[listingIndex]) {
        auctionListings[listingIndex].status = "UNSOLD";
        await this.redisCacheService.set("auctionListings", auctionListings);

        await pub.publish(
          topic,
          JSON.stringify({
            auctionStatus: "UNSOLD",
            msg: "Item was unsold",
            pauseTimer: 10000,
          })
        );

        logger.info(`Marked listing at index ${listingIndex} as UNSOLD.`);
      }
    } catch (error) {
      logger.error(`Error marking listing as UNSOLD: ${error}`);
    }
  }

 



  private async prepareNextProductInRoomIdWithDelay(roomId: string, auctionId: string,delay:any){
    const topic = `${roomId}|PREPARING_NEXT_ITEM`;
    setTimeout(async()=>{
      await pub.publish(
        topic,
        JSON.stringify({
          msg: "Preparing next item for auction!!",
          timestamp: Date.now(),
          pauseTimer: 20000,
          auctionStatus: "PAUSE",
        })
      );

      setTimeout(async()=>{
        await this.prepareNextProductInRoomId(roomId,auctionId)
    },delay.intervalBetweenProducts*1000);
    },2000);
    
    

  }


  // Prepare the next product in the auction based on roomId and auctionId
  private async prepareNextProductInRoomId(roomId: string, auctionId: string): Promise<void> {
    // Clear existing interval if any
    if (intervalCache[roomId]) clearInterval(intervalCache[roomId]);

    // Get current auction metadata
    const previousAuctionMeta = await this.getCurrentAuctionMeta(roomId);
    if (!previousAuctionMeta) return;

    // If we've reached the last product, trigger auction end
    if (previousAuctionMeta.activeIndex >= previousAuctionMeta.maxIndex) {
      await this.triggerAuctionEnd(roomId);
      return;
    }

    const nextProductIndex = previousAuctionMeta.activeIndex + 1;
    const auctionListings = await this.getAuctionListings(auctionId);
    if (!auctionListings) return;

    const activeAuctionListing = auctionListings[nextProductIndex];
    const auctionData = await this.getAuctionInfoById(auctionId);
    if (!auctionData) return;

    const newAuctionMeta: CurrentAuctionMeta = {
      activeIndex: nextProductIndex,
      maxIndex: auctionListings.length - 1,
      listingId: activeAuctionListing.id,
      auctionId:auctionData.id,
      listingLastRefreshed: Date.now(),
      timeElapsed:0,
      originalPrice: activeAuctionListing.startingPrice,
      currentPrice: activeAuctionListing.startingPrice,
      decrementPrice: auctionData.decrementPrice,
      minimumPrice: activeAuctionListing.minimumPrice,
      status: "AVAILABLE",
      roundNumber: 0,
      decrementInterval: auctionData.decrementInterval,
      productSection: activeAuctionListing.section || "CATEGORY1",
    };

    // Update the cache with the new auction metadata
    console.log('new auction meta',newAuctionMeta);
    await this.redisCacheService.set("currentAuctionMeta", newAuctionMeta);

    // Notify the system that the next item is being prepared
    

    // Function to handle the update of auction meta data
    const updateHandler = async () => {
      try {
        let auctionMetaLiveData = await this.getCurrentAuctionMeta(roomId);
        // console.log('LIVE data',auctionMetaLiveData);
        if (!auctionMetaLiveData) {
          if(intervalCache[roomId])clearInterval(intervalCache[roomId]);
          return;
        }

        const updatedPrice = auctionMetaLiveData.originalPrice - (auctionMetaLiveData.roundNumber*auctionMetaLiveData.decrementPrice);
        if (updatedPrice <= auctionMetaLiveData.minimumPrice) {
          if(intervalCache[roomId])clearInterval(intervalCache[roomId]);
          await this.markCurrentListingUnsold(roomId, auctionId, auctionMetaLiveData.activeIndex);
          await this.prepareNextProductInRoomIdWithDelay(roomId,auctionId,{
            intervalBetweenProducts:auctionData.intervalBetweenProducts,
            intervalBetweenSections:auctionData.intervalBetweenSections
        })
          return;
        }

        const updatedRoundNumber = auctionMetaLiveData.roundNumber + 1;
        const newMetaForPublishing = {
          ...auctionMetaLiveData,
          listingLastRefreshed: Date.now(),
          currentPrice: updatedPrice,
          roundNumber: updatedRoundNumber,
        };

        await pub.publish(`${roomId}|UPDATE`, JSON.stringify(newMetaForPublishing));
        await this.redisCacheService.set("currentAuctionMeta", newMetaForPublishing);
      } catch (err) {
        logger.error(`Error in updateHandler: ${err}`);
      }
    };

    //Running first time instantly 

    await updateHandler();

    //if the sections are different then make changes here 

    // Set the interval for updating auction data
    intervalCache[roomId] = setInterval(updateHandler, auctionData.decrementInterval*1000);
  }

  // Start the auction in the specified room
  public async startAuctionInRoom(auctionId: string, roomId: string): Promise<void> {
    // Fetch the auction data using auctionId
    const auctionData = await this.getAuctionInfoById(auctionId);
    if (!auctionData) return;


    await pub.publish(
        `${roomId}|MAIN_AUCTION_STARTED`,
        JSON.stringify({
          msg: "Auction Started For the day!!",
          pauseTimer: 10000,
          AuctionStatus: "LIVE",
        })
      );

    // Prepare the next product in the room
     
        await this.prepareNextProductInRoomIdWithDelay(roomId, auctionId,{
            intervalBetweenProducts:auctionData.intervalBetweenProducts,
            intervalBetweenSections:auctionData.intervalBetweenSections
        });
  }
}

