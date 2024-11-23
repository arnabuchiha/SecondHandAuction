import http from "http";
import SocketService from "./services/socket";
async function init(){
    console.log('start')
    const socketService = new SocketService();

    const httpServer = http.createServer();
    const PORT = process.env.PORT? process.env.PORT: 8000;

    socketService.io.attach(httpServer);

    httpServer.listen(PORT,()=>{
        console.log('HTTP Server started at PORT',PORT);
    });

    socketService.initListeners();
}

init();