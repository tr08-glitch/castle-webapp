import { GameState, PLAYER_COLORS, Player, createInitialState } from "./gameLogic";

export interface LobbySeat {
  seatIndex: number;
  name: string;
  isAI: boolean;
  aiLevel: number; // 1〜10。人間の席では無視される
}

export interface LobbyState {
  phase: "lobby";
  seats: LobbySeat[];
}

export type StoredState = LobbyState | GameState;

export function isLobby(s: StoredState): s is LobbyState {
  return (s as any).phase === "lobby";
}

export function makeLobby(hostName: string): LobbyState {
  return { phase: "lobby", seats: [{ seatIndex: 0, name: hostName, isAI: false, aiLevel: 5 }] };
}

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // 混同しやすい文字は除外
export function generateRoomCode(): string {
  let out = "";
  for (let i = 0; i < 5; i++) out += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  return out;
}

export function startGameFromLobby(lobby: LobbyState): GameState {
  const players: Player[] = lobby.seats.map((s, i) => ({
    id: s.seatIndex,
    name: s.name,
    isAI: s.isAI,
    aiLevel: clampLevel(s.aiLevel),
    color: PLAYER_COLORS[i % PLAYER_COLORS.length],
    alive: true,
  }));
  return createInitialState(players);
}

function clampLevel(n: number | undefined): number {
  const v = Math.round(n ?? 5);
  return Math.max(1, Math.min(10, v));
}
