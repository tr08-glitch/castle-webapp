/* =========================================================
   城取り戦記(仮) — ゲームエンジン(サーバー権威ロジック)
   フロントエンドは一切のゲーム計算を行わず、すべてこのモジュールが
   状態遷移を計算する。DBには GameState を JSON として保存する。
   ========================================================= */

export type ResourceType = "food" | "gold" | "pop";

export interface Official {
  id: string;
  type: "civil" | "military";
  star: 1 | 2 | 3 | 4 | 5;
  price: number;
  desc: string;
  effect:
    | { resource: ResourceType; pct: number }
    | { stat: "hp" | "atk"; pct: number }
    | { special: "ap+1" | "dice6" | "defx2" | "devx2" | "defbuff30" | "atkbuff" | "defcombo" | "schemeShield" | "disasterImmune" | "trainXp2" };
  age: number;
  happiness: number;
  name: string;
  lastGiftYear?: number;
}

export interface SoldierGroup {
  id: string;
  level: number; // 1〜11
  count: number;
  xp: number; // 次のレベルアップまでの経験値(レベル内で保持)
}

export interface BanditBoss {
  kind: "statBoost" | "diceCap" | "ignoreOfficials";
  pct?: number; // statBoostの場合のみ使用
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
  soldiers: SoldierGroup[]; // レベル(1〜11)ごとにグループ化された兵士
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
  pending: PendingAction[];
  thawBonusNext?: boolean;
  alive: boolean;
  centerType?: "bandit" | "vacant"; // マップ中央の空城・空き地(未指定なら通常のプレイヤー城)
  banditBoss?: BanditBoss; // 空城のボスが持つランダム効果
  buildQueue?: { ownerId: number; readyTurn: number } | null; // 空き地への築城予約
  autoMode?: AutoMode | null; // 城の自動運営モード
}

export interface Player {
  id: number;
  name: string;
  isAI: boolean;
  aiLevel: number; // 1〜10。isAI=falseの場合は無視される
  color: string;
  alive: boolean;
}

export type PendingAction =
  | { type: "farm" | "industry" }
  | { type: "land"; mode: "improve" }
  | { type: "land"; mode: "clear"; targetId: number }
  | { type: "conscript"; units: number }
  | { type: "train"; allocations: { level: number; count: number }[] }
  | { type: "invest" }
  | { type: "move"; toId: number; moveType: "people" | "goods"; amount: number }
  | { type: "move"; toId: number; moveType: "soldier"; allocations: { level: number; count: number }[] }
  | { type: "move"; toId: number; moveType: "official"; officialId: string }
  | { type: "scheme"; subtype: "investigate" | "betray" | "bandit" | "ambush"; targetId: number; goldSpent: number; extra?: string }
  | { type: "dispatch"; targetId: number; soldiers: number; food: number }
  | { type: "diplomacy"; toPlayerId: number; offerResource: TradeResource; offerAmount: number; requestResource: TradeResource; requestAmount: number }
  | { type: "build"; targetId: number };

export interface Battle {
  id: string;
  attackerOwnerId: number;
  originCastleId: number; // 攻城戦で退却した際に帰る城
  targetCastleId: number; // 攻め込まれている城(防衛側の兵はこの城のsoldiersそのもの)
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
  toSeatIndex?: number; // 未指定なら全体チャット、指定ありなら2人間の個別チャット
}

export type TradeResource = "gold" | "food" | "soldiers";

export type AutoMode = "balanced" | "food" | "industry" | "military";
export const AUTO_MODE_LABEL: Record<AutoMode, string> = {
  balanced: "バランスよく",
  food: "食糧生産に力を",
  industry: "産業開発に力を",
  military: "軍事力拡大",
};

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
  season: number; // 0春 1夏 2秋 3冬
  year: number;
  turnCount: number;
  activeIdx: number;
  ap: Record<number, number>;
  bandits: Record<string, number>; // edgeKey -> ownerId
  landslides: Record<string, boolean>; // edgeKey -> 封鎖中か
  clearQueue: Record<string, number>; // edgeKey -> 撤去完了ターン
  battles: Battle[];
  trades: TradeProposal[];
  chat: ChatMessage[];
  log: string[];
  phase: "playing" | "gameover";
  winnerId?: number;
}

/* ---------- 定数 ---------- */
export const SEASON_NAMES = ["春", "夏", "秋", "冬"];
export const PLAYER_COLORS = ["#c0392b", "#2874a6", "#1e8449", "#7d3c98"];

export const RATES = {
  popBase: 0.02,
  popPerAction: 0.05,
  foodProdBase: 0.5,
  foodProdPerAction: 0.025,
  foodConsumeCivil: 0.4,
  foodConsumeSoldier: 0.4,
  goldBase: 0.15,
  goldPerAction: 0.025,
  landDevReduction: 0.03,
  landDevFloor: 0.05,
  trainGoldPerSoldier: 5, // 兵訓練は訓練する兵士1体につき金5
  buildCost: 20000, // 築城に必要な金
  buildTurns: 10, // 築城にかかるターン数
  castleActivationPop: 5000, // この人口未満の城は行動力を得られない
  officialMoveGoldCost: 3000, // 役人移動に必要な金
  officialMoveFoodCost: 2000, // 役人移動に必要な食料
  officialMoveHappinessLoss: 15, // 役人移動で下がる幸福度
  landslideClearCost: 2000, // 土砂崩れの撤去に必要な金
  landslideClearTurns: 2, // 土砂撤去にかかるターン数
};

export const ACTION_LIST = [
  { key: "farm", name: "農地開発", ap: 1 },
  { key: "industry", name: "産業支援", ap: 1 },
  { key: "land", name: "土地整備", ap: 1 },
  { key: "conscript", name: "徴兵", ap: 1 },
  { key: "train", name: "兵訓練", ap: 1 },
  { key: "invest", name: "設備投資", ap: 1 },
  { key: "hire", name: "雇用", ap: 1 },
  { key: "scheme", name: "謀略", ap: 1 },
  { key: "move", name: "移動", ap: 1 },
  { key: "diplomacy", name: "外交", ap: 1 },
  { key: "build", name: "築城", ap: 1 },
  { key: "dispatch", name: "出兵", ap: 2 },
] as const;

const SEASON_EVENTS: Record<number, { landDev: { key: string }[]; other: { key: string }[] }> = {
  0: { landDev: [], other: [{ key: "plague" }, { key: "warmspring" }] },
  1: { landDev: [{ key: "typhoon" }, { key: "drought" }], other: [{ key: "wildfire" }] },
  2: { landDev: [], other: [{ key: "bumper" }, { key: "poor" }] },
  3: { landDev: [{ key: "heavysnow" }], other: [{ key: "coldwave" }, { key: "thaw" }] },
};

/* ---------- ユーティリティ ---------- */
export function rand(n: number) { return Math.floor(Math.random() * n); }
export function randInt(min: number, max: number) { return min + Math.floor(Math.random() * (max - min + 1)); }
export function pick<T>(arr: T[]): T { return arr[rand(arr.length)]; }
export function clamp(v: number, lo: number, hi: number) { return Math.max(lo, Math.min(hi, v)); }
export function edgeKey(a: number, b: number) { return a < b ? `${a}-${b}` : `${b}-${a}`; }

/* ---------- 役人生成 ---------- */
const STAR_TABLE: { star: 1 | 2 | 3 | 4 | 5; prob: number; mult: number }[] = [
  { star: 1, prob: 45, mult: 1 },
  { star: 2, prob: 30, mult: 2 },
  { star: 3, prob: 15, mult: 4 },
  { star: 4, prob: 8, mult: 8 },
  { star: 5, prob: 2, mult: 20 },
];
function rollStar() {
  const r = Math.random() * 100;
  let acc = 0;
  for (const row of STAR_TABLE) {
    acc += row.prob;
    if (r < acc) return row;
  }
  return STAR_TABLE[0];
}
const CIVIL_RESOURCES: ResourceType[] = ["food", "gold", "pop"];
export function makeOfficial(): Official {
  const type: "civil" | "military" = Math.random() < 0.5 ? "civil" : "military";
  const row = rollStar();
  const baseX = randInt(1000, 2000);
  const price = baseX * row.mult;
  let effect: Official["effect"];
  let desc: string;
  if (row.star === 5) {
    if (type === "civil") {
      const r = Math.random();
      if (r < 0.25) { effect = { special: "ap+1" }; desc = "特殊: この城の行動力 +1"; }
      else if (r < 0.5) { effect = { special: "devx2" }; desc = "特殊: 産業支援・農地開発の効果が2倍になる"; }
      else if (r < 0.75) { effect = { special: "schemeShield" }; desc = "特殊: この城への謀略(調査・寝返り・物資強奪)を無効化する"; }
      else { effect = { special: "disasterImmune" }; desc = "特殊: いる城で災害が起きなくなり、豊作の確率が2倍になる"; }
    } else {
      const r = Math.random();
      if (r < 0.25) { effect = { special: "dice6" }; desc = "特殊: 戦闘時のサイコロが必ず6"; }
      else if (r < 0.5) { effect = { special: "defcombo" }; desc = "特殊: いる城の防御力が戦闘時2倍、さらに防衛戦時は兵士のHP・攻撃力+30%"; }
      else if (r < 0.75) { effect = { special: "atkbuff" }; desc = "特殊: 攻城戦時、兵士の攻撃力+100%・HP-20%"; }
      else { effect = { special: "trainXp2" }; desc = "特殊: 兵士の訓練時、経験値が2倍になる"; }
    }
  } else {
    const pct = row.star === 1 ? 5 : row.star === 2 ? 10 : row.star === 3 ? 15 : 25;
    if (type === "civil") {
      const res = pick(CIVIL_RESOURCES);
      effect = { resource: res, pct };
      desc = `${res === "food" ? "食料" : res === "gold" ? "金" : "人口"}獲得率 +${pct}%`;
    } else {
      const stat: "hp" | "atk" = Math.random() < 0.5 ? "hp" : "atk";
      effect = { stat, pct };
      desc = `兵士${stat === "hp" ? "HP" : "攻撃力"} +${pct}%`;
    }
  }
  return {
    id: Math.random().toString(36).slice(2),
    type,
    star: row.star,
    price,
    desc,
    effect,
    age: randInt(20, 45),
    happiness: randInt(40, 60),
    name: type === "civil" ? pick(["文官・甲", "文官・乙", "文官・丙", "文官・丁"]) : pick(["武官・甲", "武官・乙", "武官・丙", "武官・丁"]),
  };
}

/* ---------- 城生成 ---------- */
export function makeCastle(id: number, ownerId: number | null, isMain: boolean): Castle {
  return {
    id, ownerId, isMain, x: 0, y: 0,
    pop: isMain ? 50000 : 20000,
    food: isMain ? 20000 : 8000,
    gold: isMain ? 10000 : 4000,
    soldiers: [],
    defBonus: 0,
    landDev: 0, popBonus: 0, foodBonus: 0, goldBonus: 0,
    officials: [],
    edges: [],
    hireQueue: null,
    hireCandidates: null,
    pendingFoodMod: 0,
    pending: [],
    alive: true,
  };
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const BANDIT_BOSS_POOL: (() => BanditBoss)[] = [
  () => { const pct = randInt(20, 50); return { kind: "statBoost", pct, desc: `山賊兵のHP・攻撃力+${pct}%` }; },
  () => ({ kind: "diceCap", desc: "攻撃側のサイコロは5までしか出ない" }),
  () => ({ kind: "ignoreOfficials", desc: "攻撃側の武官の効果を無視する" }),
];
function rollBanditBoss(): BanditBoss {
  return pick(BANDIT_BOSS_POOL)();
}

function makeBanditCastle(id: number): Castle {
  const c = makeCastle(id, null, false);
  c.centerType = "bandit";
  c.pop = 0;
  c.food = 0;
  c.gold = randInt(3000, 9000);
  const level = randInt(4, 7);
  const count = randInt(400, 700);
  c.soldiers = [{ id: newGroupId(), level, count, xp: 0 }];
  c.banditBoss = rollBanditBoss();
  return c;
}

function makeVacantCastle(id: number): Castle {
  const c = makeCastle(id, null, false);
  c.centerType = "vacant";
  c.pop = 0;
  c.food = 0;
  c.gold = 0;
  c.soldiers = [];
  return c;
}

export function generateMap(players: Player[], castlesPerPlayer: number = 4): Castle[] {
  const n = players.length;
  const clusterRadius = 95;
  const macroR = 260;
  const cx = 430, cy = 300;
  const castles: Castle[] = [];
  let idCounter = 0;
  const findC = (id: number) => castles.find((c) => c.id === id)!;

  // プレイヤーの配置順を毎回シャッフルし、マップ上の陣地配置をランダムにする
  const order = shuffle(players);

  order.forEach((p, pi) => {
    const angle = (pi / n) * 2 * Math.PI - Math.PI / 2;
    const centerX = cx + macroR * Math.cos(angle);
    const centerY = cy + macroR * Math.sin(angle);
    const subCount = Math.max(0, castlesPerPlayer - 1);

    const mainId = idCounter++;
    const main = makeCastle(mainId, p.id, true);
    main.x = centerX;
    main.y = centerY;
    castles.push(main);

    const subIds: number[] = [];
    for (let s = 0; s < subCount; s++) {
      const spread = 0.6;
      const subAngle = angle + (s - (subCount - 1) / 2) * spread;
      const subDist = clusterRadius * (0.85 + Math.random() * 0.3); // 距離を少しばらけさせて自然な密集にする
      const id = idCounter++;
      const sub = makeCastle(id, p.id, false);
      sub.x = centerX + subDist * Math.cos(subAngle);
      sub.y = centerY + subDist * Math.sin(subAngle);
      castles.push(sub);
      subIds.push(id);
      // 支城は本城と直結(本城の次数が3を超えない範囲で)、クラスタの骨格を確定させる
      if (findC(mainId).edges.length < 3) {
        findC(mainId).edges.push(id);
        sub.edges.push(mainId);
      }
    }
  });

  // マップ中央〜プレイヤー陣地の間に空城(山賊)と空き地をランダムに配置する
  const banditCount = Math.max(2, n);
  const vacantCount = Math.max(2, n);
  const centerTypes = shuffle([
    ...Array(banditCount).fill("bandit" as const),
    ...Array(vacantCount).fill("vacant" as const),
  ]);
  centerTypes.forEach((type, i) => {
    const angle = (i / centerTypes.length) * 2 * Math.PI + Math.random() * 0.4;
    const r = clusterRadius * (0.5 + Math.random() * 0.9); // 中心付近〜クラスタ寄りまでばらけさせる
    const id = idCounter++;
    const c = type === "bandit" ? makeBanditCastle(id) : makeVacantCastle(id);
    c.x = cx + r * Math.cos(angle);
    c.y = cy + r * Math.sin(angle);
    castles.push(c);
  });

  // 同じプレイヤーの初期城同士は上で確実に連結済み。
  // ここから先は、各城の次数(最大3)に空きがある限り、物理的に近い城から順に
  // 陣営を問わずどんどん通路を繋いでいく(画像で参考にしてもらった網目状のマップを再現する)
  const dist = (a: Castle, b: Castle) => Math.hypot(a.x - b.x, a.y - b.y);
  for (let round = 0; round < 4; round++) {
    for (const c of shuffle(castles)) {
      if (c.edges.length >= 3) continue;
      const candidates = castles
        .filter((o) => o.id !== c.id && o.edges.length < 3 && !c.edges.includes(o.id))
        // 同じ陣営の城同士は既に本城-支城の骨格で繋がっているので、なるべく他陣営・中立の城を優先して
        // 網目を陣営間に張り巡らせる(骨格内で埋まってしまうのを防ぐ)
        .sort((a, b) => {
          const aSame = c.ownerId !== null && a.ownerId === c.ownerId ? 1 : 0;
          const bSame = c.ownerId !== null && b.ownerId === c.ownerId ? 1 : 0;
          if (aSame !== bSame) return aSame - bSame;
          return dist(c, a) - dist(c, b);
        });
      const cand = candidates[0];
      if (cand) {
        c.edges.push(cand.id);
        cand.edges.push(c.id);
      }
    }
  }

  return castles;
}

/* ---------- 効果集計 ---------- */
/* ---------- 兵士レベルシステム ---------- */
export const MAX_SOLDIER_LEVEL = 11;

export function levelMultiplier(level: number): number {
  return 1 + (level - 1) * 0.1; // Lv1基準、1レベルごとにHP/攻撃力+10%
}

export function xpThreshold(level: number): number {
  // Lv1→2は100、以降1レベルごとに必要経験値が20%ずつ増加
  return Math.round(100 * Math.pow(1.2, level - 1));
}

export function totalSoldiers(castle: Castle): number {
  return castle.soldiers.reduce((sum, g) => sum + g.count, 0);
}

function newGroupId(): string {
  return Math.random().toString(36).slice(2);
}

/** 兵士グループ配列の合計HP・攻撃力を算出(訓練経験値によるレベル差を反映) */
function powerOfGroups(groups: SoldierGroup[], hpPctBonus: number, atkPctBonus: number) {
  let hp = 0, atk = 0;
  for (const g of groups) {
    const mul = levelMultiplier(g.level);
    hp += g.count * 10 * mul;
    atk += g.count * 2 * mul;
  }
  hp *= 1 + hpPctBonus / 100;
  atk *= 1 + atkPctBonus / 100;
  return { hp, atk };
}

/** レベルの低い兵士から順に指定数を切り出す(移動・出兵で使用) */
function takeSoldiers(groups: SoldierGroup[], amount: number): { taken: SoldierGroup[]; remaining: SoldierGroup[] } {
  const sorted = [...groups].sort((a, b) => a.level - b.level);
  const taken: SoldierGroup[] = [];
  const remaining: SoldierGroup[] = [];
  let need = amount;
  for (const g of sorted) {
    if (need <= 0) { remaining.push(g); continue; }
    if (g.count <= need) {
      taken.push(g);
      need -= g.count;
    } else {
      taken.push({ id: newGroupId(), level: g.level, count: need, xp: g.xp });
      remaining.push({ ...g, count: g.count - need });
      need = 0;
    }
  }
  return { taken, remaining };
}

/** 兵士グループを既存の同レベル・同経験値グループへ極力まとめながら追加する */
function mergeSoldiers(groups: SoldierGroup[], add: SoldierGroup[]): SoldierGroup[] {
  const result = groups.map((g) => ({ ...g }));
  for (const a of add) {
    if (a.count <= 0) continue;
    const existing = result.find((g) => g.level === a.level && g.xp === a.xp);
    if (existing) existing.count += a.count;
    else result.push({ ...a, id: newGroupId() });
  }
  return result.filter((g) => g.count > 0);
}

/** 指定レベルの兵士(複数グループにまたがってもよい)から count 体を切り出す(移動用) */
function extractByLevel(groups: SoldierGroup[], level: number, count: number): { taken: SoldierGroup[]; remaining: SoldierGroup[] } {
  let need = count;
  const remaining: SoldierGroup[] = [];
  const taken: SoldierGroup[] = [];
  for (const g of groups) {
    if (g.level !== level || need <= 0) { remaining.push(g); continue; }
    if (g.count <= need) {
      taken.push(g);
      need -= g.count;
    } else {
      taken.push({ id: newGroupId(), level: g.level, count: need, xp: g.xp });
      remaining.push({ ...g, count: g.count - need });
      need = 0;
    }
  }
  return { taken, remaining };
}

/** レベル別の内訳({level, count}[])に従って兵士を切り出す(移動用) */
function extractByAllocations(groups: SoldierGroup[], allocations: { level: number; count: number }[]): { taken: SoldierGroup[]; remaining: SoldierGroup[]; fulfilled: number } {
  let current = groups;
  let allTaken: SoldierGroup[] = [];
  let fulfilled = 0;
  for (const a of allocations) {
    const r = extractByLevel(current, a.level, a.count);
    current = r.remaining;
    allTaken = mergeSoldiers(allTaken, r.taken);
    fulfilled += r.taken.reduce((s, g) => s + g.count, 0);
  }
  return { taken: allTaken, remaining: current, fulfilled };
}

/** 指定レベルの兵士(複数グループにまたがってもよい)から count 体に経験値+100を与える */
function trainLevelGroup(groups: SoldierGroup[], level: number, count: number, xpAmount: number = 100): { groups: SoldierGroup[]; trained: number } {
  let need = count;
  const untouched: SoldierGroup[] = [];
  const trainedGroups: SoldierGroup[] = [];
  for (const g of groups) {
    if (g.level !== level || need <= 0) { untouched.push(g); continue; }
    const take = Math.min(g.count, need);
    const restCount = g.count - take;
    if (restCount > 0) untouched.push({ ...g, count: restCount });
    let xp = g.xp + xpAmount;
    let lvl = g.level;
    while (lvl < MAX_SOLDIER_LEVEL && xp >= xpThreshold(lvl)) {
      xp -= xpThreshold(lvl);
      lvl++;
    }
    if (lvl >= MAX_SOLDIER_LEVEL) xp = 0;
    trainedGroups.push({ id: newGroupId(), level: lvl, count: take, xp });
    need -= take;
  }
  return { groups: mergeSoldiers(untouched, trainedGroups), trained: count - need };
}

/** 徴兵で生まれる新兵のレベル内訳(基本はLv1、まれにLv2、ごくまれにLv3) */
function rollConscriptLevels(total: number): SoldierGroup[] {
  let lv1 = 0, lv2 = 0, lv3 = 0;
  for (let i = 0; i < total; i++) {
    const r = Math.random();
    if (r < 0.03) lv3++;
    else if (r < 0.15) lv2++;
    else lv1++;
  }
  const out: SoldierGroup[] = [];
  if (lv1) out.push({ id: newGroupId(), level: 1, count: lv1, xp: 0 });
  if (lv2) out.push({ id: newGroupId(), level: 2, count: lv2, xp: 0 });
  if (lv3) out.push({ id: newGroupId(), level: 3, count: lv3, xp: 0 });
  return out;
}

/** 兵士グループから指定数を、レベルが低い兵士ほど死にやすい重み付きランダムで間引く */
function killSoldiers(groups: SoldierGroup[], count: number): SoldierGroup[] {
  const totalCount = groups.reduce((s, g) => s + g.count, 0);
  const remove = Math.min(count, totalCount);
  if (remove <= 0) return groups;
  const weights = groups.map((g) => g.count * (MAX_SOLDIER_LEVEL - g.level + 2));
  const totalWeight = weights.reduce((s, w) => s + w, 0) || 1;
  const deaths = groups.map((g, i) => Math.min(g.count, Math.floor((remove * weights[i]) / totalWeight)));
  let leftover = remove - deaths.reduce((s, d) => s + d, 0);
  const order = groups.map((_, i) => i).sort((a, b) => groups[a].level - groups[b].level);
  for (const i of order) {
    if (leftover <= 0) break;
    const room = groups[i].count - deaths[i];
    if (room > 0) { deaths[i]++; leftover--; }
  }
  return groups.map((g, i) => ({ ...g, count: g.count - deaths[i] })).filter((g) => g.count > 0);
}

/** 生存兵士全員に戦闘経験値を加算し、レベルアップを判定する */
function applyCombatXp(groups: SoldierGroup[], amount: number): SoldierGroup[] {
  return groups.map((g) => {
    let xp = g.xp + amount;
    let lvl = g.level;
    while (lvl < MAX_SOLDIER_LEVEL && xp >= xpThreshold(lvl)) {
      xp -= xpThreshold(lvl);
      lvl++;
    }
    if (lvl >= MAX_SOLDIER_LEVEL) xp = 0;
    return { ...g, level: lvl, xp };
  });
}

/** 兵士グループを兵力比に応じてほぼ半分に分割する(退却用) */
function splitHalf(groups: SoldierGroup[]): { half1: SoldierGroup[]; half2: SoldierGroup[] } {
  const half1: SoldierGroup[] = [];
  const half2: SoldierGroup[] = [];
  for (const g of groups) {
    const a = Math.floor(g.count / 2);
    const b = g.count - a;
    if (a > 0) half1.push({ id: newGroupId(), level: g.level, count: a, xp: g.xp });
    if (b > 0) half2.push({ id: newGroupId(), level: g.level, count: b, xp: g.xp });
  }
  return { half1, half2 };
}

/** その城が行動力を得られるか(人口が閾値未満だと稼働しない) */
export function apForCastle(castle: Castle): number {
  if (castle.pop < RATES.castleActivationPop) return 0;
  return 2 + officialBonuses(castle).apBonus;
}

export function officialBonuses(castle: Castle) {
  let apBonus = 0, alwaysSix = false, doubleDef = false, doubleDev = false, defBuffPct = 0, siegeAtkPct = 0, siegeHpPct = 0, schemeShield = false, disasterImmune = false, trainXp2 = false;
  const civilPct: Record<ResourceType, number> = { food: 0, gold: 0, pop: 0 };
  let hpPct = 0, atkPct = 0;
  for (const o of castle.officials) {
    const eff = o.effect as any;
    if (eff.special === "ap+1") apBonus += 1;
    else if (eff.special === "dice6") alwaysSix = true;
    else if (eff.special === "defx2") doubleDef = true;
    else if (eff.special === "devx2") doubleDev = true;
    else if (eff.special === "defbuff30") defBuffPct += 30;
    else if (eff.special === "defcombo") { doubleDef = true; defBuffPct += 30; }
    else if (eff.special === "atkbuff") { siegeAtkPct += 100; siegeHpPct -= 20; }
    else if (eff.special === "schemeShield") schemeShield = true;
    else if (eff.special === "disasterImmune") disasterImmune = true;
    else if (eff.special === "trainXp2") trainXp2 = true;
    else if (o.type === "civil" && eff.resource) civilPct[eff.resource as ResourceType] += eff.pct;
    else if (o.type === "military" && eff.stat) {
      if (eff.stat === "hp") hpPct += eff.pct; else atkPct += eff.pct;
    }
  }
  return { apBonus, alwaysSix, doubleDef, doubleDev, defBuffPct, siegeAtkPct, siegeHpPct, schemeShield, disasterImmune, trainXp2, civilPct, hpPct, atkPct };
}

export function soldierPower(castle: Castle, groups?: SoldierGroup[]) {
  const b = officialBonuses(castle);
  const power = powerOfGroups(groups ?? castle.soldiers, b.hpPct, b.atkPct);
  return { ...power, alwaysSix: b.alwaysSix };
}

function fmt(n: number) { return Math.floor(n).toLocaleString("ja-JP"); }

/* ---------- ゲーム初期化 ---------- */
export function createInitialState(players: Player[]): GameState {
  const castles = generateMap(players);
  return {
    players,
    castles,
    season: 0,
    year: 1,
    turnCount: 1,
    activeIdx: 0,
    ap: Object.fromEntries(castles.map((c) => [c.id, apForCastle(c)])),
    bandits: {},
    landslides: {},
    clearQueue: {},
    battles: [],
    trades: [],
    chat: [],
    log: [],
    phase: "playing",
  };
}

/* ---------- 行動のキュー投入 ---------- */
export class ActionError extends Error {}

export function canAct(state: GameState, castle: Castle, actionKey: string): boolean {
  const def = ACTION_LIST.find((a) => a.key === actionKey);
  if (!def) return false;
  if ((state.ap[castle.id] ?? 0) < def.ap) return false;
  if (actionKey === "dispatch" && state.season !== 1) return false;
  if (actionKey === "hire" && castle.hireQueue) return false;
  if (actionKey === "invest" && castle.defBonus >= 30) return false;
  return true;
}

/** 行動を1つ投入する(雇用のみ即時、他は次のターンに反映される予約)。副作用なしで新state返す */
export function queueAction(
  state: GameState,
  castleId: number,
  actionKey: string,
  params: any
): { state: GameState; log: string } {
  const castle = state.castles.find((c) => c.id === castleId);
  if (!castle) throw new ActionError("城が見つかりません");
  if (!canAct(state, castle, actionKey)) throw new ActionError("この行動は実行できません(行動力/条件を確認してください)");

  const castles = state.castles.map((c) => ({ ...c, pending: [...c.pending] }));
  const idx = castles.findIndex((c) => c.id === castleId);
  let ap = { ...state.ap };
  let log = "";

  if (actionKey === "hire") {
    castles[idx].hireQueue = { readyTurn: state.turnCount + 2 };
    ap[castleId] = (ap[castleId] ?? 0) - 1;
    log = `#${castleId}: 雇用の手続きを開始(2ターン後に候補)`;
  } else if (["farm", "industry"].includes(actionKey)) {
    castles[idx].pending.push({ type: actionKey as any });
    ap[castleId] = (ap[castleId] ?? 0) - 1;
    const names: Record<string, string> = { farm: "農地開発", industry: "産業支援" };
    log = `#${castleId}: ${names[actionKey]}を実施 → 次のターンに反映`;
  } else if (actionKey === "land") {
    if (params.mode === "clear") {
      const targetId = Number(params.targetId);
      if (!castle.edges.includes(targetId)) throw new ActionError("隣接する通路のみ撤去できます");
      const ek = edgeKey(castle.id, targetId);
      if (!state.landslides[ek]) throw new ActionError("その通路に土砂崩れは発生していません");
      castles[idx].pending.push({ type: "land", mode: "clear", targetId });
      log = `#${castleId}: 通路#${ek}の土砂撤去を実施 → 次のターンに反映`;
    } else {
      castles[idx].pending.push({ type: "land", mode: "improve" });
      log = `#${castleId}: 土地整備を実施 → 次のターンに反映`;
    }
    ap[castleId] = (ap[castleId] ?? 0) - 1;
  } else if (actionKey === "conscript") {
    const units = Math.max(1, Math.floor(params.units));
    castles[idx].pending.push({ type: "conscript", units });
    ap[castleId] = (ap[castleId] ?? 0) - 1;
    log = `#${castleId}: 徴兵を実施(単位${units}) → 次のターンに反映`;
  } else if (actionKey === "train") {
    const allocations: { level: number; count: number }[] = Array.isArray(params.allocations) ? params.allocations
      .map((a: any) => ({ level: Number(a.level), count: Math.max(0, Math.floor(Number(a.count))) }))
      .filter((a: any) => a.count > 0) : [];
    if (!allocations.length) throw new ActionError("訓練する兵士のレベルと人数を選択してください");
    castles[idx].pending.push({ type: "train", allocations });
    ap[castleId] = (ap[castleId] ?? 0) - 1;
    const total = allocations.reduce((s, a) => s + a.count, 0);
    log = `#${castleId}: 兵訓練(${allocations.map((a) => `Lv${a.level}×${a.count}`).join("、")}、計${total}体)を実施 → 次のターンに反映`;
  } else if (actionKey === "invest") {
    castles[idx].pending.push({ type: "invest" });
    ap[castleId] = (ap[castleId] ?? 0) - 1;
    log = `#${castleId}: 設備投資を実施 → 次のターンに反映`;
  } else if (actionKey === "move") {
    const to = state.castles.find((c) => c.id === params.toId);
    if (!to || to.ownerId !== castle.ownerId) throw new ActionError("移動先が不正です");
    if (state.landslides[edgeKey(castle.id, params.toId)]) throw new ActionError("土砂崩れで通路が封鎖されています");
    if (params.moveType === "soldier") {
      const allocations: { level: number; count: number }[] = Array.isArray(params.allocations) ? params.allocations
        .map((a: any) => ({ level: Number(a.level), count: Math.max(0, Math.floor(Number(a.count))) }))
        .filter((a: any) => a.count > 0) : [];
      if (!allocations.length) throw new ActionError("移動する兵士のレベルと人数を選択してください");
      castles[idx].pending.push({ type: "move", toId: params.toId, moveType: "soldier", allocations });
      const total = allocations.reduce((s, a) => s + a.count, 0);
      log = `#${castleId} → #${params.toId}: 兵士移動(${allocations.map((a) => `Lv${a.level}×${a.count}`).join("、")}、計${total}体)を実施 → 次のターンに反映`;
    } else if (params.moveType === "official") {
      const official = castle.officials.find((o) => o.id === params.officialId);
      if (!official) throw new ActionError("移動する役人を選択してください");
      castles[idx].pending.push({ type: "move", toId: params.toId, moveType: "official", officialId: official.id });
      log = `#${castleId} → #${params.toId}: 役人移動(${official.name})を実施 → 次のターンに反映`;
    } else {
      castles[idx].pending.push({ type: "move", toId: params.toId, moveType: params.moveType, amount: Number(params.amount) });
      log = `#${castleId} → #${params.toId}: 移動を実施 → 次のターンに反映`;
    }
    ap[castleId] = (ap[castleId] ?? 0) - 1;
  } else if (actionKey === "scheme") {
    const target = state.castles.find((c) => c.id === params.targetId);
    if (!target) throw new ActionError("対象が見つかりません");
    if (params.subtype === "betray" && !target.officials.find((o) => o.id === params.extra)) {
      throw new ActionError("対象の役人を選択してください");
    }
    const goldSpent = params.subtype === "ambush" ? 300 : Number(params.goldSpent);
    castles[idx].pending.push({ type: "scheme", subtype: params.subtype, targetId: params.targetId, goldSpent, extra: params.extra });
    ap[castleId] = (ap[castleId] ?? 0) - 1;
    const subNames: Record<string, string> = { investigate: "調査", betray: "寝返り", bandit: "物資強奪", ambush: "待ち伏せ" };
    log = `#${castleId}: 謀略(${subNames[params.subtype]})を実施 → 次のターンに反映`;
  } else if (actionKey === "dispatch") {
    const target = state.castles.find((c) => c.id === params.targetId);
    if (!target) throw new ActionError("対象が見つかりません");
    if (target.centerType === "vacant") throw new ActionError("空き地は出兵では奪えません(築城で入手してください)");
    if (state.landslides[edgeKey(castle.id, params.targetId)]) throw new ActionError("土砂崩れで通路が封鎖されています");
    const soldiers = Number(params.soldiers), food = Number(params.food);
    if (soldiers <= 0 || soldiers > totalSoldiers(castle)) throw new ActionError("兵士数が不正です");
    if (food < 0 || food > castle.food) throw new ActionError("食料数が不正です");
    castles[idx].pending.push({ type: "dispatch", targetId: params.targetId, soldiers, food });
    ap[castleId] = (ap[castleId] ?? 0) - 2;
    log = `#${castleId}: 出兵を準備(#${params.targetId}へ) → 次のターンに反映`;
  } else if (actionKey === "diplomacy") {
    const toPlayerId = Number(params.toPlayerId);
    const toPlayer = state.players.find((p) => p.id === toPlayerId);
    if (!toPlayer || toPlayerId === castle.ownerId) throw new ActionError("交渉相手が不正です");
    const resources: TradeResource[] = ["gold", "food", "soldiers"];
    const offerResource = resources.includes(params.offerResource) ? params.offerResource : "gold";
    const requestResource = resources.includes(params.requestResource) ? params.requestResource : "gold";
    const offerAmount = Math.max(0, Math.floor(Number(params.offerAmount)));
    const requestAmount = Math.max(0, Math.floor(Number(params.requestAmount)));
    if (offerAmount <= 0 || requestAmount <= 0) throw new ActionError("交換する量を入力してください");
    castles[idx].pending.push({ type: "diplomacy", toPlayerId, offerResource, offerAmount, requestResource, requestAmount });
    ap[castleId] = (ap[castleId] ?? 0) - 1;
    log = `#${castleId}: ${toPlayer.name}へ外交を提案(${offerResource}${fmt(offerAmount)} ⇔ ${requestResource}${fmt(requestAmount)}) → 次のターンに反映`;
  } else if (actionKey === "build") {
    const target = state.castles.find((c) => c.id === Number(params.targetId));
    if (!target || target.centerType !== "vacant") throw new ActionError("空き地が見つかりません");
    if (!castle.edges.includes(target.id)) throw new ActionError("隣接する空き地にのみ築城できます");
    if (target.buildQueue) throw new ActionError("すでに築城が進行中です");
    castles[idx].pending.push({ type: "build", targetId: target.id });
    ap[castleId] = (ap[castleId] ?? 0) - 1;
    log = `#${castleId}: #${target.id}への築城を開始する準備 → 次のターンに反映`;
  } else {
    throw new ActionError("不明な行動です");
  }

  return { state: { ...state, castles, ap }, log };
}

/* ---------- 役人: 解雇・贈り物(行動力を消費しない) ---------- */
export function dismissOfficial(state: GameState, castleId: number, officialId: string): GameState {
  const castles = state.castles.map((c) =>
    c.id === castleId ? { ...c, officials: c.officials.filter((o) => o.id !== officialId) } : c
  );
  return { ...state, castles };
}

export function giftOfficial(state: GameState, castleId: number, officialId: string, goldAmount: number): { state: GameState; log: string } {
  const castle = state.castles.find((c) => c.id === castleId);
  const official = castle?.officials.find((o) => o.id === officialId);
  if (!castle || !official) throw new ActionError("対象が見つかりません");
  if (official.lastGiftYear === state.year) throw new ActionError("この役人には今年すでに贈り物をしています");
  if (castle.gold < goldAmount || goldAmount <= 0) throw new ActionError("金が不足しています");
  const increase = clamp(Math.floor(goldAmount / 100), 0, 100 - official.happiness);
  const castles = state.castles.map((c) => {
    if (c.id !== castleId) return c;
    return {
      ...c,
      gold: c.gold - goldAmount,
      officials: c.officials.map((o) => (o.id === officialId ? { ...o, happiness: o.happiness + increase, lastGiftYear: state.year } : o)),
    };
  });
  return { state: { ...state, castles }, log: `${official.name}に贈り物(金${fmt(goldAmount)}) → 幸福度+${increase}` };
}

export function hireOfficial(state: GameState, castleId: number, officialId: string | null): GameState {
  const castles = state.castles.map((c) => {
    if (c.id !== castleId) return c;
    if (!officialId) return { ...c, hireCandidates: null };
    const off = c.hireCandidates?.find((o) => o.id === officialId);
    if (!off || c.gold < off.price) return { ...c, hireCandidates: null };
    const limit = c.officials.filter((o) => o.type === off.type).length;
    if (limit >= 3) return { ...c, hireCandidates: null };
    return { ...c, gold: c.gold - off.price, officials: [...c.officials, off], hireCandidates: null };
  });
  return { ...state, castles };
}

/* ---------- 城のオート運営 ---------- */
// オートが選べる行動(雇用・外交・謀略・出兵は含まない)
const AUTO_WEIGHTS: Record<AutoMode, Record<string, number>> = {
  balanced: { farm: 1, industry: 1, land: 1, train: 1, conscript: 1, invest: 1 },
  food: { farm: 6, industry: 1, land: 1, train: 1, conscript: 1, invest: 1 },
  industry: { farm: 1, industry: 6, land: 1, train: 1, conscript: 1, invest: 1 },
  military: { farm: 1, industry: 1, land: 1, train: 5, conscript: 2, invest: 2 },
};

function weightedPick(weights: Record<string, number>): string {
  const entries = Object.entries(weights);
  const total = entries.reduce((s, [, w]) => s + w, 0);
  let r = Math.random() * total;
  for (const [key, w] of entries) {
    r -= w;
    if (r <= 0) return key;
  }
  return entries[0][0];
}

export function setCastleAutoMode(state: GameState, castleId: number, mode: AutoMode | null): GameState {
  const castles = state.castles.map((c) => (c.id === castleId ? { ...c, autoMode: mode } : c));
  return { ...state, castles };
}

/** オートモードの城が、残っている行動力を方針に沿って自動で使い切る */
function runCastleAuto(state: GameState, castleId: number): { state: GameState; log: string | null } {
  const idx = state.castles.findIndex((c) => c.id === castleId);
  if (idx === -1) return { state, log: null };
  const mode = state.castles[idx].autoMode;
  if (!mode) return { state, log: null };

  let castles = state.castles.map((c) => ({ ...c }));
  let ap = { ...state.ap };
  let remaining = ap[castleId] ?? 0;
  if (remaining <= 0) return { state, log: null };

  const weights = AUTO_WEIGHTS[mode];
  const used: string[] = [];
  let guard = 0;
  while (remaining > 0 && guard < 6) {
    guard++;
    const cIdx = castles.findIndex((c) => c.id === castleId);
    const c = castles[cIdx];
    const key = weightedPick(weights);
    if (key === "conscript") {
      castles[cIdx] = { ...c, pending: [...c.pending, { type: "conscript", units: 1 }] };
    } else if (key === "train") {
      if (c.soldiers.length) {
        const g = pick(c.soldiers);
        const count = Math.min(g.count, 200);
        castles[cIdx] = { ...c, pending: [...c.pending, { type: "train", allocations: [{ level: g.level, count }] }] };
      } else {
        castles[cIdx] = { ...c, pending: [...c.pending, { type: "farm" }] };
      }
    } else if (key === "land") {
      castles[cIdx] = { ...c, pending: [...c.pending, { type: "land", mode: "improve" }] };
    } else {
      castles[cIdx] = { ...c, pending: [...c.pending, { type: key as any }] };
    }
    used.push(key);
    remaining -= 1;
    ap[castleId] = remaining;
  }
  const log = used.length ? `#${castleId}: オート運営(${AUTO_MODE_LABEL[mode]})が行動した(${used.join("、")})` : null;
  return { state: { ...state, castles, ap }, log };
}

/* ---------- 降参 ---------- */
export function surrenderPlayer(state: GameState, seatIndex: number): { state: GameState; log: string } {
  const player = state.players.find((p) => p.id === seatIndex);
  if (!player) throw new ActionError("プレイヤーが見つかりません");
  if (!player.alive) throw new ActionError("すでに脱落しています");
  const players = state.players.map((p) => (p.id === seatIndex ? { ...p, alive: false } : p));
  let next = state.activeIdx;
  if (state.players[state.activeIdx]?.id === seatIndex) {
    let tries = 0;
    do {
      next = (next + 1) % players.length;
      tries++;
    } while (!players[next].alive && tries <= players.length);
  }
  const newState = checkGameOver({ ...state, players, activeIdx: next });
  return { state: newState, log: `${player.name}が降参した` };
}

/* ---------- ホストによるリセット(ロビーへ戻す) ---------- */
export function resetToLobbyPlayers(state: GameState): { seatIndex: number; name: string; isAI: boolean; aiLevel: number }[] {
  return state.players.map((p) => ({ seatIndex: p.id, name: p.name, isAI: p.isAI, aiLevel: p.aiLevel }));
}

/* ---------- チャット ---------- */
export function addChatMessage(state: GameState, seatIndex: number, name: string, text: string, toSeatIndex?: number): { state: GameState; message: ChatMessage } {
  const clean = String(text).slice(0, 300).trim();
  if (!clean) throw new ActionError("メッセージが空です");
  if (toSeatIndex !== undefined) {
    if (toSeatIndex === seatIndex) throw new ActionError("自分自身にはメッセージを送れません");
    if (!state.players.find((p) => p.id === toSeatIndex)) throw new ActionError("送信先のプレイヤーが見つかりません");
  }
  const message: ChatMessage = { id: Math.random().toString(36).slice(2), seatIndex, name, text: clean, ts: Date.now(), ...(toSeatIndex !== undefined ? { toSeatIndex } : {}) };
  const chat = [...state.chat, message].slice(-200);
  return { state: { ...state, chat }, message };
}

/* ---------- 季節解決(成長・イベント) ---------- */
function resolveSeasonEnd(s: GameState): { state: GameState; logs: string[] } {
  const season = s.season;
  let castles = s.castles.map((c) => ({ ...c }));
  const logs: string[] = [];

  for (const c of castles) {
    if (!c.alive) continue;
    const ownerAlive = s.players.find((p) => p.id === c.ownerId)?.alive;
    if (!ownerAlive) continue;

    const evGroup = SEASON_EVENTS[season];
    const immune = officialBonuses(c).disasterImmune;
    const landDevChance = immune ? 0 : clamp(25 - c.landDev * RATES.landDevReduction * 100, RATES.landDevFloor * 100, 100);
    let firedLandDev: { key: string } | null = null;
    let firedOther: { key: string } | null = null;
    if (!immune && evGroup.landDev.length && Math.random() * 100 < landDevChance) firedLandDev = pick(evGroup.landDev);
    if (immune) {
      // 災害無効の城: 好意的なイベントのみ抽選対象になり、秋の豊作は確率2倍になる
      const goodEvents = evGroup.other.filter((e) => e.key === "warmspring" || e.key === "bumper" || e.key === "thaw");
      const chance = season === 2 ? 30 : 15;
      if (goodEvents.length && Math.random() * 100 < chance) firedOther = pick(goodEvents);
    } else if (evGroup.other.length && Math.random() * 100 < 15) {
      firedOther = pick(evGroup.other);
    }

    if (season === 0) {
      let pct = c.popBonus;
      if (c.thawBonusNext) { pct += 10; c.thawBonusNext = false; }
      if (firedOther?.key === "plague") c.pop = Math.floor(c.pop * 0.9);
      if (firedOther?.key === "warmspring") pct += 10;
      const growth = RATES.popBase * (1 + pct / 100);
      c.pop = Math.floor(c.pop + c.pop * growth);
    } else if (season === 1) {
      if (firedLandDev?.key === "typhoon") c.food = Math.floor(c.food * 0.85);
      if (firedLandDev?.key === "drought") c.pendingFoodMod -= 20;
      if (firedOther?.key === "wildfire") { c.food = Math.floor(c.food * 0.9); c.defBonus = Math.max(0, c.defBonus - 5); }
    } else if (season === 2) {
      let pct = c.foodBonus + c.pendingFoodMod;
      c.pendingFoodMod = 0;
      if (firedOther?.key === "bumper") pct += 15;
      if (firedOther?.key === "poor") pct -= 10;
      const rate = RATES.foodProdBase * Math.max(0, 1 + pct / 100);
      const produced = c.pop * rate;
      const consumed = c.pop * RATES.foodConsumeCivil + totalSoldiers(c) * RATES.foodConsumeSoldier;
      c.food = c.food + produced - consumed;
      if (c.food < 0) {
        const shortfall = -c.food;
        c.gold = Math.max(0, c.gold - shortfall);
        c.food = 0;
      }
    } else if (season === 3) {
      if (firedOther?.key === "coldwave") c.food = Math.max(0, c.food - c.pop * 0.4 * 0.15);
      if (firedOther?.key === "thaw") c.thawBonusNext = true;
      const b = officialBonuses(c);
      const pct = c.goldBonus + b.civilPct.gold;
      const rate = RATES.goldBase * (1 + pct / 100);
      c.gold = c.gold + c.pop * rate;
    }

    if (c.hireQueue && s.turnCount >= c.hireQueue.readyTurn && !c.hireCandidates) {
      const n = rand(3);
      c.hireCandidates = Array.from({ length: n }, () => makeOfficial());
      c.hireQueue = null;
    }
  }

  // 空き地の築城が完了したかチェック
  castles = castles.map((c) => {
    if (c.centerType === "vacant" && c.buildQueue && s.turnCount >= c.buildQueue.readyTurn) {
      const owner = c.buildQueue.ownerId;
      return {
        ...c,
        ownerId: owner,
        isMain: false,
        centerType: undefined,
        buildQueue: null,
        pop: 20000,
        food: 8000,
        gold: 4000,
      };
    }
    return c;
  });

  // イナゴ大量発生: 特定の1城ではなく、近隣の城2〜4つほどからなる一部地域で発生する(秋のみ、持ち主は問わない)
  let landslides = { ...s.landslides };
  if (season === 2 && Math.random() * 100 < 15) {
    const aliveCastles = castles.filter((c) => c.alive && !c.centerType && !officialBonuses(c).disasterImmune);
    if (aliveCastles.length > 0) {
      const epicenter = pick(aliveCastles);
      const regionSize = randInt(2, 4);
      const dist = (a: Castle, b: Castle) => Math.hypot(a.x - b.x, a.y - b.y);
      const region = [epicenter, ...aliveCastles.filter((c) => c.id !== epicenter.id).sort((a, b) => dist(epicenter, a) - dist(epicenter, b))].slice(0, regionSize);
      castles = castles.map((c) => (region.some((r) => r.id === c.id) ? { ...c, food: c.food * 0.75 } : c));
      logs.push(`イナゴ大量発生: #${region.map((r) => r.id).join("、#")}の一帯で食料-25%`);
    }
  }

  // 土砂崩れ: いずれかの通路をランダムに封鎖する(季節を問わず低確率)
  if (Math.random() * 100 < 15) {
    const allEdges = new Set<string>();
    for (const c of castles) for (const e of c.edges) allEdges.add(edgeKey(c.id, e));
    const candidates = [...allEdges].filter((ek) => !landslides[ek]);
    if (candidates.length > 0) {
      const ek = pick(candidates);
      landslides = { ...landslides, [ek]: true };
      logs.push(`土砂崩れ発生: 通路#${ek}が封鎖された(土地整備で撤去可能)`);
    }
  }

  // 土砂撤去作業が完了したかチェック
  let clearQueue = { ...s.clearQueue };
  for (const ek of Object.keys(clearQueue)) {
    if (s.turnCount >= clearQueue[ek]) {
      landslides = { ...landslides };
      delete landslides[ek];
      delete clearQueue[ek];
      logs.push(`通路#${ek}の土砂撤去が完了し、通行できるようになった`);
    }
  }

  return { state: { ...s, castles, landslides, clearQueue }, logs };
}

/* ---------- 予約行動の解決(雇用は対象外) ---------- */
function resolvePendingActions(s: GameState): { castles: Castle[]; players: Player[]; bandits: Record<string, number>; landslides: Record<string, boolean>; clearQueue: Record<string, number>; newBattles: Battle[]; newTrades: TradeProposal[]; logs: string[] } {
  let castles = s.castles.map((c) => ({ ...c }));
  let players = s.players;
  let bandits = { ...s.bandits };
  let landslides = { ...s.landslides };
  let clearQueue = { ...s.clearQueue };
  const newBattles: Battle[] = [];
  const newTrades: TradeProposal[] = [];
  const logs: string[] = [];
  const findIdx = (id: number) => castles.findIndex((cc) => cc.id === id);

  for (const original of s.castles) {
    const queue = original.pending || [];
    if (!queue.length) continue;
    for (const act of queue) {
      const idx = findIdx(original.id);
      if (idx === -1) continue;
      let c = castles[idx];

      if (act.type === "farm") {
        const mult = officialBonuses(c).doubleDev ? 2 : 1;
        const gain = RATES.foodProdPerAction * 100 * mult;
        c = { ...c, foodBonus: c.foodBonus + gain };
        logs.push(`#${c.id}: 農地開発の効果が発動(食料獲得量+${gain}%${mult > 1 ? "、役人により2倍" : ""})`);
      } else if (act.type === "industry") {
        const mult = officialBonuses(c).doubleDev ? 2 : 1;
        const gain = RATES.goldPerAction * 100 * mult;
        c = { ...c, goldBonus: c.goldBonus + gain };
        logs.push(`#${c.id}: 産業支援の効果が発動(金獲得量+${gain}%${mult > 1 ? "、役人により2倍" : ""})`);
      } else if (act.type === "land") {
        if (act.mode === "clear") {
          const ek = edgeKey(c.id, act.targetId);
          if (!landslides[ek]) {
            logs.push(`#${c.id}: 通路#${ek}に土砂崩れは無かった(すでに撤去済みの可能性)`);
          } else if (clearQueue[ek]) {
            logs.push(`#${c.id}: 通路#${ek}はすでに撤去作業中だった`);
          } else if (c.gold < RATES.landslideClearCost) {
            logs.push(`#${c.id}: 土砂撤去に必要な金(${fmt(RATES.landslideClearCost)})が不足していたため失敗した`);
          } else {
            c = { ...c, gold: c.gold - RATES.landslideClearCost };
            clearQueue = { ...clearQueue, [ek]: s.turnCount + RATES.landslideClearTurns };
            logs.push(`#${c.id}: 通路#${ek}の土砂撤去作業を開始した(${RATES.landslideClearTurns}ターン後に完了)`);
          }
        } else {
          c = { ...c, landDev: c.landDev + 1 };
          logs.push(`#${c.id}: 土地整備の効果が発動`);
        }
      } else if (act.type === "conscript") {
        const gained = act.units * 100;
        const popCost = gained; // 人口消費は徴兵数と同数(1:1)
        const goldCost = act.units * 1000;
        if (c.pop < popCost || c.gold < goldCost) {
          logs.push(`#${c.id}: 徴兵に必要な資源が不足していたため失敗した`);
        } else {
          const newGroups = rollConscriptLevels(gained);
          c = { ...c, pop: c.pop - popCost, gold: c.gold - goldCost, soldiers: mergeSoldiers(c.soldiers, newGroups) };
          const breakdown = newGroups.map((g) => `Lv${g.level}×${g.count}`).join("、");
          logs.push(`#${c.id}: 徴兵の効果が発動、兵士${gained}を獲得(${breakdown})`);
        }
      } else if (act.type === "train") {
        const requestedTotal = act.allocations.reduce((s, a) => s + a.count, 0);
        const cost = requestedTotal * RATES.trainGoldPerSoldier;
        if (c.gold < cost) {
          logs.push(`#${c.id}: 兵訓練に必要な金(${fmt(cost)})が不足していたため失敗した`);
        } else {
          const xpMult = officialBonuses(c).trainXp2 ? 2 : 1;
          const xpAmount = 100 * xpMult;
          let soldiers = c.soldiers;
          const results: string[] = [];
          let actuallyTrained = 0;
          for (const alloc of act.allocations) {
            const r = trainLevelGroup(soldiers, alloc.level, alloc.count, xpAmount);
            soldiers = r.groups;
            actuallyTrained += r.trained;
            if (r.trained > 0) results.push(`Lv${alloc.level}の兵士${r.trained}体に経験値+${xpAmount}`);
          }
          const actualCost = actuallyTrained * RATES.trainGoldPerSoldier;
          c = { ...c, gold: c.gold - actualCost, soldiers };
          if (results.length) logs.push(`#${c.id}: 兵訓練の効果が発動(${results.join("、")}、金${fmt(actualCost)}消費${xpMult > 1 ? "、役人により経験値2倍" : ""})`);
          else logs.push(`#${c.id}: 兵訓練を行ったが対象の兵士が見つからなかった`);
        }
      } else if (act.type === "invest") {
        if (c.gold < 800) {
          logs.push(`#${c.id}: 設備投資に必要な金が不足していたため失敗した`);
        } else if (c.defBonus >= 30) {
          logs.push(`#${c.id}: 防御力はすでに上限(30%)のため設備投資の効果は発動しなかった(金は消費された)`);
          c = { ...c, gold: c.gold - 800 };
        } else {
          c = { ...c, gold: c.gold - 800, defBonus: Math.min(30, c.defBonus + 2) };
          logs.push(`#${c.id}: 設備投資の効果が発動(防御+2%、現在${Math.min(30, c.defBonus + 2)}%)`);
        }
      } else if (act.type === "move") {
        const tIdx = findIdx(act.toId);
        if (tIdx === -1 || castles[tIdx].ownerId !== c.ownerId) {
          logs.push(`#${c.id}: 移動先が無効になっていたため失敗した`);
        } else if (landslides[edgeKey(c.id, act.toId)]) {
          logs.push(`#${c.id}: 通路#${edgeKey(c.id, act.toId)}が土砂崩れで封鎖されていたため移動は失敗した`);
        } else if (act.moveType === "soldier") {
          const requestedTotal = act.allocations.reduce((s, a) => s + a.count, 0);
          const avail = totalSoldiers(c);
          if (requestedTotal <= 0 || requestedTotal > avail) {
            logs.push(`#${c.id}: 移動に必要な兵士数が不足していたため失敗した`);
          } else {
            const { taken, remaining, fulfilled } = extractByAllocations(c.soldiers, act.allocations);
            if (fulfilled <= 0) {
              logs.push(`#${c.id}: 指定したレベルの兵士がいなかったため移動できなかった`);
            } else {
              if (fulfilled < requestedTotal) {
                logs.push(`#${c.id}: 指定したレベルの兵士が一部不足していたため${fulfilled}体のみ移動する`);
              }
              const lossRate = 0.03;
              let arrivingCount = fulfilled * (1 - lossRate);
              const ek = edgeKey(c.id, act.toId);
              const banditOwner = bandits[ek];
              if (banditOwner !== undefined && banditOwner !== c.ownerId) {
                const roll = randInt(1, 6);
                const stolen = arrivingCount * (roll / 6);
                arrivingCount -= stolen;
                logs.push(`通路#${ek}で山賊の待ち伏せに遭遇!出目${roll} → 兵士${fmt(stolen)}が奪われた`);
                delete bandits[ek];
              }
              const scale = fulfilled > 0 ? arrivingCount / fulfilled : 0;
              const arrivingGroups = taken.map((g) => ({ ...g, count: Math.floor(g.count * scale) })).filter((g) => g.count > 0);
              c = { ...c, soldiers: remaining };
              let t = castles[tIdx];
              t = { ...t, soldiers: mergeSoldiers(t.soldiers, arrivingGroups) };
              castles[tIdx] = t;
              const breakdown = taken.map((g) => `Lv${g.level}×${g.count}`).join("、");
              logs.push(`#${c.id} → #${act.toId}: 移動の効果が発動(${breakdown}、到着 兵士${fmt(arrivingCount)})`);
            }
          }
        } else if (act.moveType === "official") {
          const official = c.officials.find((o) => o.id === act.officialId);
          const t0 = castles[tIdx];
          if (!official) {
            logs.push(`#${c.id}: 移動対象の役人が見つからなかった`);
          } else if (c.gold < RATES.officialMoveGoldCost || c.food < RATES.officialMoveFoodCost) {
            logs.push(`#${c.id}: 役人移動に必要な金・食料(金${fmt(RATES.officialMoveGoldCost)}/食料${fmt(RATES.officialMoveFoodCost)})が不足していたため失敗した`);
          } else {
            const limit = t0.officials.filter((o) => o.type === official.type).length;
            if (limit >= 3) {
              logs.push(`#${act.toId}は${official.type === "civil" ? "文官" : "武官"}が上限のため${official.name}を移動できなかった`);
            } else {
              const movedOfficial = { ...official, happiness: Math.max(0, official.happiness - RATES.officialMoveHappinessLoss) };
              c = { ...c, gold: c.gold - RATES.officialMoveGoldCost, food: c.food - RATES.officialMoveFoodCost, officials: c.officials.filter((o) => o.id !== official.id) };
              castles[tIdx] = { ...t0, officials: [...t0.officials, movedOfficial] };
              logs.push(`#${c.id} → #${act.toId}: 役人移動の効果が発動(${official.name}、幸福度-${RATES.officialMoveHappinessLoss})`);
            }
          }
        } else {
          const avail = act.moveType === "people" ? c.pop : c.gold;
          if (act.amount > avail) {
            logs.push(`#${c.id}: 移動に必要な量が不足していたため失敗した`);
          } else {
            const lossRate = act.moveType === "people" ? 0.05 : 0.05;
            const ek = edgeKey(c.id, act.toId);
            let arriving = act.amount * (1 - lossRate);
            const banditOwner = bandits[ek];
            if (banditOwner !== undefined && banditOwner !== c.ownerId) {
              const roll = randInt(1, 6);
              const stolen = arriving * (roll / 6);
              arriving -= stolen;
              logs.push(`通路#${ek}で山賊の待ち伏せに遭遇!出目${roll} → ${fmt(stolen)}が奪われた`);
              delete bandits[ek];
            }
            let t = castles[tIdx];
            if (act.moveType === "people") { c = { ...c, pop: c.pop - act.amount }; t = { ...t, pop: t.pop + arriving }; }
            else { c = { ...c, gold: c.gold - act.amount }; t = { ...t, gold: t.gold + arriving }; }
            castles[tIdx] = t;
            logs.push(`#${c.id} → #${act.toId}: 移動の効果が発動(到着 ${fmt(arriving)})`);
          }
        }
      } else if (act.type === "scheme") {
        const tIdx = findIdx(act.targetId);
        if (tIdx === -1) {
          logs.push(`#${c.id}: 謀略の対象が見つからなかった`);
        } else if (c.gold < act.goldSpent) {
          logs.push(`#${c.id}: 謀略に必要な金が不足していたため失敗した`);
        } else {
          let target = castles[tIdx];
          c = { ...c, gold: c.gold - act.goldSpent };
          const shielded = act.subtype !== "ambush" && officialBonuses(target).schemeShield;
          if (shielded) {
            logs.push(`#${target.id}には謀略を無効化する役人がいるため、${act.subtype === "investigate" ? "調査" : act.subtype === "betray" ? "寝返り" : "物資強奪"}は失敗した`);
          } else if (act.subtype === "investigate") {
            const chance = clamp(act.goldSpent / 20, 0, 90);
            if (Math.random() * 100 < chance) logs.push(`調査成功: #${target.id}の金=${fmt(target.gold)} 兵士=${fmt(totalSoldiers(target))}`);
            else logs.push(`調査失敗(#${target.id})`);
          } else if (act.subtype === "betray") {
            const official = target.officials.find((o) => o.id === act.extra);
            if (!official) logs.push(`寝返り失敗(対象の役人が見つからない)`);
            else if (official.happiness >= 90) logs.push(`寝返り失敗(幸福度が高い)`);
            else {
              const chance = (100 - official.happiness) * clamp(act.goldSpent / 2000, 0, 1);
              if (Math.random() * 100 < chance) {
                target = { ...target, officials: target.officials.filter((o) => o.id !== official.id) };
                const limit = official.type === "civil" ? c.officials.filter((o) => o.type === "civil").length : c.officials.filter((o) => o.type === "military").length;
                if (limit < 3) c = { ...c, officials: [...c.officials, official] };
                castles[tIdx] = target;
                logs.push(`寝返り成功! ${official.name}が#${c.id}に移った`);
              } else logs.push("寝返り失敗");
            }
          } else if (act.subtype === "bandit") {
            const chance = clamp(60 - totalSoldiers(target) / 50 + act.goldSpent / 20, 5, 100);
            if (Math.random() * 100 < chance) {
              const stealPct = randInt(10, 30) / 100;
              const stolen = Math.floor(target.gold * stealPct);
              target = { ...target, gold: target.gold - stolen };
              c = { ...c, gold: c.gold + stolen };
              castles[tIdx] = target;
              logs.push(`物資強奪成功! #${target.id}から金${fmt(stolen)}を奪取`);
            } else logs.push("物資強奪失敗");
          } else if (act.subtype === "ambush") {
            const ek = edgeKey(c.id, act.targetId);
            bandits[ek] = c.ownerId!;
            logs.push(`通路#${ek}に山賊を配置(待ち伏せ)`);
          }
        }
      } else if (act.type === "dispatch") {
        const tIdx = findIdx(act.targetId);
        if (tIdx === -1) {
          logs.push(`#${c.id}: 出兵対象が見つからなかった`);
        } else if (castles[tIdx].centerType === "vacant") {
          logs.push(`#${c.id}: #${act.targetId}は空き地のため出兵は失敗した(築城で入手してください)`);
        } else if (landslides[edgeKey(c.id, act.targetId)]) {
          logs.push(`#${c.id}: 通路#${edgeKey(c.id, act.targetId)}が土砂崩れで封鎖されていたため出兵は失敗した`);
        } else {
          let target = castles[tIdx];
          const soldiers = Math.min(act.soldiers, totalSoldiers(c));
          const food = Math.min(act.food, c.food);
          if (soldiers <= 0) {
            logs.push(`#${c.id}: 出兵する兵士がおらず失敗した`);
          } else {
            const { taken: sentGroups, remaining } = takeSoldiers(c.soldiers, soldiers);
            c = { ...c, soldiers: remaining, food: c.food - food };
            if (!target.alive || totalSoldiers(target) <= 0) {
              target = { ...target, ownerId: c.ownerId, soldiers: sentGroups, centerType: undefined, banditBoss: undefined, pop: 0, food: 0, gold: 0 };
              castles[tIdx] = target;
              logs.push(`出兵成功: #${c.id} が無防備の #${target.id} を占拠した(占領直後は人口・食料・金が0)`);
            } else {
              newBattles.push({
                id: newGroupId(),
                attackerOwnerId: c.ownerId!,
                originCastleId: c.id,
                targetCastleId: target.id,
                attackerGroups: sentGroups,
                attackerFood: food,
                round: 0,
              });
              logs.push(`出兵: #${c.id} が #${target.id} を包囲した(戦闘開始、兵士${fmt(soldiers)})`);
            }
          }
        }
      } else if (act.type === "diplomacy") {
        const toPlayer = players.find((p) => p.id === act.toPlayerId);
        if (!toPlayer || !toPlayer.alive) {
          logs.push(`#${c.id}: 外交の相手が見つからなかった(脱落済みの可能性)`);
        } else {
          newTrades.push({
            id: newGroupId(),
            fromPlayerId: c.ownerId!,
            fromCastleId: c.id,
            toPlayerId: act.toPlayerId,
            offerResource: act.offerResource,
            offerAmount: act.offerAmount,
            requestResource: act.requestResource,
            requestAmount: act.requestAmount,
          });
          logs.push(`#${c.id}: ${toPlayer.name}へ外交提案を送った(${act.offerResource}${fmt(act.offerAmount)} ⇔ ${act.requestResource}${fmt(act.requestAmount)})`);
        }
      } else if (act.type === "build") {
        const tIdx = findIdx(act.targetId);
        if (tIdx === -1 || castles[tIdx].centerType !== "vacant") {
          logs.push(`#${c.id}: 築城対象の空き地が見つからなかった`);
        } else if (castles[tIdx].buildQueue) {
          logs.push(`#${c.id}: #${act.targetId}はすでに築城が進行中だった`);
        } else if (c.gold < RATES.buildCost) {
          logs.push(`#${c.id}: 築城に必要な金(${fmt(RATES.buildCost)})が不足していたため失敗した`);
        } else {
          c = { ...c, gold: c.gold - RATES.buildCost };
          castles[tIdx] = { ...castles[tIdx], buildQueue: { ownerId: c.ownerId!, readyTurn: s.turnCount + RATES.buildTurns } };
          logs.push(`#${c.id}: #${act.targetId}への築城を開始した(${RATES.buildTurns}ターン後に完成)`);
        }
      }

      const writeIdx = findIdx(c.id);
      castles[writeIdx === -1 ? idx : writeIdx] = c;
    }
  }

  castles = castles.map((c) => ({ ...c, pending: [] }));
  return { castles, players, bandits, landslides, clearQueue, newBattles, newTrades, logs };
}

/* ---------- 進行中の戦闘を1ラウンド進める(季節が進むたびに呼ばれる) ---------- */
export function advanceBattles(s: GameState): { castles: Castle[]; players: Player[]; battles: Battle[]; logs: string[] } {
  let castles = s.castles.map((c) => ({ ...c }));
  let players = s.players;
  const logs: string[] = [];
  const remainingBattles: Battle[] = [];

  for (const battle of s.battles) {
    const tIdx = castles.findIndex((c) => c.id === battle.targetCastleId);
    const oIdx = castles.findIndex((c) => c.id === battle.originCastleId);
    if (tIdx === -1) continue; // 対象城が消滅(理論上は起きない)
    let target = castles[tIdx];
    let attackerGroups = battle.attackerGroups;
    let attackerFood = battle.attackerFood;

    const atkCount = attackerGroups.reduce((s2, g) => s2 + g.count, 0);
    const defCount = totalSoldiers(target);
    if (atkCount <= 0) {
      // 前ラウンドまでに攻撃側が全滅していた(安全弁)
      continue;
    }
    if (defCount <= 0) {
      // 前ラウンドまでに防衛側が全滅していた(安全弁、通常は下記の勝敗判定で処理済み)
      const defeatedOwner = target.ownerId, wasMain = target.isMain;
      target = {
        ...target,
        ownerId: battle.attackerOwnerId,
        soldiers: attackerGroups,
        centerType: undefined,
        banditBoss: undefined,
        pop: 0, food: 0, gold: 0,
      };
      castles[tIdx] = target;
      logs.push(`出兵成功: #${battle.originCastleId} → #${target.id} を制圧!(占領直後は人口・食料・金が0)`);
      if (wasMain) {
        castles = castles.map((cc) => (cc.ownerId === defeatedOwner ? { ...cc, ownerId: battle.attackerOwnerId } : cc));
        players = players.map((pp) => (pp.id === defeatedOwner ? { ...pp, alive: false } : pp));
        logs.push(`本城が陥落したプレイヤーが脱落した`);
      }
      continue;
    }

    let atkOfficials = oIdx !== -1 ? officialBonuses(castles[oIdx]) : { alwaysSix: false, doubleDef: false, doubleDev: false, defBuffPct: 0, siegeAtkPct: 0, siegeHpPct: 0, schemeShield: false, disasterImmune: false, trainXp2: false, hpPct: 0, atkPct: 0 };
    let defOfficials = officialBonuses(target);

    // 空城のボス効果を適用
    if (target.banditBoss?.kind === "ignoreOfficials") {
      atkOfficials = { ...atkOfficials, alwaysSix: false, hpPct: 0, atkPct: 0, siegeAtkPct: 0, siegeHpPct: 0 };
    }
    if (target.banditBoss?.kind === "statBoost") {
      const pct = target.banditBoss.pct ?? 0;
      defOfficials = { ...defOfficials, hpPct: defOfficials.hpPct + pct, atkPct: defOfficials.atkPct + pct };
    }

    attackerFood -= atkCount * 0.4;
    let atkDiceMax = attackerFood <= 0 ? 4 : 6;
    if (target.banditBoss?.kind === "diceCap") atkDiceMax = Math.min(atkDiceMax, 5);
    const atkPower = powerOfGroups(attackerGroups, atkOfficials.hpPct + atkOfficials.siegeHpPct, atkOfficials.atkPct + atkOfficials.siegeAtkPct);
    const defPower = powerOfGroups(target.soldiers, defOfficials.hpPct + defOfficials.defBuffPct, defOfficials.atkPct + defOfficials.defBuffPct);
    const atkRoll = atkOfficials.alwaysSix ? 6 : randInt(1, atkDiceMax);
    const defRoll = defOfficials.alwaysSix ? 6 : randInt(1, 6);
    const effectiveDefBonus = Math.min(90, target.defBonus * (defOfficials.doubleDef ? 2 : 1));

    let defenderGroups = target.soldiers;
    if (atkRoll > defRoll) {
      const rawDmg = (atkRoll - defRoll) * atkPower.atk * (1 - effectiveDefBonus / 100);
      const avgHp = defPower.hp / Math.max(1, defCount);
      const deaths = Math.min(defCount, Math.round(rawDmg / Math.max(1, avgHp)));
      defenderGroups = killSoldiers(defenderGroups, deaths);
      attackerGroups = applyCombatXp(attackerGroups, 15);
    } else if (defRoll > atkRoll) {
      const rawDmg = (defRoll - atkRoll) * defPower.atk;
      const avgHp = atkPower.hp / Math.max(1, atkCount);
      const deaths = Math.min(atkCount, Math.round(rawDmg / Math.max(1, avgHp)));
      attackerGroups = killSoldiers(attackerGroups, deaths);
      defenderGroups = applyCombatXp(defenderGroups, 15);
    }

    const atkTotalNow = attackerGroups.reduce((s2, g) => s2 + g.count, 0);
    const defTotalNow = defenderGroups.reduce((s2, g) => s2 + g.count, 0);
    target = { ...target, soldiers: defenderGroups };
    castles[tIdx] = target;

    if (atkTotalNow <= 0) {
      logs.push(`出兵失敗: #${battle.originCastleId}軍は#${target.id}で全滅した(${battle.round + 1}ラウンド)`);
      continue; // battleを消す(remainingBattlesに入れない)
    }
    if (defTotalNow <= 0) {
      const defeatedOwner = target.ownerId, wasMain = target.isMain;
      target = {
        ...target,
        ownerId: battle.attackerOwnerId,
        soldiers: attackerGroups,
        centerType: undefined,
        banditBoss: undefined,
        pop: 0, food: 0, gold: 0,
      };
      castles[tIdx] = target;
      logs.push(`出兵成功: #${battle.originCastleId} → #${target.id} を制圧!(${battle.round + 1}ラウンド、占領直後は人口・食料・金が0)`);
      if (wasMain) {
        castles = castles.map((cc) => (cc.ownerId === defeatedOwner ? { ...cc, ownerId: battle.attackerOwnerId } : cc));
        players = players.map((pp) => (pp.id === defeatedOwner ? { ...pp, alive: false } : pp));
        logs.push(`本城が陥落したプレイヤーが脱落した`);
      }
      continue;
    }

    // 決着つかず、次のターンへ継続
    remainingBattles.push({ ...battle, attackerGroups, attackerFood, round: battle.round + 1 });
    logs.push(`#${battle.originCastleId} vs #${target.id}: 戦闘継続中(${battle.round + 1}ラウンド目、攻${fmt(atkTotalNow)} 対 防${fmt(defTotalNow)})`);
  }

  return { castles, players, battles: remainingBattles, logs };
}

/** 退却コマンド。attacker側は出撃元の城へ、defender側は指定した隣接する自城へ半数が逃げ、残り半数は敵に奪われる */
export function retreatBattle(
  state: GameState,
  battleId: string,
  side: "attacker" | "defender",
  retreatToCastleId?: number
): { state: GameState; log: string } {
  const battle = state.battles.find((b) => b.id === battleId);
  if (!battle) throw new ActionError("該当する戦闘が見つかりません");
  let castles = state.castles.map((c) => ({ ...c }));
  let players = state.players;
  const targetIdx = castles.findIndex((c) => c.id === battle.targetCastleId);
  const originIdx = castles.findIndex((c) => c.id === battle.originCastleId);
  if (targetIdx === -1) throw new ActionError("対象の城が見つかりません");

  if (side === "attacker") {
    const { half1: escaped, half2: captured } = splitHalf(battle.attackerGroups);
    if (originIdx !== -1) {
      castles[originIdx] = { ...castles[originIdx], soldiers: mergeSoldiers(castles[originIdx].soldiers, escaped) };
    }
    castles[targetIdx] = { ...castles[targetIdx], soldiers: mergeSoldiers(castles[targetIdx].soldiers, captured) };
    const battles = state.battles.filter((b) => b.id !== battleId);
    const escapedCount = escaped.reduce((s, g) => s + g.count, 0);
    const capturedCount = captured.reduce((s, g) => s + g.count, 0);
    return {
      state: { ...state, castles, battles },
      log: `#${battle.originCastleId}軍が#${battle.targetCastleId}から退却。兵士${escapedCount}が帰還、${capturedCount}が敵に降った`,
    };
  } else {
    const target = castles[targetIdx];
    if (!retreatToCastleId) throw new ActionError("退却先の城を選択してください");
    const destIdx = castles.findIndex((c) => c.id === retreatToCastleId);
    if (destIdx === -1) throw new ActionError("退却先の城が見つかりません");
    const dest = castles[destIdx];
    if (dest.ownerId !== target.ownerId) throw new ActionError("退却先は自分の城である必要があります");
    if (!target.edges.includes(retreatToCastleId)) throw new ActionError("退却先は隣接した城である必要があります");

    const { half1: escaped, half2: captured } = splitHalf(target.soldiers);
    castles[destIdx] = { ...dest, soldiers: mergeSoldiers(dest.soldiers, escaped) };
    const defeatedOwner = target.ownerId, wasMain = target.isMain;
    const newGarrison = mergeSoldiers(battle.attackerGroups, captured);
    castles[targetIdx] = { ...target, ownerId: battle.attackerOwnerId, soldiers: newGarrison, pop: 0, food: 0, gold: 0 };
    let logMsg = `#${target.id}の守備隊が#${retreatToCastleId}へ退却。#${battle.originCastleId}軍が#${target.id}を占拠した`;
    if (wasMain) {
      castles = castles.map((cc) => (cc.ownerId === defeatedOwner ? { ...cc, ownerId: battle.attackerOwnerId } : cc));
      players = players.map((pp) => (pp.id === defeatedOwner ? { ...pp, alive: false } : pp));
      logMsg += `(本城陥落によりプレイヤーが脱落)`;
    }
    const battles = state.battles.filter((b) => b.id !== battleId);
    return { state: checkGameOver({ ...state, castles, players, battles }), log: logMsg };
  }
}

/* ---------- 外交(資源交換) ---------- */
function getResourceAmount(c: Castle, r: TradeResource): number {
  if (r === "gold") return c.gold;
  if (r === "food") return c.food;
  return totalSoldiers(c);
}

function removeResource(c: Castle, r: TradeResource, amount: number): Castle {
  if (r === "gold") return { ...c, gold: c.gold - amount };
  if (r === "food") return { ...c, food: c.food - amount };
  const { remaining } = takeSoldiers(c.soldiers, Math.min(amount, totalSoldiers(c)));
  return { ...c, soldiers: remaining };
}

function addResource(c: Castle, r: TradeResource, amount: number, sourceCastle?: Castle): Castle {
  if (r === "gold") return { ...c, gold: c.gold + amount };
  if (r === "food") return { ...c, food: c.food + amount };
  // 兵士の場合、渡す側から実際に切り出した兵士グループ(レベル情報つき)をそのまま受け取る
  if (sourceCastle) {
    const { taken } = takeSoldiers(sourceCastle.soldiers, Math.min(amount, totalSoldiers(sourceCastle)));
    return { ...c, soldiers: mergeSoldiers(c.soldiers, taken) };
  }
  return c;
}

const TRADE_RESOURCE_LABEL: Record<TradeResource, string> = { gold: "金", food: "食料", soldiers: "兵士" };

/** 外交提案への応答: 承認・拒否・条件修正(修正すると相手からの新提案として立場が入れ替わる) */
export function respondTrade(
  state: GameState,
  proposalId: string,
  action: "approve" | "reject" | "counter",
  params: { respondCastleId?: number; offerResource?: TradeResource; offerAmount?: number; requestResource?: TradeResource; requestAmount?: number }
): { state: GameState; log: string } {
  const proposal = state.trades.find((t) => t.id === proposalId);
  if (!proposal) throw new ActionError("該当する提案が見つかりません");

  if (action === "reject") {
    const trades = state.trades.filter((t) => t.id !== proposalId);
    return { state: { ...state, trades }, log: `外交提案が拒否された(${TRADE_RESOURCE_LABEL[proposal.offerResource]}⇔${TRADE_RESOURCE_LABEL[proposal.requestResource]})` };
  }

  if (action === "counter") {
    if (!params.respondCastleId) throw new ActionError("提案する城を選択してください");
    const respondCastle = state.castles.find((c) => c.id === params.respondCastleId);
    if (!respondCastle || respondCastle.ownerId !== proposal.toPlayerId) throw new ActionError("自分の城を選択してください");
    const resources: TradeResource[] = ["gold", "food", "soldiers"];
    const offerResource = params.offerResource && resources.includes(params.offerResource) ? params.offerResource : proposal.requestResource;
    const requestResource = params.requestResource && resources.includes(params.requestResource) ? params.requestResource : proposal.offerResource;
    const offerAmount = Math.max(1, Math.floor(Number(params.offerAmount ?? proposal.requestAmount)));
    const requestAmount = Math.max(1, Math.floor(Number(params.requestAmount ?? proposal.offerAmount)));
    const trades = state.trades.map((t) =>
      t.id === proposalId
        ? {
            ...t,
            fromPlayerId: proposal.toPlayerId,
            fromCastleId: respondCastle.id,
            toPlayerId: proposal.fromPlayerId,
            offerResource,
            offerAmount,
            requestResource,
            requestAmount,
          }
        : t
    );
    return { state: { ...state, trades }, log: `外交の条件が修正された(${TRADE_RESOURCE_LABEL[offerResource]}${fmt(offerAmount)} ⇔ ${TRADE_RESOURCE_LABEL[requestResource]}${fmt(requestAmount)})` };
  }

  // approve
  if (!params.respondCastleId) throw new ActionError("提供する城を選択してください");
  const fromIdx = state.castles.findIndex((c) => c.id === proposal.fromCastleId);
  const toIdx = state.castles.findIndex((c) => c.id === params.respondCastleId);
  if (fromIdx === -1 || toIdx === -1) throw new ActionError("城が見つかりません");
  let fromCastle = state.castles[fromIdx];
  let toCastle = state.castles[toIdx];
  if (toCastle.ownerId !== proposal.toPlayerId) throw new ActionError("自分の城を選択してください");
  if (getResourceAmount(fromCastle, proposal.offerResource) < proposal.offerAmount) {
    throw new ActionError("相手の資源が不足しているため成立しませんでした");
  }
  if (getResourceAmount(toCastle, proposal.requestResource) < proposal.requestAmount) {
    throw new ActionError("提供する資源が不足しています");
  }

  const origFromCastle = fromCastle;
  const origToCastle = toCastle;
  toCastle = addResource(toCastle, proposal.offerResource, proposal.offerAmount, origFromCastle);
  fromCastle = removeResource(fromCastle, proposal.offerResource, proposal.offerAmount);
  fromCastle = addResource(fromCastle, proposal.requestResource, proposal.requestAmount, origToCastle);
  toCastle = removeResource(toCastle, proposal.requestResource, proposal.requestAmount);

  const castles = state.castles.map((c, i) => (i === fromIdx ? fromCastle : i === toIdx ? toCastle : c));
  const trades = state.trades.filter((t) => t.id !== proposalId);
  return {
    state: { ...state, castles, trades },
    log: `外交成立: #${fromCastle.id} ⇔ #${toCastle.id}(${TRADE_RESOURCE_LABEL[proposal.offerResource]}${fmt(proposal.offerAmount)} ⇔ ${TRADE_RESOURCE_LABEL[proposal.requestResource]}${fmt(proposal.requestAmount)})`,
  };
}

/* ---------- AIの手番(レベル1〜10で判断の賢さ/積極性が変化) ---------- */
function pickAiActionKey(c: Castle, skill: number): string {
  // skill(0.1〜1.0)が高いほど「合理的な一手」を、低いほどランダムな一手を選ぶ
  const randomPool = ["farm", "industry", "land", "train", "conscript", "invest", "hire"];
  if (Math.random() >= skill) return pick(randomPool);

  const smartPool: string[] = [];
  if (totalSoldiers(c) < 300) smartPool.push("conscript", "conscript");
  if (!c.hireQueue) smartPool.push("hire");
  if (c.gold > 3000) smartPool.push("invest", "train");
  if (c.landDev < 2) smartPool.push("land");
  smartPool.push("farm", "industry");
  return pick(smartPool);
}

export function runAiCastles(state: GameState, playerId: number): GameState {
  // 劣勢な戦闘からは撤退を検討する(高レベルほど早めに損切りする)
  for (const battle of [...state.battles]) {
    const target = state.castles.find((c) => c.id === battle.targetCastleId);
    if (!target) continue;
    const atkTotal = battle.attackerGroups.reduce((s, g) => s + g.count, 0);
    const defTotal = totalSoldiers(target);
    const player = state.players.find((p) => p.id === playerId);
    const skill = clamp(player?.aiLevel ?? 5, 1, 10) / 10;
    const retreatRatio = 0.4 - skill * 0.2; // 高レベルほど早めに撤退(Lv10:0.2〜Lv1:0.38)
    try {
      if (battle.attackerOwnerId === playerId && atkTotal < defTotal * retreatRatio) {
        state = retreatBattle(state, battle.id, "attacker").state;
        continue;
      }
      if (target.ownerId === playerId && defTotal < atkTotal * retreatRatio) {
        const dest = target.edges
          .map((eid) => state.castles.find((c) => c.id === eid))
          .find((c) => c && c.ownerId === playerId && c.alive);
        if (dest) state = retreatBattle(state, battle.id, "defender", dest.id).state;
      }
    } catch {
      // 撤退条件を満たさない場合は無視して継続
    }
  }

  // 自分宛の外交提案は、レベルが高いほど有利さを見極めて判断する(低レベルは基本拒否)
  for (const trade of [...state.trades]) {
    if (trade.toPlayerId !== playerId) continue;
    const player = state.players.find((p) => p.id === playerId);
    const skill = clamp(player?.aiLevel ?? 5, 1, 10) / 10;
    const value: Record<TradeResource, number> = { gold: 1, food: 1, soldiers: 10 };
    const offerValue = trade.offerAmount * value[trade.offerResource];
    const requestValue = trade.requestAmount * value[trade.requestResource];
    const myCastle = state.castles.find((c) => c.ownerId === playerId && c.isMain && c.alive) || state.castles.find((c) => c.ownerId === playerId && c.alive);
    try {
      if (myCastle && offerValue >= requestValue * (1.2 - skill * 0.2) && getResourceAmount(myCastle, trade.requestResource) >= trade.requestAmount) {
        state = respondTrade(state, trade.id, "approve", { respondCastleId: myCastle.id }).state;
      } else {
        state = respondTrade(state, trade.id, "reject", {}).state;
      }
    } catch {
      // 応答に失敗した場合は無視(次のターンで再判断)
    }
  }

  let castles = state.castles.map((c) => ({ ...c }));
  let ap = { ...state.ap };
  const player = state.players.find((p) => p.id === playerId);
  const level = clamp(player?.aiLevel ?? 5, 1, 10);
  const skill = level / 10; // 0.1(最弱)〜1.0(最強)
  const owned = castles.filter((c) => c.ownerId === playerId && c.alive).map((c) => c.id);

  // レベルが高いほど、迷わず攻め込める相手の範囲が広く、より多くの兵力を投入する
  const attackThreshold = 0.4 + skill * 0.35; // Lv1: 0.435 〜 Lv10: 0.75
  const sendFraction = 0.5 + skill * 0.3; // Lv1: 53% 〜 Lv10: 80%

  for (const cid of owned) {
    let remaining = ap[cid] ?? 0;
    let guard = 0;
    while (remaining > 0 && guard < 6) {
      guard++;
      const idx = castles.findIndex((c) => c.id === cid);
      const c = castles[idx];

      if (c.hireCandidates && c.hireCandidates.length) {
        const best = c.hireCandidates.reduce((a, b) => (b.star > a.star ? b : a), c.hireCandidates[0]);
        const limit = c.officials.filter((o) => o.type === best.type).length;
        const canBuy = limit < 3 && c.gold >= best.price;
        castles[idx] = {
          ...c,
          hireCandidates: null,
          officials: canBuy ? [...c.officials, best] : c.officials,
          gold: canBuy ? c.gold - best.price : c.gold,
        };
        continue;
      }

      if (state.season === 1 && remaining >= 2 && totalSoldiers(c) > 200) {
        const mySoldiers = totalSoldiers(c);
        const candidates = c.edges
          .map((eid) => castles.find((cc) => cc.id === eid))
          .filter((t): t is Castle => !!t && t.ownerId !== playerId && t.centerType !== "vacant" && totalSoldiers(t) < mySoldiers * attackThreshold);
        // 高レベルほど最も手薄な相手を的確に狙う。低レベルは手近な相手をそのまま狙う
        const weakEnemy = skill >= 0.5
          ? candidates.sort((a, b) => totalSoldiers(a) - totalSoldiers(b))[0]
          : candidates[0];
        if (weakEnemy) {
          const send = Math.floor(mySoldiers * sendFraction);
          const food = Math.floor(Math.min(c.food * 0.5, send * 2));
          castles[idx] = { ...c, pending: [...c.pending, { type: "dispatch", targetId: weakEnemy.id, soldiers: send, food }] };
          remaining -= 2;
          ap[cid] = remaining;
          continue;
        }
      }

      const key = pickAiActionKey(c, skill);
      if (key === "hire") {
        if (!c.hireQueue) castles[idx] = { ...c, hireQueue: { readyTurn: state.turnCount + 2 } };
      } else if (key === "conscript") {
        castles[idx] = { ...c, pending: [...c.pending, { type: "conscript", units: 1 }] };
      } else if (key === "train") {
        // 手持ちの兵士からランダムに1グループ選び、最大200体を訓練対象にする
        if (c.soldiers.length) {
          const g = pick(c.soldiers);
          const count = Math.min(g.count, 200);
          castles[idx] = { ...c, pending: [...c.pending, { type: "train", allocations: [{ level: g.level, count }] }] };
        } else {
          castles[idx] = { ...c, pending: [...c.pending, { type: "farm" }] };
        }
      } else if (key === "land") {
        castles[idx] = { ...c, pending: [...c.pending, { type: "land", mode: "improve" }] };
      } else {
        castles[idx] = { ...c, pending: [...c.pending, { type: key as any }] };
      }
      remaining -= 1;
      ap[cid] = remaining;
    }
  }
  return { ...state, castles, ap };
}

/* ---------- ターン終了(全プレイヤーが行動した後、季節を進める) ---------- */
export function endTurn(state: GameState): { state: GameState; logs: string[] } {
  // オート運営の城は、手番を終える前に残った行動力を自動で使い切る
  const currentPlayerId = state.players[state.activeIdx]?.id;
  let workingState = state;
  const autoLogs: string[] = [];
  if (currentPlayerId !== undefined) {
    const autoCastles = state.castles.filter(
      (c) => c.ownerId === currentPlayerId && c.alive && c.autoMode && (workingState.ap[c.id] ?? 0) > 0
    );
    for (const c of autoCastles) {
      const result = runCastleAuto(workingState, c.id);
      workingState = result.state;
      if (result.log) autoLogs.push(result.log);
    }
  }

  let next = workingState.activeIdx;
  let tries = 0;
  do {
    next = (next + 1) % workingState.players.length;
    tries++;
  } while (!workingState.players[next].alive && tries <= workingState.players.length);

  if (next <= workingState.activeIdx) {
    const seasonResult = resolveSeasonEnd(workingState);
    let newState = seasonResult.state;
    const { castles, players, bandits, landslides, clearQueue, newBattles, newTrades, logs } = resolvePendingActions(newState);
    newState = { ...newState, castles, players, bandits, landslides, clearQueue, battles: [...newState.battles, ...newBattles], trades: [...newState.trades, ...newTrades] };

    const battleResult = advanceBattles(newState);
    newState = { ...newState, castles: battleResult.castles, players: battleResult.players, battles: battleResult.battles };
    const allLogs = [...autoLogs, ...seasonResult.logs, ...logs, ...battleResult.logs];

    const season = (workingState.season + 1) % 4;
    const year = season === 0 ? workingState.year + 1 : workingState.year;
    const turnCount = workingState.turnCount + 1;
    const ap = Object.fromEntries(newState.castles.map((c) => [c.id, apForCastle(c)]));
    const finalState = { ...newState, season, year, turnCount, ap, activeIdx: next };
    return { state: checkGameOver(finalState), logs: allLogs };
  }
  return { state: checkGameOver({ ...workingState, activeIdx: next }), logs: autoLogs };
}

export function checkGameOver(state: GameState): GameState {
  const alive = state.players.filter((p) => p.alive);
  if (alive.length === 1 && state.players.length > 1) {
    return { ...state, phase: "gameover", winnerId: alive[0].id };
  }
  return state;
}
