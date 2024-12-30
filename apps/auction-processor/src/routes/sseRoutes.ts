import { Router } from "express";
import SSEService from "../services/socket";

const router = Router();

router.get("/", (req, res) => {
    const { id } = req.query;
    if (!id) {
        res.status(400).send("Client ID is required");
        return;
    }

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");

    // Send initial event to the client
    res.write('data: Welcome to Server-Sent Events\n\n');

    // Simulate updates (you can replace this with your own logic)
    setInterval(() => {
        const eventData = `data: ${new Date().toLocaleTimeString()}\n\n`;
        res.write(eventData);
    }, 1000);

    // SSEService.addClient(id as string, res);
    //
    // req.on("close", () => {
    //     SSEService.removeClient(id as string);
    // });
});

export default router;