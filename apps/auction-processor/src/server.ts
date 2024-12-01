import http from "http";
import app from "./app";
import CronJobEmulator from "./services/CronJobEmulator";
import {AuctionEngine} from "./services/AuctionEngine";
import {logger} from "./services/Logger";
import router from "./routes/auctionRoute";
import { Request, Response } from "express";


const server = http.createServer(app);

async function init(){
    console.log('start')
    // const socketService = new SocketService();


    const cronjobEmulator = new CronJobEmulator();
    let status = await cronjobEmulator.setAuctionDataForDay();
    if(status){
        const auctionService = new AuctionEngine();
        await auctionService.startAuctionInRoom("674852b954a42cb28b7bf730","ROOM_1");
    }
    logger.info('updated to redisss',status);

    server.listen(process.env.PORT,()=>{
        logger.info('HTTP Server started at PORT',process.env.PORT);
    });

    // socketService.initListeners();
}

// router.get('/start', async (req: Request, res: Response) => {
//     try {
//         // Call the init function which starts the auction
//         await init();

//         // Respond to the client that the auction has started
//         res.status(200).json({
//             message: "Auction started successfully."
//         });
//     } catch (error) {
//         // Handle any errors and send a proper response
//         res.status(500).json({
//             message: "Failed to start auction",
//             error: "error"
//         });
//     }
// });



init().then(()=>{
    logger.info(`Server is running on port ${process.env.PORT}`);
}).catch(err=>{
    logger.error(err);
});


process.on('SIGINT', () => {
    server.close(() => {
        logger.info('Server shutting down...');
        process.exit(0);
    });
});