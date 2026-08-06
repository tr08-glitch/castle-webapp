export type ResourceType = "food" | "gold" | "pop";

export interface Official {
  id: string;
  type: "civil" | "military";
  star: 1 | 2 | 3 | 4 | 5;
  price: number;
  desc: string;
  effect: any;
  age: number;
  happiness: number;
  name: string;
  lastGiftYear?: number;
}

export interface SoldierGroup {
  id: string;
  level: number;
  count: number;
  xp: number;
}

export interface BanditBoss {
  kind: "statBoost" | "diceCap" | "ignoreOfficials";
  pct?: number;
  desc: string;
}

export interface Castle {
  id: number;
  ownerId: number | null;
  isMain: boolean;
  x: number;
  y: number;
  pop: number;
  food: number;
  gold: number;
  soldiers: SoldierGroup[];
  defBonus: number;
  landDev: number;
  popBonus: number;
  foodBonus: number;
  goldBonus: number;
  officials: Official[];
  edges: number[];
  hireQueue: { readyTurn: number } | null;
  hireCandidates: Official[] | null;
  pendingFoodMod: number;
  pending: { type: string }[];
  alive: boolean;
  centerType?: "bandit" | "vacant";
  banditBoss?: BanditBoss;
  buildQueue?: { ownerId: number; readyTurn: number } | null;
  autoMode?: AutoMode | null;
}

export interface Player {
  id: number;
  name: string;
  isAI: boolean;
  aiLevel: number;
  color: string;
  alive: boolean;
}

export interface Battle {
  id: string;
  attackerOwnerId: number;
  originCastleId: number;
  targetCastleId: number;
  attackerGroups: SoldierGroup[];
  attackerFood: number;
  round: number;
}

export interface ChatMessage {
  id: string;
  seatIndex: number;
  name: string;
  text: string;
  ts: number;
  toSeatIndex?: number;
}

export type TradeResource = "gold" | "food" | "soldiers";

export type AutoMode = "balanced" | "food" | "industry" | "military";
export const AUTO_MODE_LABEL: Record<AutoMode, string> = {
  balanced: "バランスよく",
  food: "食糧生産に力を",
  industry: "産業開発に力を",
  military: "軍事力拡大",
};
export const AUTO_MODE_LIST: AutoMode[] = ["balanced", "food", "industry", "military"];

export interface TradeProposal {
  id: string;
  fromPlayerId: number;
  fromCastleId: number;
  toPlayerId: number;
  offerResource: TradeResource;
  offerAmount: number;
  requestResource: TradeResource;
  requestAmount: number;
}

export interface GameState {
  players: Player[];
  castles: Castle[];
  season: number;
  year: number;
  turnCount: number;
  activeIdx: number;
  ap: Record<number, number>;
  bandits: Record<string, number>;
  landslides: Record<string, boolean>;
  battles: Battle[];
  trades: TradeProposal[];
  chat: ChatMessage[];
  phase: "playing" | "gameover";
  winnerId?: number;
}

export const TRADE_RESOURCE_LABEL: Record<TradeResource, string> = { gold: "金", food: "食料", soldiers: "兵士" };
export const TRADE_RESOURCE_VALUE: Record<TradeResource, number> = { gold: 1, food: 1, soldiers: 10 };
export function recommendedAmount(fromResource: TradeResource, fromAmount: number, toResource: TradeResource) {
  const value = fromAmount * TRADE_RESOURCE_VALUE[fromResource];
  return Math.max(1, Math.round(value / TRADE_RESOURCE_VALUE[toResource]));
}

export interface LobbySeat {
  seatIndex: number;
  name: string;
  isAI: boolean;
  aiLevel: number;
}
export interface LobbyState {
  phase: "lobby";
  seats: LobbySeat[];
}

export type StoredState = LobbyState | GameState;
export function isLobby(s: StoredState): s is LobbyState {
  return (s as any).phase === "lobby";
}

export const SEASON_NAMES = ["春", "夏", "秋", "冬"];
export const SEASON_COLORS = ["#e8b4bc", "#7fb3a3", "#d99a4e", "#8fa6c9"];
export const PLAYER_COLORS = ["#c0392b", "#2874a6", "#1e8449", "#7d3c98"];

export const ACTION_LIST = [
  { key: "farm", name: "農地開発", ap: 1, desc: "食料獲得量 +2.5%(初期比、重ねがけ可)" },
  { key: "industry", name: "産業支援", ap: 1, desc: "金獲得量 +2.5%(初期比、重ねがけ可)" },
  { key: "land", name: "土地整備", ap: 1, desc: "整備(干ばつ/台風/大雪の発生率-3%)または土砂撤去(封鎖された通路を金で復旧)" },
  { key: "conscript", name: "徴兵", ap: 1, desc: "兵士数と同数の人口+金1,000につき兵士100(基本Lv1、まれにLv2、ごくまれにLv3)" },
  { key: "train", name: "兵訓練", ap: 1, desc: "訓練する兵士1体につき金5で経験値+100(複数レベル同時選択可)" },
  { key: "invest", name: "設備投資", ap: 1, desc: "金800で防御+2%(最大30%)。攻められた際のダメージを軽減" },
  { key: "hire", name: "雇用", ap: 1, desc: "2ターン後に役人候補が出現" },
  { key: "scheme", name: "謀略", ap: 1, desc: "調査/寝返り/物資強奪/待ち伏せ" },
  { key: "move", name: "移動", ap: 1, desc: "隣接する自城へ人口/兵士(レベル別に指定)/金/役人を移動" },
  { key: "diplomacy", name: "外交", ap: 1, desc: "他プレイヤーと金/食料/兵士の交換を提案する" },
  { key: "build", name: "築城", ap: 1, desc: "隣接する空き地に金20,000で築城開始(10ターンで完成)" },
  { key: "dispatch", name: "出兵", ap: 2, desc: "隣接する敵城を攻撃(夏のみ)。決着まで複数ターン継続し、途中で退却も可能" },
] as const;

export function fmt(n: number) { return Math.floor(n).toLocaleString("ja-JP"); }
export function edgeKey(a: number, b: number) { return a < b ? `${a}-${b}` : `${b}-${a}`; }

export const MAX_SOLDIER_LEVEL = 11;
export const CASTLE_ACTIVATION_POP = 5000;
export const BUILD_COST = 20000;
export const BUILD_TURNS = 10;
export const OFFICIAL_MOVE_GOLD_COST = 3000;
export const OFFICIAL_MOVE_FOOD_COST = 2000;
export const OFFICIAL_MOVE_HAPPINESS_LOSS = 15;
export const LANDSLIDE_CLEAR_COST = 2000;
export const LANDSLIDE_CLEAR_TURNS = 2;
export function levelMultiplier(level: number) { return 1 + (level - 1) * 0.1; }
export function xpThreshold(level: number) { return Math.round(100 * Math.pow(1.2, level - 1)); }
export function totalSoldiers(castle: Castle) { return castle.soldiers.reduce((s, g) => s + g.count, 0); }
