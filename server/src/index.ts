import express from "express";
import cors from "cors";
import http from "http";
import { Server } from "socket.io";
import { createGamesRouter } from "./routes/games";

const PORT = process.env.PORT ? Number(process.env.PORT) : 4000;
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || "http://localhost:5173";

const app = express();
app.use(cors({ origin: CLIENT_ORIGIN }));
app.use(express.json());

const httpServer = http.createServer(app);
const io = new Server(httpServer, {
  cors: { origin: CLIENT_ORIGIN },
});

// クライアントは接続後 socket.emit("join", gameId) でルームに入る。
// 以後、そのゲームに関するすべての更新が state:update イベントで届く。
io.on("connection", (socket) => {
  socket.on("join", (gameId: string) => {
    if (typeof gameId === "string") socket.join(gameId);
  });
  socket.on("leave", (gameId: string) => {
    if (typeof gameId === "string") socket.leave(gameId);
  });
});

app.get("/api/health", (_req, res) => res.json({ ok: true }));
app.use("/api", createGamesRouter(io));

httpServer.listen(PORT, () => {
  console.log(`server listening on :${PORT}`);
});
