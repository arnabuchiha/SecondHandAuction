import {
  AuctionCache,
  BidderMeta,
  AuctionMeta,
  Listing,
} from "../interfaces/interfaceTypes";
import { logger } from "./Logger";
import { RedisCacheService } from "./RedisCacheService";
import { RedisEventHandler } from "./RedisEventHandler";
import { AuctionMetadataService } from "./AuctionMetadataService";
import AuctionService from "./AuctionService";
import { AuctionItemWithDetails } from "../types/auctionTypes";
import { Auction, AuctionItemStatus } from "@prisma/client";
import Redis from "ioredis";
import Redlock from "redlock";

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
  private readonly redisClientInstance: Redis;
  private readonly auctionMetadataService: AuctionMetadataService;
  private readonly intervalCache: Record<string, NodeJS.Timeout>;
  private readonly redlock:Redlock;

  constructor(
    private readonly redisCacheService: RedisCacheService,
    private auctionService: AuctionService,
  ) {
    logger.info("Initializing Auction Server...");

    // Set up services
    this.auctionMetadataService = new AuctionMetadataService(
      this.redisCacheService,
    );

    // Create the Redis event handler and attach listeners
    this.redisEventHandler = new RedisEventHandler(
      this.handlePlaceBid.bind(this),
    );
    this.redisEventHandler.subscribeToChannels();
    this.redisEventHandler.attachListeners();

    this.redisClientInstance = this.redisCacheService.getClient();
    this.redlock = new Redlock([this.redisClientInstance],{
      driftFactor: 0.01,
      retryCount: 3,
      retryDelay: 1000,
      retryJitter: 200,
      automaticExtensionThreshold: 500
  });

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
  // private handlePlaceBid = async (roomId: string, bidderMeta: BidderMeta) => {
  //   try {
  //     logger.debug(
  //       `Handling place bid in room ${roomId} with meta: ${JSON.stringify(bidderMeta)}`,
  //     );

  //     const { userId, socketId, listingId, price, auctionId } = bidderMeta;

  //     // Fetch all auction listings to find the one being bid on
  //     const auctionListings =
  //       await this.auctionService.getAuctionItems(auctionId);
  //     if (!auctionListings) {
  //       logger.warn(`No listings found for auctionId ${auctionId}`);
  //       return;
  //     }

  //     // Find the exact listing that the user is trying to bid on
  //     const auctionListingForBid = auctionListings.find(
  //       (item) => item.id === listingId,
  //     );
  //     if (!auctionListingForBid) {
  //       logger.warn(`Listing ${listingId} not found in auction ${auctionId}`);
  //       return;
  //     }

  //     // Fetch auction-level data to get intervals, decrement prices, etc.
  //     const auctionData =
  //       await this.auctionService.getAuctionInfoById(auctionId);
  //     if (!auctionData) {
  //       logger.warn(`No auction data found for auctionId ${auctionId}`);
  //       return;
  //     }

  //     // Determine the index of the listing in the array of all items
  //     const itemIndex = auctionListings.findIndex(
  //       (item) => item.id === listingId,
  //     );
  //     if (itemIndex === -1) {
  //       logger.warn(
  //         `Listing ${listingId} index not found in auction ${auctionId}`,
  //       );
  //       return;
  //     }

  //     // Get the current auction meta for this room to ensure that the bid is for the currently active listing
  //     const auctionMeta =
  //       await this.auctionMetadataService.getCurrentAuctionMeta(roomId);
  //     if (!auctionMeta) {
  //       logger.warn(`No current auction meta found for room ${roomId}`);
  //       return;
  //     }
  //     //added newly
  //     if(auctionMeta.status!='AVAILABLE'){
  //       logger.warn(`Item not found in available state for room ${roomId}`);
  //       return;
  //     }

  //     // Check if the bidder is bidding on the currently active listing
  //     if (
  //       auctionMeta.listingId !== listingId ||
  //       auctionMeta.auctionId !== auctionId
  //     ) {
  //       logger.warn(
  //         `Bid for listing ${listingId} does not match current listing ${auctionMeta.listingId}`,
  //       );
  //       // Here you might want to notify the user that their bid is invalid (not the current item)
  //       return;
  //     }

  //     // If valid, mark the current listing as SOLD and notify all users
  //     const updateStatus = await this.markCurrentListingSoldAndNotifyUsers(
  //       listingId,
  //       itemIndex,
  //       roomId,
  //       bidderMeta,
  //     );

  //     // If successfully marked as sold, proceed to the next product after delays
  //     //uncomment this 
  //     if (updateStatus) {
  //       await this.prepareNextProductInRoomIdWithDelay(roomId, auctionId, {
  //         intervalBetweenProducts: auctionData.intervalBetweenProducts,
  //         intervalBetweenSections: auctionData.intervalBetweenSections,
  //       });
  //     }
  //   } catch (error) {
  //     logger.error(`Error in handlePlaceBid: ${error}`);
  //   }
  // };

  //Newly Created 


  private handlePlaceBid = async (roomId: string, bidderMeta: BidderMeta) => {
    const redisLockKey = `lock:auction:${bidderMeta.listingId}`;
    const lockDuration = 5000; // 5 seconds

    try {
        logger.debug(
            `Handling place bid in room ${roomId} with meta: ${JSON.stringify(bidderMeta)}`,
        );

        // Create a resource with the lock key
        const resource = redisLockKey;

        await this.redlock.using([resource], lockDuration, async (signal) => {
            const { userId, socketId, listingId, price, auctionId } = bidderMeta;

            // Fetch all auction listings
            const auctionListings = await this.auctionService.getAuctionItems(auctionId);
            if (!auctionListings) {
                logger.warn(`No listings found for auctionId ${auctionId}`);
                return;
            }

            // Find the specific listing being bid on
            const auctionListingForBid = auctionListings.find(
                (item) => item.id === listingId,
            );
            if (!auctionListingForBid) {
                logger.warn(`Listing ${listingId} not found in auction ${auctionId}`);
                return;
            }

            // Get auction data
            const auctionData = await this.auctionService.getAuctionInfoById(auctionId);
            if (!auctionData) {
                logger.warn(`No auction data found for auctionId ${auctionId}`);
                return;
            }

            // Find item index
            const itemIndex = auctionListings.findIndex(
                (item) => item.id === listingId,
            );
            if (itemIndex === -1) {
                logger.warn(
                    `Listing ${listingId} index not found in auction ${auctionId}`,
                );
                return;
            }

            // Get current auction meta
            const auctionMeta = await this.auctionMetadataService.getCurrentAuctionMeta(roomId);
            if (!auctionMeta) {
                logger.warn(`No current auction meta found for room ${roomId}`);
                return;
            }

            // Check if item is available
            if (auctionMeta.status !== 'AVAILABLE') {
                logger.warn(`Item not found in available state for room ${roomId}`);
                return;
            }

            // Validate if bid is for current listing
            if (
                auctionMeta.listingId !== listingId ||
                auctionMeta.auctionId !== auctionId
            ) {
                logger.warn(
                    `Bid for listing ${listingId} does not match current listing ${auctionMeta.listingId}`,
                );
                return;
            }

            // Mark as sold and notify users
            const updateStatus = await this.markCurrentListingSoldAndNotifyUsers(
                listingId,
                itemIndex,
                roomId,
                bidderMeta,
            );

            // Prepare next product if update successful
            if (updateStatus) {
                await this.prepareNextProductInRoomIdWithDelay(roomId, auctionId, {
                    intervalBetweenProducts: auctionData.intervalBetweenProducts,
                    intervalBetweenSections: auctionData.intervalBetweenSections,
                });
            }
        });

    } catch (error) {
        logger.error(`Error in handlePlaceBid: ${error}`);
        throw error;
    }
};



  

  /**
   * Marks the current listing as SOLD, updates the listing with the winning bidder information,
   * notifies all connected clients, and updates the DB status.
   *
   * @param auctionItemId
   * @param itemIndex - The index of the sold item in the `auctionItems` array.
   * @param roomId - The ID of the room where the auction is held.
   * @param bidderMeta - Metadata about the bidder who won.
   * @returns A boolean indicating whether the update was successful.
   */
  private async markCurrentListingSoldAndNotifyUsers(
    auctionItemId: string,
    itemIndex: number,
    roomId: string,
    bidderMeta: BidderMeta,
  ): Promise<boolean> {
    try {
      logger.debug(`Marking listing at index ${itemIndex} as SOLD.`);
      const { userId, socketId, listingId, price } = bidderMeta;
      this.clearExistingInterval(roomId);

      // Store the updated state back into the cache (if needed)
      await this.auctionService.markAuctionItemSold(auctionItemId, userId);

      // Update the database with the new status
      await this.auctionService.updateAuctionItemStatus(
        auctionItemId,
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
      await this.redisEventHandler.publishPreparingNext(roomId);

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

      this.clearExistingInterval(roomId);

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
      // Fetch all the auction items and ensure the next product exists
      const auctionItemIds =
        await this.auctionService.getAuctionItemIds(auctionId);

      if (
        await this.checkAndHandleIfAuctionEnd(
          roomId,
          previousAuctionMeta,
          auctionItemIds,
        )
      ) {
        return;
      }
      // Move to the next product
      const nextProductIndex = previousAuctionMeta.activeIndex + 1;

      const activeAuctionItem = await this.auctionService.getAuctionItem(
        auctionItemIds[nextProductIndex],
      );
      if (!activeAuctionItem) return;
      // Fetch general auction data
      const auctionData =
        await this.auctionService.getAuctionInfoById(auctionId);
      if (!auctionData) {
        logger.warn(`No auction data found for auctionId ${auctionId}`);
        return;
      }

      // Build new auction metadata for the next product
      const newAuctionMeta: AuctionMeta = {
        activeIndex: nextProductIndex,
        maxIndex: auctionItemIds.length - 1,
        listingId: activeAuctionItem.id,
        auctionId: auctionData.id,
        listingLastRefreshed: Date.now(),
        timeElapsed: 0,
        originalPrice: activeAuctionItem.startingPrice,
        currentPrice: activeAuctionItem.startingPrice,
        decrementPrice: auctionData.decrementPrice,
        minimumPrice: activeAuctionItem.product.minPrice,
        status: "AVAILABLE",
        roundNumber: 0,
        decrementInterval: auctionData.decrementInterval,
        productSection: activeAuctionItem.product.qualification || "CATEGORY1",
      };

      // Store the new metadata in the cache
      await this.auctionMetadataService.updateAuctionMeta(newAuctionMeta);

      logger.debug(
        `Starting price update interval for listing ${newAuctionMeta.listingId} in room ${roomId}.`,
      );

      // Run the update handler once immediately (so clients see the initial price)
      const updateHandler = this.priceUpdateHandler(
        roomId,
        auctionId,
        auctionData,
      );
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
   * Check If no products are available to trigger auction end
   * @param roomId
   * @param previousAuctionMeta
   * @param auctionItemIds
   */
  private checkAndHandleIfAuctionEnd = async (
    roomId: string,
    previousAuctionMeta: AuctionMeta,
    auctionItemIds: string[] | null,
  ): Promise<boolean> => {
    // Check if we have reached the last product in the auction
    if (previousAuctionMeta.activeIndex >= previousAuctionMeta.maxIndex) {
      logger.info(
        `All products have been auctioned in room ${roomId}. Triggering auction end.`,
      );
      await this.triggerAuctionEnd(roomId);
      return true;
    }

    // Move to the next product
    const nextProductIndex = previousAuctionMeta.activeIndex + 1;

    if (!auctionItemIds || !auctionItemIds[nextProductIndex]) {
      logger.info(
        `No more products found for room ${roomId}. Triggering auction end.`,
      );
      await this.triggerAuctionEnd(roomId);
      return true;
    }
    return false;
  };
  /**
   * This function updates the price at regular intervals, decrementing it until
   * it hits the minimum price. If the price reaches minimum and no one bids,
   * the listing is marked as UNSOLD, and we move on to the next product.
   * @param roomId
   * @param auctionId
   * @param auctionData
   */
  private priceUpdateHandler = (
    roomId: string,
    auctionId: string,
    auctionData: Auction,
  ) => {
    return async () => {
      try {
        const auctionMetaLiveData =
          await this.auctionMetadataService.getCurrentAuctionMeta(roomId);

        if (!auctionMetaLiveData) {
          logger.warn(
            `No live auction meta found for room ${roomId}, clearing interval.`,
          );
          this.clearExistingInterval(roomId);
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
          //uncomment this 
          await this.prepareNextProductInRoomIdWithDelay(roomId, auctionId, {
            intervalBetweenProducts: auctionData.intervalBetweenProducts,
            intervalBetweenSections: auctionData.intervalBetweenSections,
          });
          return;
        }

        // If we haven't reached the minimum price, decrement round number and update price
        const updatedRoundNumber = auctionMetaLiveData.roundNumber + 1;
        const newMetaForPublishing: AuctionMeta = {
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
        await this.auctionMetadataService.updateAuctionMeta(
          newMetaForPublishing,
        );
        logger.debug(
          `Price updated for listing ${newMetaForPublishing.listingId} in room ${roomId}. Current price: ${updatedPrice}`,
        );
      } catch (err) {
        logger.error(`Error in updateHandler: ${err}`);
      }
    };
  };
  /**
   * Clear any previous interval to avoid overlapping intervals
   * @param roomId
   * @private
   */
  private clearExistingInterval(roomId: string) {
    if (this.intervalCache[roomId]) {
      console.log('CLEAR INTERVAL RAN!');
      clearInterval(this.intervalCache[roomId]);
    }
  }
  /** Builds and stores the new auction metadata for the next product */
  private buildNewAuctionMeta = async (
    previousAuctionMeta: AuctionMeta,
    activeAuctionItem: AuctionItemWithDetails,
    auctionData: Auction,
  ): Promise<AuctionMeta> => {
    const newAuctionMeta: AuctionMeta = {
      activeIndex: previousAuctionMeta.activeIndex + 1,
      maxIndex:
        (await this.auctionService.getAuctionItems(auctionData.id))?.length ??
        0 - 1,
      listingId: activeAuctionItem.id,
      auctionId: auctionData.id,
      listingLastRefreshed: Date.now(),
      timeElapsed: 0,
      originalPrice: activeAuctionItem.startingPrice,
      currentPrice: activeAuctionItem.startingPrice,
      decrementPrice: auctionData.decrementPrice,
      minimumPrice: activeAuctionItem.product.minPrice,
      status: "AVAILABLE",
      roundNumber: 0,
      decrementInterval: auctionData.decrementInterval,
      productSection: activeAuctionItem.product.qualification || "CATEGORY1",
    };

    await this.auctionMetadataService.updateAuctionMeta(newAuctionMeta);
    return newAuctionMeta;
  };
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
