import dotenv from "dotenv";
dotenv.config({ path: require("path").resolve(__dirname, "..", ".env") });

import http from "http";
import express from "express";
import expressWs from "express-ws";
import { getEnv } from "./env";
import { logger } from "./logger";
import { app, setupWebSocket } from "./server";

const serverApp = express();
expressWs(serverApp);

setupWebSocket(serverApp);

serverApp.use(app);

const env = getEnv();
const port = env.PORT;

const server = http.createServer(serverApp);

server.listen(port, () => {
  logger.info(`Voice bridge service started`, {
    port,
    mode: env.LIVE_DEMO_MODE === "true" ? "live_demo" : "standard",
    healthEndpoint: `http://localhost:${port}/health`,
  });
});

process.on("SIGTERM", () => {
  logger.info("SIGTERM received, shutting down");
  server.close(() => process.exit(0));
});

process.on("SIGINT", () => {
  logger.info("SIGINT received, shutting down");
  server.close(() => process.exit(0));
});
