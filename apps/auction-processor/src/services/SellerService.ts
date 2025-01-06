
  import prisma from "../config/prisma";
  import { logger } from "./Logger";
  
  class SellerService {

    getSellerRating = async (sellerUserId: string) => {
        try{
        const seller =  await prisma.seller.findUnique({
            where:{
                userId:sellerUserId
            }
        });
        if(!seller){
            logger.error('Seller not found')
            return 0;
        }

        return seller.avgRating??0;



        }
        catch(err){
            logger.error('Rating not found')
            return 0;
        }
    
    }

  }
  export default SellerService;
  