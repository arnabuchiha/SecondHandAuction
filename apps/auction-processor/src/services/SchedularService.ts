// services/SchedulerService.ts
import { PrismaClient, AuctionStatus } from "@prisma/client";
import { logger } from "./Logger";
import { AuctionEngine } from "./AuctionEngine";
import prisma from "../config/prisma";
import { differenceInMilliseconds, differenceInSeconds } from "date-fns";
import { UTCDate } from "@date-fns/utc";
import node_scheduler, { Job } from "node-schedule";
export class SchedulerService {
  private scheduledJobs = new Map<string, Job>();

  constructor(private auctionEngine: AuctionEngine) {}
  getAllScheduledAuctions() {
    console.log(this.scheduledJobs.keys());
    return [...this.scheduledJobs.keys()];
  }
  async scheduleAuction(auctionId: string, startTime: Date): Promise<void> {
    // Cancel existing schedule if any
    await this.unscheduleAuction(auctionId);

    // Schedule in memory
    this.createSchedule(auctionId, startTime);
  }

  async unscheduleAuction(auctionId: string): Promise<void> {
    const existingJob = this.scheduledJobs.get(auctionId);
    if (existingJob) {
      existingJob.cancel();
      this.scheduledJobs.delete(auctionId);
    }
  }

  async loadScheduledAuctions(): Promise<
    { id: string; startTime: Date; status: AuctionStatus }[]
  > {
    const scheduledAuctions = await prisma.auction.findMany({
      where: {
        status: AuctionStatus.SCHEDULED,
      },
      select: { id: true, startTime: true, status: true },
    });
    for (const auction of scheduledAuctions) {
      this.createSchedule(auction.id, auction.startTime);
    }
    return scheduledAuctions;
  }

  private createSchedule(auctionId: string, startTime: Date): void {
    const now = Date.now();
    console.log("Auction startTime ", startTime);
    const delay = differenceInMilliseconds(
      new UTCDate(startTime),
      new UTCDate(),
    );
    console.log("Delay is ", delay);
    if (delay <= 0) {
      this.triggerAuctionStart(auctionId);
      return;
    }
    const job = node_scheduler.scheduleJob(startTime, () => {
      this.triggerAuctionStart(auctionId);
      console.log("Trigger Auction", auctionId);
      this.scheduledJobs.delete(auctionId);
    });

    this.scheduledJobs.set(auctionId, job);
  }

  private async triggerAuctionStart(auctionId: string): Promise<void> {
    try {
      // Update database status first
      await prisma.auction.update({
        where: { id: auctionId },
        data: { status: AuctionStatus.ONGOING },
      });

      // Trigger auction engine
      await this.auctionEngine.startAuctionInRoom(auctionId, auctionId);
    } catch (error) {
      logger.error(`Failed to start auction ${auctionId}: ${error}`);
    }
  }
}
