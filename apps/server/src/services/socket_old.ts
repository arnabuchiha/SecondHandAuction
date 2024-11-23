import {Server} from 'socket.io';
import Redis from 'ioredis';

const sub = new Redis(
    {
        host:'valkey-b1d14c3-ananychitranshi0701-6aa5.e.aivencloud.com',
        port:19796,
        username:'default',
        password:'AVNS_JlTDT3ZLDPLzveYRo-D'
    }
);
const pub = new Redis(
    {
        host:'valkey-b1d14c3-ananychitranshi0701-6aa5.e.aivencloud.com',
        port:19796,
        username:'default',
        password:'AVNS_JlTDT3ZLDPLzveYRo-D'
    }
);

const cacheMap = {
group1:[
    {pName:"abcd", pId:123, startTime:1098979871},
    {pName:"xoxoxo", pId:124, startTime:1098979873},
    {pName:"p3", pId:126, startTime:10989798756},
    {pName:"p4", pId:128, startTime:10989798719}
],
group2:[],
group3:[]
}


class SocketService{
    private _io: Server;
    constructor(){
        console.log('Init Socket Server');
        this._io = new Server({
            cors:{
            allowedHeaders:['*'],
            origin: '*'
        }});

        sub.subscribe("MESSAGES");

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
                await pub.publish('MESSAGES',JSON.stringify({message}))

            });

            sub.on('message',(channel, message)=> {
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