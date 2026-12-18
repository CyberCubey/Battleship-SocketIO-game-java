import "dotenv/config";
import express from "express";
import { createServer } from "http";
import { Server } from "socket.io";
import { fileURLToPath } from "url";
import path from "path";
import { GameManager } from "./game-manager.js";

const app = express();
const httpServer = createServer(app);
const port = Number(process.env.PORT) || 4000;
const projectRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  ".."
);

const io = new Server(httpServer, {
  cors: {
    origin: process.env.CORS_ORIGIN || true,
  },
});

io.use((socket, next) => {
  socket.data.playerId = socket.id;
  next();
});

io.on("connection", (socket) => {
  socket.on("chat", (message) => {
    if (typeof message !== "string") return;

    const gameRoom = [...socket.rooms].find((room) => room !== socket.id);
    if (gameRoom) io.to(gameRoom).emit("chat", message);
  });
});

new GameManager(io);

app.use(express.static(projectRoot));

httpServer.listen(port, () => {
  console.log(`on http://localhost:${port}`);
});