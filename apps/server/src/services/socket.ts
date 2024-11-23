import {Server} from 'socket.io';
import Redis from 'ioredis';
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

        // sub.on('message',(channel, message)=> {
        //     console.log('SUB RUNNING',channel,message);
        //     if(channel === 'MESSAGES'){
        //         // io.emit('message',{message});
                
        //     }
        // })

        sub.on('pmessage', (pattern, channel, message) => {
            console.log(`Received message from channel: ${channel}`);
            console.log(`Message: ${message}`);
            console.log(`Pattern: ${pattern}`);
          });


        io.on('connect',socket =>{
            console.log('New Socket Connected', socket.id);
            socket.on('event:message', async ({message}:{message: string})=>{
                console.log('New Message Rec.',message);


                //Publish this to redis 
                //channel- MESSAGES
                await pub.publish('MESSAGES',JSON.stringify({message}))

            });

           

           

        } );
    }

    get io(){
        return this._io;
    }
}

export default SocketService;