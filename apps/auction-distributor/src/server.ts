import http from "http";
import app from "./app";
import SSEService from "./services/SSEService";
import SocketService from "./services/socket";

const server = http.createServer(app);

async function init(){
    console.log('start')
    const socketService = new SocketService();

    socketService.io.attach(server);

    server.listen(process.env.PORT,()=>{
        console.log(`Server is running on port ${process.env.PORT}`);

    });

    socketService.initListeners();
}

init().then(()=>{
    console.log(`Server is running on port ${process.env.PORT}`);
}).catch(err=>{
    console.log(err);
});


process.on('SIGINT', () => {
    server.close(() => {
        console.log('Server shutting down...');
        process.exit(0);
    });
});