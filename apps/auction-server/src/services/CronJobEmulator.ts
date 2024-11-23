import { auctionCache, auctionListings, currentAuctionMeta } from "../cache";
import { RedisCacheService } from "./RedisCacheService";

class CronJobEmulator{
    private redisCacheService;
    constructor(){
        this.redisCacheService = new RedisCacheService();
    }

    public async  setAuctionDataForDay(){
        try{
        await this.redisCacheService.set('auctionData',auctionCache);
        await this.redisCacheService.set('auctionListings',auctionListings);

        await this.redisCacheService.set('currentAuctionMeta',currentAuctionMeta);

        return true;
    }
    catch(err){
        console.error(err);
        return false;
    }
    }

}

export default CronJobEmulator;