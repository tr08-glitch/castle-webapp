import { Router } from "express";
import { randomUUID } from "crypto";
import type { Server as SocketServer } from "socket.io";
import { prisma } from "../db";
import {
  ActionError,
  AutoMode,
  ChatMessage,
  GameState,
  addChatMessage,
  dismissOfficial,
  endTurn,
  giftOfficial,
  hireOfficial,
  queueAction,
  resetToLobbyPlayers,
  respondTrade,
  retreatBattle,
  runAiCastles,
  setCastleAutoMode,
  surrenderPlayer,
} from "../gameLogic";
import { LobbyState, StoredState, generateRoomCode, isLobby, makeLobby, startGameFromLobby } from "../types";

export function createGamesRouter(io: SocketServer) {
  const router = Router();

  function broadcast(gameId: string, state: StoredState, extraLogs: string[] = []) {
    io.to(gameId).emit("state:update", { state, logs: extraLogs });
  }

  /** AIの手番を、次に人間の手番が来るかゲームが終わるまで自動で進める */
  function advanceThroughAi(gameId: string, state: GameState, logsAcc: string[]) {
    let guard = 0;
    while (state.phase === "playing" && guard < 50) {
      const current = state.players[state.activeIdx];
      if (!current || !current.isAI) break;
      state = runAiCastles(state, current.id);
      const result = endTurn(state);
      state = result.state;
      logsAcc.push(...result.logs);
      guard++;
    }
    return state;
  }

  async function loadGame(id: string) {
    const game = await prisma.game.findUnique({ where: { id } });
    if (!game) throw new ActionError("ゲームが見つかりません");
    return game;
  }

  async function requireSession(token: string, gameId: string) {
    const session = await prisma.playerSession.findUnique({ where: { token } });
    if (!session || session.gameId !== gameId) throw new ActionError("認証に失敗しました(トークンが無効です)");
    return session;
  }

  /* ---------- ロビー作成 ---------- */
  router.post("/games", async (req, res) => {
    try {
      const hostName = String(req.body?.hostName || "プレイヤー1").slice(0, 20);
      let code = generateRoomCode();
      for (let i = 0; i < 5; i++) {
        const exists = await prisma.game.findUnique({ where: { code } });
        if (!exists) break;
        code = generateRoomCode();
      }
      const token = randomUUID();
      const game = await prisma.game.create({
        data: {
          code,
          status: "lobby",
          state: makeLobby(hostName) as any,
          sessions: { create: [{ seatIndex: 0, name: hostName, token, isHost: true }] },
        },
      });
      res.json({ gameId: game.id, code: game.code, token, seatIndex: 0 });
    } catch (e: any) {
      res.status(400).json({ error: e.message || "作成に失敗しました" });
    }
  });

  /* ---------- ロビーに参加 ---------- */
  router.post("/games/by-code/:code/join", async (req, res) => {
    try {
      const code = String(req.params.code).toUpperCase();
      const name = String(req.body?.name || "プレイヤー").slice(0, 20);
      const game = await prisma.game.findUnique({ where: { code } });
      if (!game) throw new ActionError("ルームコードが見つかりません");
      if (game.status !== "lobby") throw new ActionError("このゲームはすでに開始されています");
      const lobby = game.state as unknown as LobbyState;
      if (lobby.seats.length >= 4) throw new ActionError("満員です(最大4人)");

      const seatIndex = lobby.seats.length;
      const token = randomUUID();
      const newLobby: LobbyState = { ...lobby, seats: [...lobby.seats, { seatIndex, name, isAI: false, aiLevel: 5 }] };
      await prisma.$transaction([
        prisma.game.update({ where: { id: game.id }, data: { state: newLobby as any } }),
        prisma.playerSession.create({ data: { gameId: game.id, seatIndex, name, token, isHost: false } }),
      ]);
      broadcast(game.id, newLobby);
      res.json({ gameId: game.id, token, seatIndex });
    } catch (e: any) {
      res.status(400).json({ error: e.message || "参加に失敗しました" });
    }
  });

  /* ---------- AI席を追加(ホストのみ) ---------- */
  router.post("/games/:id/add-ai", async (req, res) => {
    try {
      const game = await loadGame(req.params.id);
      const session = await requireSession(String(req.body?.token), game.id);
      if (!session.isHost) throw new ActionError("ホストのみ実行できます");
      if (game.status !== "lobby") throw new ActionError("すでに開始されています");
      const lobby = game.state as unknown as LobbyState;
      if (lobby.seats.length >= 4) throw new ActionError("満員です(最大4人)");
      const seatIndex = lobby.seats.length;
      const newLobby: LobbyState = { ...lobby, seats: [...lobby.seats, { seatIndex, name: `AI ${seatIndex + 1}`, isAI: true, aiLevel: 5 }] };
      await prisma.game.update({ where: { id: game.id }, data: { state: newLobby as any } });
      broadcast(game.id, newLobby);
      res.json({ ok: true });
    } catch (e: any) {
      res.status(400).json({ error: e.message || "追加に失敗しました" });
    }
  });

  /* ---------- AIのレベルを変更(1〜10、ホストのみ) ---------- */
  router.post("/games/:id/set-ai-level", async (req, res) => {
    try {
      const game = await loadGame(req.params.id);
      const session = await requireSession(String(req.body?.token), game.id);
      if (!session.isHost) throw new ActionError("ホストのみ実行できます");
      if (game.status !== "lobby") throw new ActionError("すでに開始されています");
      const lobby = game.state as unknown as LobbyState;
      const targetSeat = Number(req.body?.seatIndex);
      const level = Math.max(1, Math.min(10, Math.round(Number(req.body?.level))));
      const seat = lobby.seats.find((s) => s.seatIndex === targetSeat);
      if (!seat || !seat.isAI) throw new ActionError("対象のAI席が見つかりません");
      const newLobby: LobbyState = {
        ...lobby,
        seats: lobby.seats.map((s) => (s.seatIndex === targetSeat ? { ...s, aiLevel: level } : s)),
      };
      await prisma.game.update({ where: { id: game.id }, data: { state: newLobby as any } });
      broadcast(game.id, newLobby);
      res.json({ ok: true });
    } catch (e: any) {
      res.status(400).json({ error: e.message || "変更に失敗しました" });
    }
  });

  /* ---------- ゲーム開始(ホストのみ) ---------- */
  router.post("/games/:id/start", async (req, res) => {
    try {
      const game = await loadGame(req.params.id);
      const session = await requireSession(String(req.body?.token), game.id);
      if (!session.isHost) throw new ActionError("ホストのみ実行できます");
      if (game.status !== "lobby") throw new ActionError("すでに開始されています");
      const lobby = game.state as unknown as LobbyState;
      if (lobby.seats.length < 2) throw new ActionError("2人以上必要です");

      let state = startGameFromLobby(lobby);
      const logs: string[] = [];
      state = advanceThroughAi(game.id, state, logs);
      await prisma.game.update({ where: { id: game.id }, data: { status: "playing", state: state as any } });
      broadcast(game.id, state, logs);
      res.json({ ok: true });
    } catch (e: any) {
      res.status(400).json({ error: e.message || "開始に失敗しました" });
    }
  });

  /* ---------- 現在の状態を取得 ---------- */
  router.get("/games/:id", async (req, res) => {
    try {
      const game = await loadGame(req.params.id);
      res.json({ status: game.status, code: game.code, state: game.state });
    } catch (e: any) {
      res.status(404).json({ error: e.message || "見つかりません" });
    }
  });

  /* ---------- 行動の実行 ---------- */
  router.post("/games/:id/action", async (req, res) => {
    try {
      const game = await loadGame(req.params.id);
      const session = await requireSession(String(req.body?.token), game.id);
      if (game.status !== "playing") throw new ActionError("ゲーム中ではありません");
      let state = game.state as unknown as GameState;

      const current = state.players[state.activeIdx];
      if (!current || current.id !== session.seatIndex) throw new ActionError("あなたの手番ではありません");
      const castle = state.castles.find((c) => c.id === Number(req.body.castleId));
      if (!castle || castle.ownerId !== session.seatIndex) throw new ActionError("自分の城でのみ行動できます");

      const result = queueAction(state, castle.id, String(req.body.action), req.body.params || {});
      state = result.state;
      await prisma.game.update({ where: { id: game.id }, data: { state: state as any } });
      broadcast(game.id, state, [result.log]);
      res.json({ ok: true });
    } catch (e: any) {
      res.status(400).json({ error: e.message || "行動の実行に失敗しました" });
    }
  });

  /* ---------- ターン終了 ---------- */
  router.post("/games/:id/end-turn", async (req, res) => {
    try {
      const game = await loadGame(req.params.id);
      const session = await requireSession(String(req.body?.token), game.id);
      if (game.status !== "playing") throw new ActionError("ゲーム中ではありません");
      let state = game.state as unknown as GameState;
      const current = state.players[state.activeIdx];
      if (!current || current.id !== session.seatIndex) throw new ActionError("あなたの手番ではありません");

      const result = endTurn(state);
      state = result.state;
      const logs = [...result.logs];
      state = advanceThroughAi(game.id, state, logs);

      const newStatus = state.phase === "gameover" ? "gameover" : "playing";
      await prisma.game.update({ where: { id: game.id }, data: { state: state as any, status: newStatus } });
      broadcast(game.id, state, logs);
      res.json({ ok: true });
    } catch (e: any) {
      res.status(400).json({ error: e.message || "ターン終了に失敗しました" });
    }
  });

  /* ---------- 役人: 雇用決定(候補から選ぶ/見送る) ---------- */
  router.post("/games/:id/official/hire", async (req, res) => {
    try {
      const game = await loadGame(req.params.id);
      const session = await requireSession(String(req.body?.token), game.id);
      let state = game.state as unknown as GameState;
      const castle = state.castles.find((c) => c.id === Number(req.body.castleId));
      if (!castle || castle.ownerId !== session.seatIndex) throw new ActionError("自分の城でのみ実行できます");
      state = hireOfficial(state, castle.id, req.body.officialId ? String(req.body.officialId) : null);
      await prisma.game.update({ where: { id: game.id }, data: { state: state as any } });
      broadcast(game.id, state);
      res.json({ ok: true });
    } catch (e: any) {
      res.status(400).json({ error: e.message || "処理に失敗しました" });
    }
  });

  /* ---------- 役人: 解雇 ---------- */
  router.post("/games/:id/official/dismiss", async (req, res) => {
    try {
      const game = await loadGame(req.params.id);
      const session = await requireSession(String(req.body?.token), game.id);
      let state = game.state as unknown as GameState;
      const castle = state.castles.find((c) => c.id === Number(req.body.castleId));
      if (!castle || castle.ownerId !== session.seatIndex) throw new ActionError("自分の城でのみ実行できます");
      state = dismissOfficial(state, castle.id, String(req.body.officialId));
      await prisma.game.update({ where: { id: game.id }, data: { state: state as any } });
      broadcast(game.id, state);
      res.json({ ok: true });
    } catch (e: any) {
      res.status(400).json({ error: e.message || "処理に失敗しました" });
    }
  });

  /* ---------- 役人: 贈り物 ---------- */
  router.post("/games/:id/official/gift", async (req, res) => {
    try {
      const game = await loadGame(req.params.id);
      const session = await requireSession(String(req.body?.token), game.id);
      let state = game.state as unknown as GameState;
      const castle = state.castles.find((c) => c.id === Number(req.body.castleId));
      if (!castle || castle.ownerId !== session.seatIndex) throw new ActionError("自分の城でのみ実行できます");
      const result = giftOfficial(state, castle.id, String(req.body.officialId), Number(req.body.amount));
      state = result.state;
      await prisma.game.update({ where: { id: game.id }, data: { state: state as any } });
      broadcast(game.id, state, [result.log]);
      res.json({ ok: true });
    } catch (e: any) {
      res.status(400).json({ error: e.message || "処理に失敗しました" });
    }
  });

  /* ---------- 城のオート運営モード設定 ---------- */
  router.post("/games/:id/castle/auto", async (req, res) => {
    try {
      const game = await loadGame(req.params.id);
      const session = await requireSession(String(req.body?.token), game.id);
      let state = game.state as unknown as GameState;
      const castle = state.castles.find((c) => c.id === Number(req.body.castleId));
      if (!castle || castle.ownerId !== session.seatIndex) throw new ActionError("自分の城でのみ実行できます");
      const validModes: (AutoMode | null)[] = ["balanced", "food", "industry", "military", null];
      const mode = req.body.mode === null || req.body.mode === undefined ? null : req.body.mode;
      if (!validModes.includes(mode)) throw new ActionError("不正なモードです");
      state = setCastleAutoMode(state, castle.id, mode);
      await prisma.game.update({ where: { id: game.id }, data: { state: state as any } });
      broadcast(game.id, state, [mode ? `#${castle.id}をオート運営(${mode})に設定した` : `#${castle.id}のオート運営を解除した`]);
      res.json({ ok: true });
    } catch (e: any) {
      res.status(400).json({ error: e.message || "処理に失敗しました" });
    }
  });

  /* ---------- 戦闘: 退却 ---------- */
  router.post("/games/:id/battle/retreat", async (req, res) => {
    try {
      const game = await loadGame(req.params.id);
      const session = await requireSession(String(req.body?.token), game.id);
      if (game.status !== "playing") throw new ActionError("ゲーム中ではありません");
      let state = game.state as unknown as GameState;
      const battle = state.battles.find((b) => b.id === String(req.body?.battleId));
      if (!battle) throw new ActionError("対象の戦闘が見つかりません");
      const target = state.castles.find((c) => c.id === battle.targetCastleId);

      let side: "attacker" | "defender";
      if (battle.attackerOwnerId === session.seatIndex) side = "attacker";
      else if (target && target.ownerId === session.seatIndex) side = "defender";
      else throw new ActionError("この戦闘の当事者ではありません");

      const result = retreatBattle(state, battle.id, side, req.body?.retreatToCastleId ? Number(req.body.retreatToCastleId) : undefined);
      state = result.state;
      const newStatus = state.phase === "gameover" ? "gameover" : "playing";
      await prisma.game.update({ where: { id: game.id }, data: { state: state as any, status: newStatus } });
      broadcast(game.id, state, [result.log]);
      res.json({ ok: true });
    } catch (e: any) {
      res.status(400).json({ error: e.message || "退却に失敗しました" });
    }
  });

  /* ---------- 外交への応答(承認・条件修正・拒否) ---------- */
  router.post("/games/:id/trade/respond", async (req, res) => {
    try {
      const game = await loadGame(req.params.id);
      const session = await requireSession(String(req.body?.token), game.id);
      if (game.status !== "playing") throw new ActionError("ゲーム中ではありません");
      let state = game.state as unknown as GameState;
      const proposal = state.trades.find((t) => t.id === String(req.body?.proposalId));
      if (!proposal) throw new ActionError("対象の提案が見つかりません");
      if (proposal.toPlayerId !== session.seatIndex) throw new ActionError("この提案の相手ではありません");

      const action = req.body?.action;
      if (action !== "approve" && action !== "reject" && action !== "counter") throw new ActionError("不正な操作です");

      const result = respondTrade(state, proposal.id, action, {
        respondCastleId: req.body?.respondCastleId ? Number(req.body.respondCastleId) : undefined,
        offerResource: req.body?.offerResource,
        offerAmount: req.body?.offerAmount !== undefined ? Number(req.body.offerAmount) : undefined,
        requestResource: req.body?.requestResource,
        requestAmount: req.body?.requestAmount !== undefined ? Number(req.body.requestAmount) : undefined,
      });
      state = result.state;
      await prisma.game.update({ where: { id: game.id }, data: { state: state as any } });
      broadcast(game.id, state, [result.log]);
      res.json({ ok: true });
    } catch (e: any) {
      res.status(400).json({ error: e.message || "応答に失敗しました" });
    }
  });

  /* ---------- 降参 ---------- */
  router.post("/games/:id/surrender", async (req, res) => {
    try {
      const game = await loadGame(req.params.id);
      const session = await requireSession(String(req.body?.token), game.id);
      if (game.status !== "playing") throw new ActionError("ゲーム中ではありません");
      let state = game.state as unknown as GameState;
      const result = surrenderPlayer(state, session.seatIndex);
      state = result.state;
      const newStatus = state.phase === "gameover" ? "gameover" : "playing";
      await prisma.game.update({ where: { id: game.id }, data: { state: state as any, status: newStatus } });
      broadcast(game.id, state, [result.log]);
      res.json({ ok: true });
    } catch (e: any) {
      res.status(400).json({ error: e.message || "降参に失敗しました" });
    }
  });

  /* ---------- リセット(ホストのみ、ロビーに戻す) ---------- */
  router.post("/games/:id/reset", async (req, res) => {
    try {
      const game = await loadGame(req.params.id);
      const session = await requireSession(String(req.body?.token), game.id);
      if (!session.isHost) throw new ActionError("ホストのみ実行できます");
      const state = game.state as unknown as GameState;
      const seats = isLobby(game.state as unknown as StoredState) ? (game.state as unknown as LobbyState).seats : resetToLobbyPlayers(state);
      const newLobby: LobbyState = { phase: "lobby", seats: seats.map((s) => ({ seatIndex: s.seatIndex, name: s.name, isAI: s.isAI, aiLevel: s.aiLevel })) };
      await prisma.game.update({ where: { id: game.id }, data: { status: "lobby", state: newLobby as any } });
      broadcast(game.id, newLobby);
      res.json({ ok: true });
    } catch (e: any) {
      res.status(400).json({ error: e.message || "リセットに失敗しました" });
    }
  });

  /* ---------- チャット ---------- */
  router.post("/games/:id/chat", async (req, res) => {
    try {
      const game = await loadGame(req.params.id);
      const session = await requireSession(String(req.body?.token), game.id);
      if (game.status !== "playing") throw new ActionError("ゲーム中ではありません");
      let state = game.state as unknown as GameState;
      const toSeatIndex = req.body?.toSeatIndex !== undefined && req.body?.toSeatIndex !== null ? Number(req.body.toSeatIndex) : undefined;
      const result = addChatMessage(state, session.seatIndex, session.name, String(req.body?.text || ""), toSeatIndex);
      state = result.state;
      await prisma.game.update({ where: { id: game.id }, data: { state: state as any } });
      io.to(game.id).emit("chat:message", result.message as ChatMessage);
      res.json({ ok: true });
    } catch (e: any) {
      res.status(400).json({ error: e.message || "送信に失敗しました" });
    }
  });

  return router;
}
