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
import AuctionService from "./AuctionService";
import { AuctionItemWithDetails } from "../types/auctionTypes";
import { AuctionItemStatus } from "@prisma/client";

interface DelayOptions {
  intervalBetweenProducts: number;
  intervalBetweenSections: number;
}

export class AuctionEngine {
  private readonly redisEventHandler: RedisEventHandler;
  private readonly auctionMetadataService: AuctionMetadataService;
  private readonly intervalCache: Record<string, NodeJS.Timeout>;

  constructor(
    private readonly redisCacheService: RedisCacheService,
    private auctionService: AuctionService,
  ) {
    logger.info("Initializing Auction Server...");

    this.auctionMetadataService = new AuctionMetadataService(
      this.redisCacheService,
      this.auctionService,
    );
    this.redisEventHandler = new RedisEventHandler(
      this.handlePlaceBid.bind(this),
    );
    this.redisEventHandler.subscribeToChannels();
    this.redisEventHandler.attachListeners();

    this.intervalCache = {};
  }

  /**
   * Starts the auction in the specified room.
   * @param auctionId - The ID of the auction.
   * @param roomId - The ID of the room where the auction is held.
   */
  public async startAuctionInRoom(
    auctionId: string,
    roomId: string,
  ): Promise<void> {
    try {
      // Fetch the auction data using auctionId
      const auctionData =
        await this.auctionService.getAuctionInfoById(auctionId);
      if (!auctionData) return;

      // Publish auction start event
      await this.redisEventHandler.publishAuctionStart(roomId);

      // Prepare the next product in the room
      await this.prepareNextProductInRoomIdWithDelay(roomId, auctionId, {
        intervalBetweenProducts: auctionData.intervalBetweenProducts,
        intervalBetweenSections: auctionData.intervalBetweenSections,
      });
    } catch (error) {
      logger.error(`Error in startAuctionInRoom: ${error}`);
    }
  }

  /**
   * Handles bid placement in the auction.
   * @param roomId - The ID of the room where the auction is held.
   * @param bidderMeta - Metadata about the bidder.
   */
  private handlePlaceBid = async (roomId: string, bidderMeta: BidderMeta) => {
    try {
      const { userId, socketId, listingId, price, auctionId } = bidderMeta;
      console.log("Handle Place Bid", bidderMeta);
      // Fetch auction listings
      const auctionListings =
        await this.auctionService.getAuctionItems(auctionId);
      if (!auctionListings) return;

      // Find the listing for the bid
      const auctionListingForBid = auctionListings.find(
        (item) => item.id === listingId,
      );
      if (!auctionListingForBid) return;

      // Fetch auction data
      const auctionData =
        await this.auctionService.getAuctionInfoById(auctionId);
      if (!auctionData) return;

      // Find the index of the listing
      const itemIndex = auctionListings.findIndex(
        (item) => item.id === listingId,
      );
      if (itemIndex === -1) return;

      // Get current auction meta
      const auctionMeta =
        await this.auctionMetadataService.getCurrentAuctionMeta(roomId);
      if (!auctionMeta) return;

      // Check if the bid is for the current listing
      if (
        auctionMeta.listingId !== listingId ||
        auctionMeta.auctionId !== auctionId
      ) {
        // Listing ID does not match current auction meta
        // Send a notification to the user
        return;
      }

      // // Check if the listing is already sold
      /**
       * TODO: Uncomment for prod
       */
      // if (auctionListingForBid.status === "SOLD") {
      //   // Send to the user that the product is not available for auction
      //   // Already sold
      //   return;
      // }

      // Mark the current listing as sold and notify users
      const updateStatus = await this.markCurrentListingSoldAndNotifyUsers(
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
    } catch (error) {
      logger.error(`Error in handlePlaceBid: ${error}`);
    }
  };

  /**
   * Marks the current listing as SOLD and notifies users.
   * @param auctionItems - The list of auction listings.
   * @param itemIndex - The index of the item in the listings array.
   * @param roomId - The ID of the room where the auction is held.
   * @param bidderMeta - Metadata about the bidder.
   * @returns A boolean indicating the success of the operation.
   */
  private async markCurrentListingSoldAndNotifyUsers(
    auctionItems: AuctionItemWithDetails[],
    itemIndex: number,
    roomId: string,
    bidderMeta: BidderMeta,
  ): Promise<boolean> {
    try {
      const { userId, socketId, listingId, price } = bidderMeta;

      // Update the listing with the winning bidder information
      auctionItems[itemIndex].winningBidderUserId = userId;
      auctionItems[itemIndex].winningBidTime = new Date();
      auctionItems[itemIndex].status = "SOLD";

      // Save the updated auction listings back to the cache
      await this.redisCacheService.set("auctionListings", auctionItems);
      //TODO: Review Code
      await this.auctionService.updateAuctionItemStatus(
        auctionItems[itemIndex].id,
        AuctionItemStatus.SOLD,
      );

      // Notify users about the sold product
      await this.redisEventHandler.publishProductSold(
        roomId,
        userId,
        socketId,
        price,
        listingId,
      );

      return true;
    } catch (err) {
      logger.error(`Error in markCurrentListingSoldAndNotifyUsers: ${err}`);
      return false;
    }
  }

  /**
   * Marks a listing as UNSOLD.
   * @param roomId - The ID of the room where the auction is held.
   * @param auctionId - The ID of the auction.
   * @param listingIndex - The index of the listing to mark as UNSOLD.
   */
  private async markCurrentListingUnsold(
    roomId: string,
    auctionId: string,
    listingIndex: number,
  ): Promise<void> {
    try {
      const auctionItems = await this.auctionService.getAuctionItems(auctionId);
      if (auctionItems && auctionItems[listingIndex]) {
        auctionItems[listingIndex].status = "UNSOLD";
        //TODO: Review code
        // await this.redisCacheService.set("auctionListings", auctionItems);
        await this.auctionService.updateAuctionItemStatus(
          auctionItems[listingIndex].id,
          AuctionItemStatus.UNSOLD,
        );
        await this.redisEventHandler.publishProductUnSold(roomId);

        logger.info(`Marked listing at index ${listingIndex} as UNSOLD.`);
      }
    } catch (error) {
      logger.error(`Error marking listing as UNSOLD: ${error}`);
    }
  }

  /**
   * Prepares the next product in the room with a delay.
   * @param roomId - The ID of the room where the auction is held.
   * @param auctionId - The ID of the auction.
   * @param delayOptions - Options for delay intervals.
   */
  private async prepareNextProductInRoomIdWithDelay(
    roomId: string,
    auctionId: string,
    delayOptions: DelayOptions,
  ): Promise<void> {
    setTimeout(async () => {
      await this.redisEventHandler.publicPreparingNext(roomId);

      setTimeout(async () => {
        await this.prepareNextProductInRoomId(roomId, auctionId);
      }, delayOptions.intervalBetweenProducts * 1000);
    }, 2000);
  }

  /**
   * Prepares the next product in the auction based on roomId and auctionId.
   * @param roomId - The ID of the room where the auction is held.
   * @param auctionId - The ID of the auction.
   */
  private async prepareNextProductInRoomId(
    roomId: string,
    auctionId: string,
  ): Promise<void> {
    try {
      // Clear existing interval if any
      if (this.intervalCache[roomId]) {
        clearInterval(this.intervalCache[roomId]);
      }

      // Get current auction metadata
      const previousAuctionMeta =
        await this.auctionMetadataService.getCurrentAuctionMeta(roomId);
      if (!previousAuctionMeta) return;

      // If we've reached the last product, trigger auction end
      if (previousAuctionMeta.activeIndex >= previousAuctionMeta.maxIndex) {
        await this.triggerAuctionEnd(roomId);
        return;
      }

      // Get next product index
      const nextProductIndex = previousAuctionMeta.activeIndex + 1;

      // Get auction listings
      const auctionListings =
        await this.auctionService.getAuctionItems(auctionId);
      if (!auctionListings || !auctionListings[nextProductIndex]) {
        await this.triggerAuctionEnd(roomId);
        return;
      }

      const activeAuctionListing = auctionListings[nextProductIndex];

      // Get auction data
      const auctionData =
        await this.auctionService.getAuctionInfoById(auctionId);
      if (!auctionData) return;

      // Prepare new auction meta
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
        minimumPrice: activeAuctionListing.product.minPrice,
        status: "AVAILABLE",
        roundNumber: 0,
        decrementInterval: auctionData.decrementInterval,
        productSection:
          activeAuctionListing.product.qualification || "CATEGORY1",
      };

      // Update the cache with the new auction metadata
      await this.redisCacheService.set("currentAuctionMeta", newAuctionMeta);

      // Function to handle the update of auction meta data
      const updateHandler = async () => {
        try {
          const auctionMetaLiveData =
            await this.auctionMetadataService.getCurrentAuctionMeta(roomId);
          if (!auctionMetaLiveData) {
            if (this.intervalCache[roomId]) {
              clearInterval(this.intervalCache[roomId]);
            }
            return;
          }

          const updatedPrice =
            auctionMetaLiveData.originalPrice -
            auctionMetaLiveData.roundNumber *
              auctionMetaLiveData.decrementPrice;

          if (updatedPrice <= auctionMetaLiveData.minimumPrice) {
            if (this.intervalCache[roomId]) {
              clearInterval(this.intervalCache[roomId]);
            }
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
          const newMetaForPublishing: CurrentAuctionMeta = {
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

      // Run the update handler immediately
      await updateHandler();

      // Set the interval for updating auction data
      this.intervalCache[roomId] = setInterval(
        updateHandler,
        auctionData.decrementInterval * 1000,
      );
    } catch (error) {
      logger.error(`Error in prepareNextProductInRoomId: ${error}`);
    }
  }

  /**
   * Triggers the end of the auction for a specific room.
   * @param roomId - The ID of the room where the auction is held.
   */
  public async triggerAuctionEnd(roomId: string): Promise<void> {
    if (this.intervalCache[roomId]) clearInterval(this.intervalCache[roomId]);

    try {
      await this.redisEventHandler.publishAuctionEnd(roomId);
      logger.info("Auction end triggered successfully.");
      // TODO: Save to DB
    } catch (error) {
      logger.error(`Error triggering auction end: ${error}`);
    }
  }

  /**
   * Utility method to introduce a delay.
   * @param ms - The delay in milliseconds.
   * @returns A promise that resolves after the delay.
   */
  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
