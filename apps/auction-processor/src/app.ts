import express from "express";
import cors from "cors";
import sseRoutes from "./routes/sseRoutes";
import auctionRoute from "./routes/auctionRoute";

const app = express();

app.use(cors());
app.use(express.json());
app.use(express.static("public"));

app.use("/sse", sseRoutes);
app.use("/auction",auctionRoute)

export default app;