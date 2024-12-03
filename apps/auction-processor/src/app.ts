import express, { Application } from "express";
import cors from "cors";
import sseRoutes from "./routes/sseRoutes";
import auctionRoute from "./routes/auctionRoute";

class App {
  public app: Application;

  constructor() {
    this.app = express();
    this.initializeMiddleware();
    this.initializeRoutes();
    this.serveStaticFiles();
  }

  /**
   * Initializes middleware for the application.
   */
  private initializeMiddleware(): void {
    this.app.use(cors());
    this.app.use(express.json());
  }

  /**
   * Sets up routes for the application.
   */
  private initializeRoutes(): void {
    this.app.use("/sse", sseRoutes);
    this.app.use("/auction", auctionRoute);
  }

  /**
   * Configures the app to serve static files.
   */
  private serveStaticFiles(): void {
    this.app.use(express.static("public"));
  }
}

export default new App().app;
