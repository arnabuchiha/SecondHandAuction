import {
  AuctionCache,
  BidderMeta,
  CurrentAuctionMeta,
  Listing,
} from "../interfaces/interfaceTypes";
import { logger } from "./Logger";
import { RedisCacheService } from "./RedisCacheService";
import { RedisEventHandler } from "./RedisEventHandler";
import { AuctionMetadataService } from "./AuctionMetadataService";

const intervalCache: Record<string, NodeJS.Timeout> = {};

export class AuctionEngine {
  private readonly redisCacheService: RedisCacheService;
  private redisEventHandler: RedisEventHandler;
  private auctionMetadataService: AuctionMetadataService;

  constructor() {
    logger.info("Initializing Auction Server...");

    this.redisCacheService = new RedisCacheService();
    this.auctionMetadataService = new AuctionMetadataService(
      this.redisCacheService,
    );
    this.redisEventHandler = new RedisEventHandler(
      this.handlePlaceBid.bind(this),
    );
    this.redisEventHandler.subscribeToChannels();
    this.redisEventHandler.attachListeners();
  }
  // Start the auction in the specified room
  public async startAuctionInRoom(
    auctionId: string,
    roomId: string,
  ): Promise<void> {
    // Fetch the auction data using auctionId
    const auctionData =
      await this.auctionMetadataService.getAuctionInfoById(auctionId);
    if (!auctionData) return;

    //TODO: NOT_STARTED to PAUSE
    await this.redisEventHandler.publishAuctionStart(roomId);

    // Prepare the next product in the room

    await this.prepareNextProductInRoomIdWithDelay(roomId, auctionId, {
      intervalBetweenProducts: auctionData.intervalBetweenProducts,
      intervalBetweenSections: auctionData.intervalBetweenSections,
    });
  }
  private handlePlaceBid = async (roomId: string, bidderMeta: BidderMeta) => {
    console.log("within handle place bid", bidderMeta);
    let { userId, socketId, listingId, price, auctionId } = bidderMeta;
    console.log("within handle place bid0011");
    logger.info(this.auctionMetadataService);
    let auctionListings =
      await this.auctionMetadataService.getAuctionListings(auctionId);
    if (!auctionListings) return;
    console.log("within handle place bid00110");
    let auctionListingForBid = auctionListings.find(
      (item) => item.id === listingId,
    );
    console.log("within handle place bid011", auctionId);
    let auctionData =
      await this.auctionMetadataService.getAuctionInfoById(auctionId);
    if (!auctionData) return;

    console.log("within handle place bid11");

    let itemIndex = auctionListings.findIndex((item) => item.id === listingId);
    if (itemIndex == -1) return;
    if (!auctionListingForBid) return;

    console.log("within handle place bid22");

    let auctionMeta =
      await this.auctionMetadataService.getCurrentAuctionMeta(roomId);
    if (!auctionMeta) return;

    if (
      auctionMeta.listingId != listingId ||
      auctionMeta.auctionId != auctionId
    ) {
      //listingId not matching send a notification to the user!
      return;
    }

    console.log("within handle place bid33", auctionListingForBid.status);

    if (auctionListingForBid.status == "SOLD") {
      //send to the user that the product is not available for auction
      //already sold
      return;
    }

    console.log("within handle place bid244");

    let updateStatus = await this.markCurrentListingSoldAndNotifyUsers(
      auctionListings,
      itemIndex,
      roomId,
      bidderMeta,
    );
    if (updateStatus) {
      await this.prepareNextProductInRoomIdWithDelay(roomId, auctionId, {
        intervalBetweenProducts: auctionData.intervalBetweenProducts,
        intervalBetweenSections: auctionData.intervalBetweenSections,
      });
    }
  };

  public async markCurrentListingSoldAndNotifyUsers(
    auctionListings: Listing[],
    itemIndex: number,
    roomId: string,
    bidderMeta: BidderMeta,
  ) {
    try {
      let { userId, socketId, listingId, price, auctionId } = bidderMeta;

      //else mark this user as the winner in cache and then in DB
      auctionListings[itemIndex].winningBidderUserId = userId;
      auctionListings[itemIndex].winningBidTime = Date.now().toString();
      auctionListings[itemIndex].status = "SOLD";

      //notify users
      await this.redisEventHandler.publishProductSold(
        roomId,
        userId,
        socketId,
        price,
        listingId,
      );

      return true;
    } catch (err) {
      console.error(err);
      return false;
    }
  }

  // Mark a listing as UNSOLD
  private async markCurrentListingUnsold(
    roomId: string,
    auctionId: string,
    listingIndex: number,
  ): Promise<void> {
    try {
      const auctionListings =
        await this.auctionMetadataService.getAuctionListings(auctionId);
      if (auctionListings && auctionListings[listingIndex]) {
        auctionListings[listingIndex].status = "UNSOLD";
        await this.redisCacheService.set("auctionListings", auctionListings);

        await this.redisEventHandler.publishProductUnSold(roomId);

        logger.info(`Marked listing at index ${listingIndex} as UNSOLD.`);
      }
    } catch (error) {
      logger.error(`Error marking listing as UNSOLD: ${error}`);
    }
  }

  private async prepareNextProductInRoomIdWithDelay(
    roomId: string,
    auctionId: string,
    delay: any,
  ) {
    setTimeout(async () => {
      await this.redisEventHandler.publicPreparingNext(roomId);

      setTimeout(async () => {
        await this.prepareNextProductInRoomId(roomId, auctionId);
      }, delay.intervalBetweenProducts * 1000);
    }, 2000);
  }

  // Prepare the next product in the auction based on roomId and auctionId
  private async prepareNextProductInRoomId(
    roomId: string,
    auctionId: string,
  ): Promise<void> {
    // Clear existing interval if any
    if (intervalCache[roomId]) clearInterval(intervalCache[roomId]);

    // Get current auction metadata
    const previousAuctionMeta =
      await this.auctionMetadataService.getCurrentAuctionMeta(roomId);
    if (!previousAuctionMeta) return;

    // If we've reached the last product, trigger auction end
    if (previousAuctionMeta.activeIndex >= previousAuctionMeta.maxIndex) {
      await this.triggerAuctionEnd(roomId);
      return;
    }
    //TODO: Handle Server down
    const nextProductIndex = previousAuctionMeta.activeIndex + 1;
    const auctionListings =
      await this.auctionMetadataService.getAuctionListings(auctionId);
    if (!auctionListings) return;

    const activeAuctionListing = auctionListings[nextProductIndex];
    const auctionData =
      await this.auctionMetadataService.getAuctionInfoById(auctionId);
    if (!auctionData) return;

    const newAuctionMeta: CurrentAuctionMeta = {
      activeIndex: nextProductIndex,
      maxIndex: auctionListings.length - 1,
      listingId: activeAuctionListing.id,
      auctionId: auctionData.id,
      listingLastRefreshed: Date.now(),
      timeElapsed: 0,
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
    console.log("new auction meta", newAuctionMeta);
    await this.redisCacheService.set("currentAuctionMeta", newAuctionMeta);

    // Notify the system that the next item is being prepared

    // Function to handle the update of auction meta data
    const updateHandler = async () => {
      try {
        let auctionMetaLiveData =
          await this.auctionMetadataService.getCurrentAuctionMeta(roomId);
        // console.log('LIVE data',auctionMetaLiveData);
        if (!auctionMetaLiveData) {
          if (intervalCache[roomId]) clearInterval(intervalCache[roomId]);
          return;
        }

        const updatedPrice =
          auctionMetaLiveData.originalPrice -
          auctionMetaLiveData.roundNumber * auctionMetaLiveData.decrementPrice;
        if (updatedPrice <= auctionMetaLiveData.minimumPrice) {
          if (intervalCache[roomId]) clearInterval(intervalCache[roomId]);
          await this.markCurrentListingUnsold(
            roomId,
            auctionId,
            auctionMetaLiveData.activeIndex,
          );
          await this.prepareNextProductInRoomIdWithDelay(roomId, auctionId, {
            intervalBetweenProducts: auctionData.intervalBetweenProducts,
            intervalBetweenSections: auctionData.intervalBetweenSections,
          });
          return;
        }

        const updatedRoundNumber = auctionMetaLiveData.roundNumber + 1;
        const newMetaForPublishing = {
          ...auctionMetaLiveData,
          listingLastRefreshed: Date.now(),
          currentPrice: updatedPrice,
          roundNumber: updatedRoundNumber,
        };

        await this.redisEventHandler.publishPriceUpdate(
          roomId,
          newMetaForPublishing,
        );
        await this.redisCacheService.set(
          "currentAuctionMeta",
          newMetaForPublishing,
        );
      } catch (err) {
        logger.error(`Error in updateHandler: ${err}`);
      }
    };

    //Running first time instantly

    await updateHandler();

    //if the sections are different then make changes here

    // Set the interval for updating auction data
    intervalCache[roomId] = setInterval(
      updateHandler,
      auctionData.decrementInterval * 1000,
    );
  }
  // Trigger the end of the auction for a specific room
  public async triggerAuctionEnd(roomId: string): Promise<void> {
    if (intervalCache[roomId]) clearInterval(intervalCache[roomId]);

    try {
      await this.redisEventHandler.publishAuctionEnd(roomId);
      logger.info("Auction end triggered successfully.");
      //TODO: Save to DB
    } catch (error) {
      logger.error(`Error triggering auction end: ${error}`);
    }
  }
}
