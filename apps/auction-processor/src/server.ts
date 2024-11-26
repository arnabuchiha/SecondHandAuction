import http from "http";
import app from "./app";
import CronJobEmulator from "./services/CronJobEmulator";
import AuctionEngine from "./services/AuctionEngine";
import {logger} from "./services/Logger";

const server = http.createServer(app);

async function init(){
    console.log('start')
    // const socketService = new SocketService();


    const cronjobEmulator = new CronJobEmulator();
    let status = await cronjobEmulator.setAuctionDataForDay();
    if(status){
        const auctionService = new AuctionEngine();
        await auctionService.globalAuctionConfig();
        await auctionService.startMainAuction();
    }
    logger.info('updated to redisss',status);

    server.listen(process.env.PORT,()=>{
        logger.info('HTTP Server started at PORT',process.env.PORT);
    });

    // socketService.initListeners();
}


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