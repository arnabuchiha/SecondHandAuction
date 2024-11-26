import { Request, Response } from "express";
import {redisPub, redisSub} from "../config/redis";
// import { pubSubClient } from "../config/redis";

class SSEService {
    private clients: Map<string, Response> = new Map();

    addClient(id: string, res: Response) {
        this.clients.set(id, res);
    }

    removeClient(id: string) {
        this.clients.delete(id);
    }

    sendEvent(id: string, data: any) {
        const client = this.clients.get(id);
        if (client) {
            client.write(`data: ${JSON.stringify(data)}\n\n`);
        }
    }

    subscribeToEvents() {
        redisSub.psubscribe('*', (err, count) => {
            if (err) {
                console.error('Error subscribing to events:', err);
                return;
            }
            console.log(`Subscribed to ${count} channel(s).`);
        });
        redisPub.subscribe("events", (message) => {
            console.log(message);
            // if (message) {
            // const parsedMessage = JSON.parse(message);
            // this.clients.forEach((_, id) => {
            //     this.sendEvent(id, parsedMessage);
            // });
        });
    }
}

export default new SSEService();