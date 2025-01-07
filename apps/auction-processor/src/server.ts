import http from "http";
import app from "./app";
import CronJobEmulator from "./services/CronJobEmulator";
import { AuctionEngine } from "./services/AuctionEngine";
import { logger } from "./services/Logger";
import router from "./routes/auctionRoute";
import { Request, Response } from "express";
import { RedisCacheService } from "./services/RedisCacheService";
import AuctionService from "./services/AuctionService";
import { AuctionMetadataService } from "./services/AuctionMetadataService";

class AuctionProcessor {
  private server: http.Server;
  private readonly redisCacheService: RedisCacheService;
  private readonly auctionService: AuctionService;
  private auctionEngine: AuctionEngine;
  private auctionMetadataService: AuctionMetadataService;
  constructor() {
    this.server = http.createServer(app);
    this.redisCacheService = new RedisCacheService();
    this.auctionService = new AuctionService(this.redisCacheService);
    this.auctionEngine = new AuctionEngine(
      this.redisCacheService,
      this.auctionService,
    );
    this.auctionMetadataService = new AuctionMetadataService(
      this.redisCacheService,
    );

    this.initializeRoutes();
    this.auctionEngineRecovery().then((r) => {
      logger.info(r);
    });
  }
  public async init() {
    try {
      logger.info("Starting server initialization...");

      this.server.listen(process.env.PORT, () => {
        logger.info(`HTTP Server started on PORT ${process.env.PORT}`);
      });

      // Handle graceful shutdown
      process.on("SIGINT", () => this.shutdown());
    } catch (error) {
      logger.error(`Error during server initialization: ${error}`);
    }
  }
  private initializeRoutes() {
    router.get("/start", async (req: any, res: any) => {
      console.log("started auction!!");
      try {
        let auctionId = req.query.auctionId;
        if (typeof auctionId !== "string") {
          return res.status(400).json({
            message: "Invalid or missing 'auctionId'. It must be a string.",
          });
        }

        await this.auctionEngine.startAuctionInRoom(auctionId, auctionId);

        res.status(200).json({
          message: "Auction started successfully.",
        });
      } catch (error) {
        res.status(500).json({
          message: "Failed to start auction",
          error: "error",
        });
      }
    });

    router.get("/end", async (req: Request, res: Response) => {
      try {
        console.log("Auction End Triggered!!");
        let auctionId = req.query.auctionId;
        if (typeof auctionId !== "string") {
          res.status(400).json({
            message: "Invalid or missing 'auctionId'. It must be a string.",
          });
          return;
        }
        await this.auctionEngine.triggerAuctionEnd(auctionId);
        res.status(200).json({
          message: "Auction Ended successfully.",
        });
      } catch (error) {
        res.status(500).json({
          message: "Failed to End auction",
          error: "error",
        });
      }
    });
  }
  private async auctionEngineRecovery() {
    const ongoingAuctions = await this.redisCacheService.get<
      string[] | undefined
    >("ongoingAuctions");
    if (!ongoingAuctions || ongoingAuctions.length === 0) {
      return;
    } else {
      ongoingAuctions.forEach((auctionId) => {
        this.auctionEngine.startAuctionInRoom(auctionId, auctionId);
      });
    }
  }
  /**
   * Handles server shutdown gracefully.
   */
  private shutdown() {
    logger.info("Server shutting down...");
    this.server.close(() => {
      logger.info("Server has shut down.");
      process.exit(0);
    });
  }
}
// Instantiate and initialize the server
const auctionServer = new AuctionProcessor();
auctionServer
  .init()
  .catch((err) => logger.error(`Error starting server: ${err}`));
