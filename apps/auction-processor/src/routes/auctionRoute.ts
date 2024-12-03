import { Router } from "express";
import { clerkAuth } from "../middleware/clerkAuth";
import { scheduleAuction } from "../controller/AuctionController";

const router = Router();

router.post("/schedule-auction", scheduleAuction);

export default router;
