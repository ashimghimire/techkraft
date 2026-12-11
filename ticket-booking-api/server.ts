import "dotenv/config";
import { createServer } from "node:http";
import { Server } from "socket.io";
import app from "./app";
import { initializeDatabase } from "./src/db";
import { initializeRedis } from "./src/redis";
import {
  attachSeatSocketServer,
  startSeatHoldExpiration,
} from "./src/realtime/seats";

const port = Number(process.env.PORT ?? 5000);
const httpServer = createServer(app);
const allowedOrigins = (process.env.CLIENT_ORIGIN ?? "http://localhost:3000")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);
const io = new Server(httpServer, {
  cors: {
    origin: allowedOrigins,
    methods: ["GET", "POST"],
  },
});

attachSeatSocketServer(io);

async function startServer(): Promise<void> {
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
    throw new Error("JWT_SECRET must be configured with at least 32 characters.");
  }
  await initializeDatabase();
  await initializeRedis();
  startSeatHoldExpiration();
  httpServer.listen(port, () => {
    console.log(`Ticket booking API listening on port ${port}.`);
  });
}

startServer().catch((error: unknown) => {
  console.error("Unable to start the API:", error);
  io.close();
  process.exitCode = 1;
});
