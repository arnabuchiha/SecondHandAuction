'use client'
import { useState } from 'react';
import { useSocket } from '../context/SocketProvider';
import classes from './page.module.css';
export default function Page(){

  const{placeBid,joinRoom,message} = useSocket();

  // const [message,setMessage] = useState('');





  return (
    <div style={{ padding: '20px', fontFamily: 'Arial, sans-serif' }}>
      <button onClick={e=> joinRoom('ROOM1')} className={classes['chat-btn']}>Join Room</button>
      <button onClick={e=> placeBid()} className={classes['chat-btn']}>Place Bid</button>

        <h1>WebSocket Messages</h1>
        <div
            style={{
                border: '1px solid #ccc',
                padding: '10px',
                maxHeight: '300px',
                overflowY: 'auto',
            }}
        >
            {message.length > 0 ? (
                message.map((msg, index) => (
                    <div
                        key={index}
                        style={{
                            marginBottom: '10px',
                            padding: '5px',
                            background: '#f9f9f9',
                            borderRadius: '4px',
                            boxShadow: '0 1px 2px rgba(0,0,0,0.1)',
                        }}
                    >
                        {msg}
                    </div>
                ))
            ) : (
                <p>No messages received yet.</p>
            )}
        </div>
    </div>
);
}



// {"activeIndex":0,"maxIndex":2,"listingId":"6700350054b54dc3e9eb490d","timeStamp":1732444879618,"price":192,"decrementPrice":8,"minimumPrice":160}