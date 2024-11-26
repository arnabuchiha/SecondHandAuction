import http from "http";
import app from "./app";
import CronJobEmulator from "./services/CronJobEmulator";
import AuctionService from "./services/AuctionService";

const server = http.createServer(app);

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

    server.listen(process.env.PORT,()=>{
        console.log('HTTP Server started at PORT',process.env.PORT);
    });

    // socketService.initListeners();
}


init().then(()=>{
    console.log(`Server is running on port ${process.env.PORT}`);
}).catch(err=>{
    console.log(err);
});


process.on('SIGINT', () => {
    server.close(() => {
        console.log('Server shutting down...');
        process.exit(0);
    });
});