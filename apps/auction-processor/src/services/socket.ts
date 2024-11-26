import {Server} from 'socket.io';
import {redisPub, redisSub} from "../config/redis";

require('dotenv').config();





class SocketService{
    private _io: Server;
    constructor(){
        console.log('Init Socket Server');
        this._io = new Server({
            cors:{
            allowedHeaders:['*'],
            origin: '*'
        }});

        redisSub.subscribe("MESSAGES");

    }

    public initListeners(){
        const io = this.io;
        console.log('Initialize socket listener');
        io.on('connect',socket =>{
            console.log('New Socket Connected', socket.id);
            socket.on('event:message', async ({message}:{message: string})=>{
                console.log('New Message Rec.',message);


                //Publish this to redis 
                //channel- MESSAGES
                await redisPub.publish('MESSAGES',JSON.stringify({message}))

            });

            redisSub.on('message',(channel, message)=> {
                console.log('SUB RUNNING',channel,message);
                if(channel === 'MESSAGES'){
                    io.emit('message',{message});
                }
            })

           

        } );
    }

    get io(){
        return this._io;
    }
}

export default SocketService;