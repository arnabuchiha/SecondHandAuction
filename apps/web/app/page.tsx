'use client'
import { useState } from 'react';
import { useSocket } from '../context/SocketProvider';
import classes from './page.module.css';
export default function Page(){

  const{sendMessage} = useSocket();

  const [message,setMessage] = useState('');


  return (
    <div>
      <div>
        <h1>All Messages will Appear Here</h1>
      </div>
      <div>
        <input onChange={e=> setMessage(e.target.value)} type="text" placeholder="msg..." className={classes['chat-input']} />
        <button onClick={e=> sendMessage(message)} className={classes['chat-btn']}>Send</button>
      </div>
    </div>
  )
}