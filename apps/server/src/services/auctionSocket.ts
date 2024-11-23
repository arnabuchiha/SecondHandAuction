// import {Server} from 'socket.io';
// import {  auctionCache, AuctionListings, pub, sub } from '../cache';
// import { RedisCacheEmulator } from './RedisCacheEmulator';
// import { AuctionCache, Listing } from './interfaceTypes';


// const priceIntervalsUpdateInstances:any = {};
// const timerIntervalsUpdateInstances:any = {};

// //
// const redisCache = new RedisCacheEmulator({
//     auctionCache,
//     AuctionListings,
//   });

// class SocketService{
//     private _io: Server;
//     constructor(){
//         console.log('Init Socket Server');
//         this._io = new Server({
//             cors:{
//             allowedHeaders:['*'],
//             origin: '*'
//         }});

//         sub.subscribe("MESSAGES");

//     }



//     public endCurrentProductAuction(roomId:string){

//         //cleanup here !!!
        
//         clearInterval(priceIntervalsUpdateInstances[roomId]);
//         clearInterval(timerIntervalsUpdateInstances[roomId]);

//     }



//     public startAllBids(){
//         //loop all room and start bidding in each room 
//         for(let i=0;i<6;i++){
            
//             this.startBidding('group-'+i,0);

//         }

//     }
//     public startBidding(roomId:string,index:number){
//         const io = this._io;
//         //use Room Id to get currentActiveAuctionItems
//         let auctionInfo:AuctionCache = redisCache.get('auctionCache');
//         let activeAuctionListing:Listing = redisCache.get('AuctionListings')[index]; 
//         let auctionStartTimeUTC = Number(auctionInfo.startTime); 
//         let auctionEndTimeUTC =  Number(auctionInfo.endTime);
//         let updateInterval = Number(auctionInfo.timer);
//         let currentServerTimeUTC = Date.now();
        
//         let buffer = 200;
        
//         let {
//             listingId,
//             currentPrice,
//             startingPrice,
//             minimumPrice,
//             decrementPrice,
//             quantity,
//             status,

//         } = activeAuctionListing;
//         //use proper listing id
        


//         if(activeAuctionListing){
//             setTimeout(()=>{
//                 io.to(roomId).emit('START_AUCTION',{
//                     listingId,
//                     currentPrice,
//                     startingPrice,
//                     minimumPrice,
//                     decrementPrice,
//                     quantity,
//                     status 
//                 });

                
//                 let priceUpdateCount = 1;
//                 let price_updates = setInterval(()=>{

//                     // let previousPrice = redisCache.get()
//                     priceInfoMemoryCache[listingId]-=decrementPrice;
//                     let updatedPrice = priceInfoMemoryCache[listingId];
//                     priceUpdateCount++;

//                     if(updatedPrice>=minimumPrice){
//                     io.to(roomId).emit('PING',{
//                         listingId,
//                         updatedPrice,
//                         startingPrice,
//                         minimumPrice,
//                         decrementPrice,
//                         quantity,
//                         status 
//                     }
//                     );
//                 }
//                 else{
//                     //end the currentProduct Auction and update Cache states
//                     this.endCurrentProductAuction(roomId);
//                 }
//                 },updateInterval + buffer);


//                 priceIntervalsUpdateInstances[roomId] = price_updates;
    
//                 setTimeout(()=>{
//                     //for closure!
                    
//                     if(activeAuctionListing.status=='YET_TO_BE_SOLD'){
//                         //mark the item as UNSOLD in DB
//                         io.to(roomId).emit('AUCTION_OVER_UNSOLD_ITEM',{});
//                         this.endCurrentProductAuction(roomId);
//                     }
//                 },auctionEndTimeUTC - currentServerTimeUTC)


//             },auctionStartTimeUTC - currentServerTimeUTC);

//         }
//     }

    

//     public initListeners(){
//         const io = this.io;

//         console.log('Initialize socket listener');
        
//         io.on('connect',socket =>{
//             console.log('New Socket Connected', socket.id);
//             // const roomId:string =  this.computeUserIdFromHeaders(socket.handshake.headers);
//             const roomId:string = 'Room1';
            


//             socket.join(roomId);

//             const currentAuctionState:AuctionCache = redisCache.get('auctionCache') // Fetch current state.
//             const currentListingState:Listing = redisCache.get('AuctionListing')[index];

//             if (currentAuctionState) {
//                 // Send current auction state to the new client.
//                 socket.emit('AUCTION_SYNC', {
//                     status: currentAuctionState.status,
//                     listingId: currentAuctionState.listingId,
//                     currentPrice: currentAuctionState.currentPrice,
//                     timeRemaining: currentAuctionState.endTime - Date.now(),
//                 });
//             } else {
//                 // No active auction in this room.
//                 socket.emit('NO_ACTIVE_AUCTION', { message: 'No auction is currently active in this room.' });
//             }

//             socket.on('PLACE_ORDER ', data => {

//                 let roomID = data.roomId;
//                 if(currentActiveItem.status=='YET_TO_BE_SOLD'){
//                     currentActiveItem.status ='SOLD';
//                     /*notify all the users that the item is sold 
//                      and congrats to the user who bought it 
//                     NEED TO DISCUSS WHAT TO DO ON ORDER SUCCESS
//                      */
//                 socket.emit('CONGRATS_BUY_SUCCESS',{message:'BUY SUCCESS',orderId:''});
//                 socket.broadcast.emit('ALREADY_SOLD',{message:'ALREADY SOLD TO SOMEONE',orderId:''});
//                 this.endCurrentProductAuction(roomID);
                    
//                 //place the next item in currentActiveItem for the given Room-ID



//                 }

                
//            });

            


//             socket.on('event:message', async ({message}:{message: string})=>{
//                 console.log('New Message Rec.',message);


//                 //Publish this to redis 
//                 //channel- MESSAGES
//                 await pub.publish('MESSAGES',JSON.stringify({message}))

//             });

//             sub.on('message',(channel, message)=> {
//                 console.log('SUB RUNNING',channel,message);
//                 if(channel === 'MESSAGES'){
//                     io.emit('message',{message});
//                 }
//             })

           

//         } );
//     }

//     get io(){
//         return this._io;
//     }
// }

// export default SocketService;