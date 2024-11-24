import {Server} from 'socket.io';
import Redis from 'ioredis';
require('dotenv').config();

const redisURI = `redis://${process.env.REDIS_USERNAME}:
${process.env.REDIS_PASSWORD}@${process.env.REDIS_HOST}:
${process.env.REDIS_PORT}`;


const sub = new Redis(redisURI);
const pub = new Redis(redisURI);



class SocketService{
    private _io: Server;
    constructor(){
        console.log('Init Socket Server');
        this._io = new Server({
            cors:{
            allowedHeaders:['*'],
            origin: '*'
        }});

        sub.psubscribe('*', (err, count) => {
            if (err) {
              console.error('Error subscribing to events:', err);
              return;
            }
            console.log(`Subscribed to ${count} channel(s).`);
          });

    }

    public initListeners(){
        const io = this.io;
        console.log('Initialize socket listener');


        sub.on('pmessage', (pattern, channel, message) => {
            console.log(`Received message from channel: ${channel}`);
            console.log(`Message: ${message}`);
            console.log(`Pattern: ${pattern}`);
        
            // Extract RoomID from the channel (assuming format RoomID|Topic)
            const [roomID,topic] = channel.split('|');
            
            if (roomID) {
                console.log(`Broadcasting to room: ${'ROOM1'}-${topic}-${message}`);
                this.io.to('ROOM1').emit('UPDATE', message); // Emit message to the specific room
            } else {
                console.warn(`Invalid channel format, unable to extract roomID: ${channel}`);
            }
        });


        io.on('connect', (socket:any) => {
            console.log('New Socket Connected', socket.id);
        
            socket.on('joinRoom', (roomID:string) => {
                console.log(`Socket ${socket.id} joining room: ${roomID}`);
                socket.join('ROOM1'); // Adds the client to the specified room
            });

            socket.on('PLACE_BID',async(clientId:string)=>{

                console.log(`Socket ${socket.id} PLACING BID room`);
                await pub.publish('PLACE_BID', JSON.stringify({ winnerId:clientId }));

            })
        
            socket.on('event:message', async ({ message }: { message: string }) => {
                console.log('New Message Rec.', message);
        
                // Publish this to Redis channel - MESSAGES
                await pub.publish('MESSAGES', JSON.stringify({ message }));
            });
        });

           

           

      
    }

    get io(){
        return this._io;
    }
}

export default SocketService;