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

/**
 * The AuctionEngine class orchestrates the running of auctions. It handles
 * starting the auction, processing bids, switching to the next product,
 * marking products as sold/unsold, and ultimately ending the auction.
 *
 * It relies on:
 * - `RedisCacheService` for reading/writing auction state to a Redis cache.
 * - `RedisEventHandler` for publishing/subscribing to events.
 * - `AuctionMetadataService` for managing current auction metadata.
 * - `AuctionService` for fetching auction and listing data from a database or other storage.
 *
 * TODO: Review if additional DB persistence steps are needed (like final auction summary saving).
 */
export class AuctionEngine {
  private readonly redisEventHandler: RedisEventHandler;
  private readonly auctionMetadataService: AuctionMetadataService;
  private readonly intervalCache: Record<string, NodeJS.Timeout>;

  constructor(
    private readonly redisCacheService: RedisCacheService,
    private auctionService: AuctionService,
  ) {
    logger.info("Initializing Auction Server...");

    // Set up services
    this.auctionMetadataService = new AuctionMetadataService(
      this.redisCacheService,
      this.auctionService,
    );

    // Create the Redis event handler and attach listeners
    this.redisEventHandler = new RedisEventHandler(
      this.handlePlaceBid.bind(this),
    );
    this.redisEventHandler.subscribeToChannels();
    this.redisEventHandler.attachListeners();

    // Cache to store intervals per room (to handle price decrement intervals)
    this.intervalCache = {};
  }

  /**
   * Starts the auction in the specified room by:
   * 1. Getting auction data from the service.
   * 2. Publishing a "start" event to all connected clients in the room.
   * 3. Scheduling the preparation of the first product (with delays).
   *
   * @param auctionId - The ID of the auction.
   * @param roomId - The ID of the room where the auction is held.
   */
  public async startAuctionInRoom(
    auctionId: string,
    roomId: string,
  ): Promise<void> {
    try {
      logger.info(`Starting auction ${auctionId} in room ${roomId}`);

      // Fetch auction data (this would include intervals, decrement prices, etc.)
      const auctionData =
        await this.auctionService.getAuctionInfoById(auctionId);
      if (!auctionData) {
        logger.warn(`No auction data found for auctionId ${auctionId}`);
        return;
      }

      // Notify clients that the auction has started
      await this.redisEventHandler.publishAuctionStart(roomId);

      // Schedule the preparation of the first product in this room after the initial delays
      await this.prepareNextProductInRoomIdWithDelay(roomId, auctionId, {
        intervalBetweenProducts: auctionData.intervalBetweenProducts,
        intervalBetweenSections: auctionData.intervalBetweenSections,
      });
    } catch (error) {
      logger.error(`Error in startAuctionInRoom: ${error}`);
    }
  }

  /**
   * Handle a "place bid" event from a client.
   * Steps:
   * 1. Validate the bid against the current auction state (correct listing, etc.).
   * 2. If valid and listing is available, mark listing as SOLD and notify users.
   * 3. Move on to the next product after the specified delay.
   *
   * @param roomId - The ID of the room where the auction is held.
   * @param bidderMeta - Metadata about the bidder (userId, listingId, price, etc.).
   */
  private handlePlaceBid = async (roomId: string, bidderMeta: BidderMeta) => {
    try {
      logger.debug(
        `Handling place bid in room ${roomId} with meta: ${JSON.stringify(bidderMeta)}`,
      );

      const { userId, socketId, listingId, price, auctionId } = bidderMeta;

      // Fetch all auction listings to find the one being bid on
      const auctionListings =
        await this.auctionService.getAuctionItems(auctionId);
      if (!auctionListings) {
        logger.warn(`No listings found for auctionId ${auctionId}`);
        return;
      }

      // Find the exact listing that the user is trying to bid on
      const auctionListingForBid = auctionListings.find(
        (item) => item.id === listingId,
      );
      if (!auctionListingForBid) {
        logger.warn(`Listing ${listingId} not found in auction ${auctionId}`);
        return;
      }

      // Fetch auction-level data to get intervals, decrement prices, etc.
      const auctionData =
        await this.auctionService.getAuctionInfoById(auctionId);
      if (!auctionData) {
        logger.warn(`No auction data found for auctionId ${auctionId}`);
        return;
      }

      // Determine the index of the listing in the array of all items
      const itemIndex = auctionListings.findIndex(
        (item) => item.id === listingId,
      );
      if (itemIndex === -1) {
        logger.warn(
          `Listing ${listingId} index not found in auction ${auctionId}`,
        );
        return;
      }

      // Get the current auction meta for this room to ensure that the bid is for the currently active listing
      const auctionMeta =
        await this.auctionMetadataService.getCurrentAuctionMeta(roomId);
      if (!auctionMeta) {
        logger.warn(`No current auction meta found for room ${roomId}`);
        return;
      }

      // Check if the bidder is bidding on the currently active listing
      if (
        auctionMeta.listingId !== listingId ||
        auctionMeta.auctionId !== auctionId
      ) {
        logger.warn(
          `Bid for listing ${listingId} does not match current listing ${auctionMeta.listingId}`,
        );
        // Here you might want to notify the user that their bid is invalid (not the current item)
        return;
      }

      // If valid, mark the current listing as SOLD and notify all users
      const updateStatus = await this.markCurrentListingSoldAndNotifyUsers(
        auctionListings,
        itemIndex,
        roomId,
        bidderMeta,
      );

      // If successfully marked as sold, proceed to the next product after delays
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
   * Marks the current listing as SOLD, updates the listing with the winning bidder information,
   * notifies all connected clients, and updates the DB status.
   *
   * @param auctionItems - The list of auction items.
   * @param itemIndex - The index of the sold item in the `auctionItems` array.
   * @param roomId - The ID of the room where the auction is held.
   * @param bidderMeta - Metadata about the bidder who won.
   * @returns A boolean indicating whether the update was successful.
   */
  private async markCurrentListingSoldAndNotifyUsers(
    auctionItems: AuctionItemWithDetails[],
    itemIndex: number,
    roomId: string,
    bidderMeta: BidderMeta,
  ): Promise<boolean> {
    try {
      logger.debug(`Marking listing at index ${itemIndex} as SOLD.`);
      const { userId, socketId, listingId, price } = bidderMeta;

      // Update the winner's info
      auctionItems[itemIndex].winningBidderUserId = userId;
      auctionItems[itemIndex].winningBidTime = new Date();
      auctionItems[itemIndex].status = AuctionItemStatus.SOLD;

      // Store the updated state back into the cache (if needed)
      await this.redisCacheService.set("auctionListings", auctionItems);

      // Update the database with the new status
      // TODO: Save additional data to the DB if needed (like final sale record, user purchase history)
      await this.auctionService.updateAuctionItemStatus(
        auctionItems[itemIndex].id,
        AuctionItemStatus.SOLD,
      );

      // Notify all participants that the product was sold
      await this.redisEventHandler.publishProductSold(
        roomId,
        userId,
        socketId,
        price,
        listingId,
      );

      logger.info(
        `Listing ${listingId} sold to user ${userId} for price ${price}`,
      );
      return true;
    } catch (err) {
      logger.error(`Error in markCurrentListingSoldAndNotifyUsers: ${err}`);
      return false;
    }
  }

  /**
   * Marks the current listing as UNSOLD if it does not meet the minimum price
   * and notifies participants that no one won the product.
   *
   * @param roomId - The ID of the room where the auction is held.
   * @param auctionId - The ID of the auction.
   * @param listingIndex - The index of the listing to be marked UNSOLD.
   */
  private async markCurrentListingUnsold(
    roomId: string,
    auctionId: string,
    listingIndex: number,
  ): Promise<void> {
    try {
      logger.debug(`Marking listing at index ${listingIndex} as UNSOLD.`);
      const auctionItems = await this.auctionService.getAuctionItems(auctionId);
      if (auctionItems && auctionItems[listingIndex]) {
        auctionItems[listingIndex].status = AuctionItemStatus.UNSOLD;

        // Update DB status
        // TODO: Confirm if additional DB updates are needed (e.g., logging unsold items)
        await this.auctionService.updateAuctionItemStatus(
          auctionItems[listingIndex].id,
          AuctionItemStatus.UNSOLD,
        );

        // Notify participants that the product was not sold
        await this.redisEventHandler.publishProductUnSold(roomId);

        logger.info(`Listing at index ${listingIndex} is now UNSOLD.`);
      }
    } catch (error) {
      logger.error(`Error marking listing as UNSOLD: ${error}`);
    }
  }

  /**
   * Prepares the next product in the given room after specified delays.
   * This involves:
   * 1. Waiting a short delay.
   * 2. Announcing that we're preparing the next product.
   * 3. After another delay, calling `prepareNextProductInRoomId` to move on.
   *
   * @param roomId - The ID of the room where the auction is held.
   * @param auctionId - The ID of the auction.
   * @param delayOptions - Options for delays between products and sections.
   */
  private async prepareNextProductInRoomIdWithDelay(
    roomId: string,
    auctionId: string,
    delayOptions: DelayOptions,
  ): Promise<void> {
    logger.debug(
      `Scheduling next product preparation in room ${roomId} with delays: ${JSON.stringify(
        delayOptions,
      )}`,
    );

    // First, a short fixed delay before announcing preparation
    setTimeout(async () => {
      await this.redisEventHandler.publicPreparingNext(roomId);

      // After publishing preparation message, wait for the intervalBetweenProducts before showing next product
      setTimeout(async () => {
        await this.prepareNextProductInRoomId(roomId, auctionId);
      }, delayOptions.intervalBetweenProducts * 1000);
    }, 2000);
  }

  /**
   * Prepares the next product to be auctioned in the room. This involves:
   * 1. Stopping any price decrement interval of the previous product.
   * 2. Checking if we've reached the last product; if so, end the auction.
   * 3. Otherwise, start updating the next product's price at regular intervals.
   *
   * @param roomId - The ID of the room where the auction is held.
   * @param auctionId - The ID of the auction.
   */
  private async prepareNextProductInRoomId(
    roomId: string,
    auctionId: string,
  ): Promise<void> {
    try {
      logger.debug(
        `Preparing next product in room ${roomId} for auction ${auctionId}.`,
      );

      // Clear any previous interval to avoid overlapping intervals
      if (this.intervalCache[roomId]) {
        clearInterval(this.intervalCache[roomId]);
      }

      // Get the last known auction metadata to find out which product we finished with
      const previousAuctionMeta =
        await this.auctionMetadataService.getCurrentAuctionMeta(roomId);
      if (!previousAuctionMeta) {
        logger.warn(
          `No previous auction meta found for room ${roomId}. Cannot proceed.`,
        );
        return;
      }

      // Check if we have reached the last product in the auction
      if (previousAuctionMeta.activeIndex >= previousAuctionMeta.maxIndex) {
        logger.info(
          `All products have been auctioned in room ${roomId}. Triggering auction end.`,
        );
        await this.triggerAuctionEnd(roomId);
        return;
      }

      // Move to the next product
      const nextProductIndex = previousAuctionMeta.activeIndex + 1;

      // Fetch all the auction items and ensure the next product exists
      const auctionListings =
        await this.auctionService.getAuctionItems(auctionId);
      if (!auctionListings || !auctionListings[nextProductIndex]) {
        logger.info(
          `No more products found for room ${roomId}. Triggering auction end.`,
        );
        await this.triggerAuctionEnd(roomId);
        return;
      }

      const activeAuctionListing = auctionListings[nextProductIndex];

      // Fetch general auction data
      const auctionData =
        await this.auctionService.getAuctionInfoById(auctionId);
      if (!auctionData) {
        logger.warn(`No auction data found for auctionId ${auctionId}`);
        return;
      }

      // Build new auction metadata for the next product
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

      // Store the new metadata in the cache
      await this.redisCacheService.set("currentAuctionMeta", newAuctionMeta);

      logger.debug(
        `Starting price update interval for listing ${newAuctionMeta.listingId} in room ${roomId}.`,
      );

      /**
       * This function updates the price at regular intervals, decrementing it until
       * it hits the minimum price. If the price reaches minimum and no one bids,
       * the listing is marked as UNSOLD and we move on to the next product.
       */
      const updateHandler = async () => {
        try {
          const auctionMetaLiveData =
            await this.auctionMetadataService.getCurrentAuctionMeta(roomId);

          if (!auctionMetaLiveData) {
            logger.warn(
              `No live auction meta found for room ${roomId}, clearing interval.`,
            );
            if (this.intervalCache[roomId]) {
              clearInterval(this.intervalCache[roomId]);
            }
            return;
          }

          const updatedPrice =
            auctionMetaLiveData.originalPrice -
            auctionMetaLiveData.roundNumber *
              (auctionMetaLiveData.decrementPrice / 100);

          // If we've reached or passed the minimum price without a bid, mark UNSOLD and move on
          if (updatedPrice <= auctionMetaLiveData.minimumPrice) {
            logger.info(
              `Listing ${auctionMetaLiveData.listingId} reached minimum price without bids. Marking UNSOLD.`,
            );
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

          // If we haven't reached the minimum price, decrement round number and update price
          const updatedRoundNumber = auctionMetaLiveData.roundNumber + 1;
          const newMetaForPublishing: CurrentAuctionMeta = {
            ...auctionMetaLiveData,
            listingLastRefreshed: Date.now(),
            currentPrice: updatedPrice,
            roundNumber: updatedRoundNumber,
          };

          // Publish updated price to all clients
          await this.redisEventHandler.publishPriceUpdate(
            roomId,
            newMetaForPublishing,
          );

          // Store the updated metadata in cache
          await this.redisCacheService.set(
            "currentAuctionMeta",
            newMetaForPublishing,
          );
          logger.debug(
            `Price updated for listing ${newMetaForPublishing.listingId} in room ${roomId}. Current price: ${updatedPrice}`,
          );
        } catch (err) {
          logger.error(`Error in updateHandler: ${err}`);
        }
      };

      // Run the update handler once immediately (so clients see the initial price)
      await updateHandler();

      // Set an interval for decrementing the price
      this.intervalCache[roomId] = setInterval(
        updateHandler,
        auctionData.decrementInterval * 1000,
      );
    } catch (error) {
      logger.error(`Error in prepareNextProductInRoomId: ${error}`);
    }
  }

  /**
   * Triggers the end of the auction for a specified room.
   * This will:
   * 1. Clear any price decrement intervals.
   * 2. Notify clients that the auction has ended.
   *
   * TODO: Save final auction results to DB if needed (aggregate data, final reports).
   *
   * @param roomId - The ID of the room where the auction is held.
   */
  public async triggerAuctionEnd(roomId: string): Promise<void> {
    // Clear any ongoing intervals for this room
    if (this.intervalCache[roomId]) clearInterval(this.intervalCache[roomId]);

    try {
      // Notify all clients that the auction has ended
      await this.redisEventHandler.publishAuctionEnd(roomId);
      logger.info(`Auction ended successfully in room ${roomId}.`);

      // TODO: Save to DB - possibly store final auction results, winners of each product, unsold items, etc.
    } catch (error) {
      logger.error(`Error triggering auction end: ${error}`);
    }
  }

  /**
   * Utility method to introduce a delay using a Promise.
   *
   * @param ms - The delay in milliseconds.
   * @returns A promise that resolves after the specified delay.
   */
  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
