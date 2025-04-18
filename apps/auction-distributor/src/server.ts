import http from "http";
import app from "./app";
import SSEService from "./services/SSEService";
import SocketService from "./services/socket";
import { logger } from "./services/Logger";

const server = http.createServer(app);

async function init() {
  logger.info("start");
  const socketService = new SocketService();

  socketService.io.attach(server);

  server.listen(process.env.PORT, () => {
    logger.info(`Server is running on port ${process.env.PORT}`);
  });

  socketService.initListeners();
}

init()
  .then(() => {
    logger.info(`Server is running on port ${process.env.PORT}`);
  })
  .catch((err) => {
    logger.error(err);
  });
