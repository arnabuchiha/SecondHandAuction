import http from "http";
import app from "./app";
import { CronJobEmulator } from "./services/CronJobEmulator";
import { AuctionEngine } from "./services/AuctionEngine";
import { logger } from "./services/Logger";
import router from "./routes/auctionRoute";
import { Request, Response } from "express";
import { CacheService } from "./services/CacheService";
import AuctionService from "./services/AuctionService";
import { AuctionMetadataService } from "./services/AuctionMetadataService";
import { SchedulerService } from "./services/SchedularService";
import { AuctionStatus } from "@prisma/client";
import prisma from "./config/prisma";
import { KeyVRedisClient } from "./config/CacheManagerConfig";
import { redisPub } from "./config/redis";

class AuctionProcessor {
    private server: http.Server;
    private readonly redisCacheService: CacheService;
    private readonly auctionService: AuctionService;
    private auctionEngine: AuctionEngine;
    private schedulerService: SchedulerService;
    private cronJobEmulator?: CronJobEmulator;
    private auctionMetadataService: AuctionMetadataService;
    constructor() {
        this.server = http.createServer(app);
        this.redisCacheService = new CacheService();

        this.auctionService = new AuctionService(this.redisCacheService);
        this.auctionEngine = new AuctionEngine(
            this.redisCacheService,
            this.auctionService
        );
        this.schedulerService = new SchedulerService(this.auctionEngine);
        this.auctionMetadataService = new AuctionMetadataService(
            this.redisCacheService
        );

        // this.auctionEngineRecovery().then((r) => {
        //     logger.info(r);
        // });
        KeyVRedisClient.connect();
        KeyVRedisClient.on("ready", () => {
            logger.warn("Redis Client Connected! Starting Ongoing auctions!!");
            this.auctionEngineRecovery().then((r) => {
                logger.info(r);
            });
        });

        this.initializeRoutes();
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
        /*
        For Schedulling auction at a given date and time 
        */

        router.post("/schedule", async (req: Request, res: Response) => {
            try {
                const { auctionId, startTime } = req.body;
                await this.schedulerService.scheduleAuction(
                    auctionId,
                    new Date(startTime)
                );
                res.status(200).json({
                    message: "Auction scheduled successfully",
                });
            } catch (error) {
                res.status(500).json({
                    message: "Failed to schedule auction",
                    error: error,
                });
            }
        });

        /*
        For Deleting an already scheduled auction
        */

        router.delete(
            "/schedule/:auctionId",
            async (req: Request, res: Response) => {
                try {
                    const { auctionId } = req.params;
                    await this.schedulerService.unscheduleAuction(auctionId);
                    res.status(200).json({
                        message: "Schedule removed successfully",
                    });
                } catch (error) {
                    res.status(500).json({
                        message: "Failed to remove schedule",
                        error: error,
                    });
                }
            }
        );
        /*
        For Getting the list of the scheduled auction
        */
        router.get("/schedules", async (req: Request, res: Response) => {
            try {
                const schedules =
                    this.schedulerService.getAllScheduledAuctions();
                res.status(200).json(schedules);
            } catch (error) {
                res.status(500).json({
                    message: "Failed to get schedules",
                    error: error,
                });
            }
        });
        router.get("/ongoing-auctions", async (req: Request, res: Response) => {
            try {
                const ongoingAuctions =
                    await this.auctionService.getOngoingAuctions();
                res.status(200).json(ongoingAuctions);
            } catch (error) {
                res.status(500).json({
                    message: "Failed to get schedules",
                    error: error,
                });
            }
        });
        router.get("/update-schedules", async (req: Request, res: Response) => {
            try {
                const schedules =
                    await this.schedulerService.loadScheduledAuctions();

                res.status(200).json({
                    message:
                        "Scheduled auctions updated in system successfully",
                    schedules,
                });
            } catch (error) {
                res.status(500).json({
                    message: "Failed to update schedules",
                    error: error,
                });
            }
        });
        /*
        For starting the given auctionId
        */

        router.get("/start/:auctionId", async (req: any, res: any) => {
            console.log("started auction!!");
            try {
                let auctionId = req.params.auctionId;
                if (typeof auctionId !== "string") {
                    return res.status(400).json({
                        message:
                            "Invalid or missing 'auctionId'. It must be a string.",
                    });
                }

                const auction = await prisma.auction.findUnique({
                    where: { id: auctionId }
                });

                if (!auction) {
                    return res.status(404).json({
                        message: "Auction not found"
                    });
                }

                if (auction.status === AuctionStatus.CANCELLED) {
                    return res.status(400).json({
                        message: "Cannot start a cancelled auction"
                    });
                }


            
                await this.schedulerService.unscheduleAuction(auctionId);
                await this.auctionEngine.startAuctionInRoom(
                    auctionId,
                    auctionId
                );


                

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

        /*
        For triggering the auction end manually
        */

        router.get(
            "/end/:auctionId",
            async (req: Request, res: Response): Promise<any> => {
                try {
                    console.log("Auction End Triggered!!");
                    let auctionId = req.params.auctionId;
                    if (typeof auctionId !== "string") {
                        return res.status(400).json({
                            message:
                                "Invalid or missing 'auctionId'. It must be a string.",
                        });
                    }
                    await this.auctionEngine.triggerAuctionEnd(auctionId, true);
                    res.status(200).json({
                        message: "Auction Ended successfully.",
                    });
                } catch (error) {
                    res.status(500).json({
                        message: "Failed to End auction",
                        error: "error",
                    });
                }
            }
        );
    }

    /*

    If due to some reason the server crashes and then restarts then we try to preserve the auction state
    within the db/Redis Cache and using that we try to resume the auction from the point where it stopped.
    */
    private async auctionEngineRecovery() {
        try {
            // await this.schedulerService.loadScheduledAuctions();

            await this.auctionEngine.recoverOngoingAuction();
        } catch (error) {
            logger.error(`Recovery error: ${error}`);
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
