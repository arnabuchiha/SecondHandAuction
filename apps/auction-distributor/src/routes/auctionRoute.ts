import {Router} from "express";
import {clerkAuth} from "../middleware/clerkAuth";
import {getAuctionItems} from "../controller/auctionController";

const router = Router();

router.get("/auction-items", getAuctionItems)



export default router;