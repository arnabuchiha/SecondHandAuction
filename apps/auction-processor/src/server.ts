import http from "http";
import app from "./app";
import { CronJobEmulator } from "./services/CronJobEmulator";
import { AuctionEngine } from "./services/AuctionEngine";
import { logger } from "./services/Logger";
import router from "./routes/auctionRoute";
import { Request, Response } from "express";
import { RedisCacheService } from "./services/RedisCacheService";
import AuctionService from "./services/AuctionService";
import { AuctionMetadataService } from "./services/AuctionMetadataService";
import { SchedulerService } from "./services/SchedularService";
import { AuctionStatus } from "@prisma/client";
import prisma from "./config/prisma";

class AuctionProcessor {
    private server: http.Server;
    private readonly redisCacheService: RedisCacheService;
    private readonly auctionService: AuctionService;
    private auctionEngine: AuctionEngine;
    private schedulerService: SchedulerService;
    private cronJobEmulator?: CronJobEmulator;
    private auctionMetadataService: AuctionMetadataService;
    constructor() {
        this.server = http.createServer(app);
        this.redisCacheService = new RedisCacheService();

        this.auctionService = new AuctionService(this.redisCacheService);
        this.auctionEngine = new AuctionEngine(
            this.redisCacheService,
            this.auctionService
        );
        this.schedulerService = new SchedulerService(this.auctionEngine);
        this.auctionMetadataService = new AuctionMetadataService(
            this.redisCacheService
        );

        this.auctionEngineRecovery().then((r) => {
            logger.info(r);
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
    private async auctionEngineRecovery() {
        try {
            await this.schedulerService.loadScheduledAuctions();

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
