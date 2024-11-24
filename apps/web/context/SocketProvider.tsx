'use client'

import React, { useCallback, useContext, useEffect, useState } from "react"
import {io,Socket} from 'socket.io-client';
interface SocketProviderProps {
    children?: React.ReactNode;
}

interface ISocketContext {
    placeBid: () => any;
    joinRoom:(roomId:string)=>any;
    message:string[];
}

const SocketContext = React.createContext<ISocketContext|null>(null);


export const useSocket = ()=>{
    const state = useContext(SocketContext);
    if(!state) throw new Error('state is undefined');

    return state;
}

export const SocketProvider:React.FC<SocketProviderProps> = ({children})=>{

    const [socket,setSocket] = useState<Socket>();

    const [message,setMessage] =useState<string[]>([]);

    const placeBid:ISocketContext['placeBid'] = useCallback(()=>{
        console.log('placeBid triggered');
        if(socket){
            socket.emit('PLACE_BID','CLIENT_ID_HERE');
            // socket.emit('event:message',{message:msg});
        }
    },[socket]);

    const joinRoom:ISocketContext['joinRoom'] = useCallback((roomId:string)=>{
        console.log('Trigger to join RoomId',roomId);
        if(socket){
            socket.emit('joinRoom','ROOM1')
            // socket.emit('event:message',{message:msg});
        }

        

    },[socket]);

    const onMessageRec = useCallback((msg:string)=> {
        console.log('From Server Msg Rec',msg);
    },[]);

    useEffect(()=>{
        const _socket = io('http://localhost:8000');
        

        // _socket.on('message',onMessageRec);
        _socket.on('UPDATE', (message) => {
            console.log(`UPDATE received in room-1`, message);

            setMessage((prevMessages:any) => [...prevMessages, message]);
        
            console.log('updated messages',message);
        });
       
        setSocket(_socket);
        return ()=>{
            _socket.disconnect();
            _socket.off('message');
            setSocket(undefined);
        }
    },[]);

    return (
        <SocketContext.Provider value={{placeBid,joinRoom,message}}>
            {children}
        </SocketContext.Provider>
    )
}