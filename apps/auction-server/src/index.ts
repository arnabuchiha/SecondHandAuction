import http from "http";
import SocketService from "./services/socket";
import AuctionService from "./services/AuctionService";
import CronJobEmulator from "./services/CronJobEmulator";
require('dotenv').config();
async function init(){
    console.log('start')
    // const socketService = new SocketService();
    

    const cronjobEmulator = new CronJobEmulator();
    let status = await cronjobEmulator.setAuctionDataForDay();
    if(status){
        const auctionService = new AuctionService();
        await auctionService.globalAuctionConfig();
        await auctionService.startMainAuction();
    }
    console.log('updated to redisss',status);



    const httpServer = http.createServer();
    const PORT = process.env.PORT? process.env.PORT: 8001;

    // socketService.io.attach(httpServer);

    httpServer.listen(PORT,()=>{
        console.log('HTTP Server started at PORT',PORT);
    });

    // socketService.initListeners();
}

init();