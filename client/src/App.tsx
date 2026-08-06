import React, { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./api";
import { getSocket } from "./socket";
import {
  ACTION_LIST,
  AUTO_MODE_LABEL,
  AUTO_MODE_LIST,
  AutoMode,
  Battle,
  BUILD_COST,
  BUILD_TURNS,
  Castle,
  CASTLE_ACTIVATION_POP,
  ChatMessage,
  GameState,
  LANDSLIDE_CLEAR_COST,
  LANDSLIDE_CLEAR_TURNS,
  LobbyState,
  MAX_SOLDIER_LEVEL,
  Official,
  OFFICIAL_MOVE_FOOD_COST,
  OFFICIAL_MOVE_GOLD_COST,
  OFFICIAL_MOVE_HAPPINESS_LOSS,
  PLAYER_COLORS,
  SEASON_COLORS,
  SEASON_NAMES,
  StoredState,
  TRADE_RESOURCE_LABEL,
  TradeProposal,
  TradeResource,
  fmt,
  isLobby,
  levelMultiplier,
  recommendedAmount,
  totalSoldiers,
  xpThreshold,
  edgeKey,
} from "./types";

interface Session {
  gameId: string;
  token: string;
  seatIndex: number;
  code: string;
}

const SESSION_KEY = "castle_game_session";

function loadSession(): Session | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}
function saveSession(s: Session) {
  localStorage.setItem(SESSION_KEY, JSON.stringify(s));
}
function clearSession() {
  localStorage.removeItem(SESSION_KEY);
}

export default function App() {
  const [session, setSession] = useState<Session | null>(() => loadSession());
  const [stored, setStored] = useState<StoredState | null>(null);
  const [log, setLog] = useState<{ id: number; msg: string }[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [error, setError] = useState<string | null>(null);
  const logIdRef = useRef(0);

  const addLogs = useCallback((msgs: string[]) => {
    if (!msgs || !msgs.length) return;
    setLog((l) => [...msgs.map((m) => ({ id: logIdRef.current++, msg: m })).reverse(), ...l].slice(0, 100));
  }, []);

  // ソケット購読 + 初期状態取得
  useEffect(() => {
    if (!session) return;
    const socket = getSocket();
    socket.emit("join", session.gameId);
    const onUpdate = (payload: { state: StoredState; logs: string[] }) => {
      setStored(payload.state);
      addLogs(payload.logs);
    };
    const onChat = (message: ChatMessage) => {
      setChatMessages((prev) => [...prev, message].slice(-200));
    };
    socket.on("state:update", onUpdate);
    socket.on("chat:message", onChat);
    api.getGame(session.gameId).then((res) => {
      setStored(res.state);
      if (!isLobby(res.state) && Array.isArray((res.state as GameState).chat)) {
        setChatMessages((res.state as GameState).chat);
      }
    }).catch((e) => setError(e.message));
    return () => {
      socket.off("state:update", onUpdate);
      socket.off("chat:message", onChat);
      socket.emit("leave", session.gameId);
    };
  }, [session, addLogs]);

  function handleCreated(gameId: string, token: string, seatIndex: number, code: string) {
    const s = { gameId, token, seatIndex, code };
    saveSession(s);
    setSession(s);
  }

  function leaveGame() {
    clearSession();
    setSession(null);
    setStored(null);
    setLog([]);
    setChatMessages([]);
  }

  if (!session) return <HomeScreen onEnter={handleCreated} />;
  if (!stored) return <CenteredMessage text={error || "読み込み中..."} />;

  if (isLobby(stored)) {
    return <LobbyScreen lobby={stored} session={session} onLeave={leaveGame} />;
  }

  return <GameScreen state={stored} session={session} log={log} chatMessages={chatMessages} onLeave={leaveGame} />;
}

function CenteredMessage({ text }: { text: string }) {
  return (
    <div className="min-h-screen bg-[#1c1a17] text-[#f2ead9] flex items-center justify-center text-sm text-[#a89a80]">
      {text}
    </div>
  );
}

/* ========================================================= ホーム(作成/参加) ========================================================= */
function HomeScreen({ onEnter }: { onEnter: (gameId: string, token: string, seatIndex: number, code: string) => void }) {
  const [mode, setMode] = useState<"top" | "create" | "join">("top");
  const [name, setName] = useState("プレイヤー1");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleCreate() {
    setBusy(true); setError(null);
    try {
      const res = await api.createGame(name || "プレイヤー1");
      onEnter(res.gameId, res.token, res.seatIndex, res.code);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleJoin() {
    setBusy(true); setError(null);
    try {
      const res = await api.joinGame(code.trim().toUpperCase(), name || "プレイヤー");
      onEnter(res.gameId, res.token, res.seatIndex, code.trim().toUpperCase());
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#1c1a17] text-[#f2ead9] flex items-center justify-center p-6">
      <div className="w-full max-w-sm bg-[#2a2620] border border-[#4a4338] rounded-lg p-8">
        <h1 className="text-2xl font-bold text-[#c9a15a] mb-1">城取り戦記(仮)</h1>
        <p className="text-xs text-[#a89a80] mb-6">オンライン対戦 / ホットシート対応</p>

        <label className="block text-xs text-[#a89a80] mb-1">あなたの名前</label>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="w-full bg-[#1c1a17] border border-[#4a4338] rounded p-2 text-sm mb-4"
        />

        {mode === "top" && (
          <div className="space-y-2">
            <button onClick={() => setMode("create")} className="w-full py-2.5 rounded bg-[#c9a15a] text-[#1c1a17] font-bold text-sm">
              ルームを作成する(ホスト)
            </button>
            <button onClick={() => setMode("join")} className="w-full py-2.5 rounded border border-[#4a4338] text-sm">
              ルームコードで参加する
            </button>
          </div>
        )}

        {mode === "create" && (
          <div className="space-y-3">
            <button disabled={busy} onClick={handleCreate} className="w-full py-2.5 rounded bg-[#c9a15a] text-[#1c1a17] font-bold text-sm disabled:opacity-50">
              {busy ? "作成中..." : "このルームを作成"}
            </button>
            <button onClick={() => setMode("top")} className="w-full py-1.5 text-xs text-[#a89a80]">戻る</button>
          </div>
        )}

        {mode === "join" && (
          <div className="space-y-3">
            <label className="block text-xs text-[#a89a80] mb-1">ルームコード(5文字)</label>
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              maxLength={5}
              className="w-full bg-[#1c1a17] border border-[#4a4338] rounded p-2 text-sm tracking-widest text-center"
              placeholder="ABCDE"
            />
            <button disabled={busy || code.length < 5} onClick={handleJoin} className="w-full py-2.5 rounded bg-[#c9a15a] text-[#1c1a17] font-bold text-sm disabled:opacity-50">
              {busy ? "参加中..." : "参加する"}
            </button>
            <button onClick={() => setMode("top")} className="w-full py-1.5 text-xs text-[#a89a80]">戻る</button>
          </div>
        )}

        {error && <div className="mt-4 text-xs text-[#c0392b]">{error}</div>}
      </div>
    </div>
  );
}

/* ========================================================= ロビー(待機画面) ========================================================= */
function LobbyScreen({ lobby, session, onLeave }: { lobby: LobbyState; session: Session; onLeave: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isHost = session.seatIndex === 0;

  async function addAi() {
    setBusy(true); setError(null);
    try { await api.addAi(session.gameId, session.token); } catch (e: any) { setError(e.message); } finally { setBusy(false); }
  }
  async function setLevel(seatIndex: number, level: number) {
    try { await api.setAiLevel(session.gameId, session.token, seatIndex, level); } catch (e: any) { setError(e.message); }
  }
  async function start() {
    setBusy(true); setError(null);
    try { await api.startGame(session.gameId, session.token); } catch (e: any) { setError(e.message); } finally { setBusy(false); }
  }

  return (
    <div className="min-h-screen bg-[#1c1a17] text-[#f2ead9] flex items-center justify-center p-6">
      <div className="w-full max-w-sm bg-[#2a2620] border border-[#4a4338] rounded-lg p-8">
        <h1 className="text-xl font-bold text-[#c9a15a] mb-1">ルーム待機中</h1>
        <div className="text-xs text-[#a89a80] mb-6">
          ルームコード: <span className="text-[#f2ead9] font-mono text-base tracking-widest">{session.code}</span>
          <div className="mt-1">このコードを他のプレイヤーに共有してください</div>
        </div>

        <div className="space-y-2 mb-6">
          {lobby.seats.map((s, i) => (
            <div key={s.seatIndex} className="bg-[#221f1a] px-3 py-2 rounded">
              <div className="flex items-center gap-3">
                <span className="w-3 h-3 rounded-full" style={{ background: PLAYER_COLORS[i % PLAYER_COLORS.length] }} />
                <span className="flex-1 text-sm">{s.name}{s.seatIndex === session.seatIndex ? "(あなた)" : ""}</span>
                {s.isAI && <span className="text-[10px] px-2 py-0.5 rounded border border-[#7fb3a3] text-[#7fb3a3]">AI Lv.{s.aiLevel}</span>}
                {s.seatIndex === 0 && <span className="text-[10px] px-2 py-0.5 rounded border border-[#c9a15a] text-[#c9a15a]">ホスト</span>}
              </div>
              {s.isAI && isHost && (
                <div className="flex items-center gap-2 mt-2 pl-6">
                  <span className="text-[10px] text-[#8a7f68] w-10">弱い</span>
                  <input
                    type="range" min={1} max={10} value={s.aiLevel}
                    onChange={(e) => setLevel(s.seatIndex, +e.target.value)}
                    className="flex-1"
                  />
                  <span className="text-[10px] text-[#8a7f68] w-10 text-right">強い</span>
                  <span className="text-xs text-[#c9a15a] w-6 text-right">{s.aiLevel}</span>
                </div>
              )}
            </div>
          ))}
        </div>

        {isHost ? (
          <div className="space-y-2">
            <button disabled={busy || lobby.seats.length >= 4} onClick={addAi} className="w-full py-2 rounded border border-[#4a4338] text-sm disabled:opacity-40">
              AIプレイヤーを追加
            </button>
            <button disabled={busy || lobby.seats.length < 2} onClick={start} className="w-full py-2.5 rounded bg-[#c9a15a] text-[#1c1a17] font-bold text-sm disabled:opacity-40">
              ゲーム開始({lobby.seats.length}人)
            </button>
          </div>
        ) : (
          <div className="text-xs text-[#a89a80] text-center">ホストの開始を待っています...</div>
        )}
        {error && <div className="mt-3 text-xs text-[#c0392b]">{error}</div>}
        <button onClick={onLeave} className="w-full mt-4 py-1.5 text-xs text-[#8a7f68]">ルームを離れる</button>
      </div>
    </div>
  );
}

/* ========================================================= ゲーム画面 ========================================================= */
function GameScreen({ state, session, log, chatMessages, onLeave }: { state: GameState; session: Session; log: { id: number; msg: string }[]; chatMessages: ChatMessage[]; onLeave: () => void }) {
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [modal, setModal] = useState<{ type: string; castleId: number } | null>(null);
  const [officialModal, setOfficialModal] = useState<{ castleId: number; officialId: string } | null>(null);
  const [showRulebook, setShowRulebook] = useState(false);
  const [showChat, setShowChat] = useState(false);
  const [confirmModal, setConfirmModal] = useState<"surrender" | "reset" | null>(null);
  const [chatInput, setChatInput] = useState("");
  const [chatTab, setChatTab] = useState<"global" | number>("global");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const mySeatIndex = session.seatIndex;
  const me = state.players.find((p) => p.id === mySeatIndex)!;
  const isHost = mySeatIndex === 0;
  const activePlayer = state.players[state.activeIdx];
  const isMyTurn = activePlayer?.id === mySeatIndex;
  const myCastles = state.castles.filter((c) => c.ownerId === mySeatIndex && c.alive);

  const selected = state.castles.find((c) => c.id === selectedId) || null;
  const pendingHire = isMyTurn ? myCastles.find((c) => c.hireCandidates !== null && c.hireCandidates !== undefined) : undefined;

  const myBattles = state.battles.filter(
    (b) => b.attackerOwnerId === mySeatIndex || state.castles.find((c) => c.id === b.targetCastleId)?.ownerId === mySeatIndex
  );
  const incomingTrades = state.trades.filter((t) => t.toPlayerId === mySeatIndex);
  const outgoingTrades = state.trades.filter((t) => t.fromPlayerId === mySeatIndex);

  async function runAction<T>(fn: () => Promise<T>) {
    setBusy(true); setError(null);
    try { await fn(); } catch (e: any) { setError(e.message); } finally { setBusy(false); }
  }

  async function retreat(battleId: string, retreatToCastleId?: number) {
    await runAction(() => api.retreatBattle(session.gameId, session.token, battleId, retreatToCastleId));
  }

  async function doSurrender() {
    await runAction(() => api.surrender(session.gameId, session.token));
    setConfirmModal(null);
  }

  async function doReset() {
    await runAction(() => api.reset(session.gameId, session.token));
    setConfirmModal(null);
  }

  async function sendChat() {
    const text = chatInput.trim();
    if (!text) return;
    setChatInput("");
    try { await api.sendChat(session.gameId, session.token, text, chatTab === "global" ? undefined : chatTab); } catch (e: any) { setError(e.message); }
  }

  if (state.phase === "gameover") {
    const winner = state.players.find((p) => p.id === state.winnerId);
    return (
      <div className="min-h-screen bg-[#1c1a17] text-[#f2ead9] flex flex-col items-center justify-center gap-6">
        <div className="text-sm tracking-widest text-[#c9a15a]">GAME OVER</div>
        <div className="text-4xl font-bold" style={{ color: winner ? PLAYER_COLORS[winner.id % PLAYER_COLORS.length] : "#fff" }}>
          {winner ? `${winner.name} の勝利` : "終了"}
        </div>
        <div className="flex gap-3 mt-4">
          {isHost && (
            <button onClick={() => setConfirmModal("reset")} className="px-6 py-2 rounded bg-[#c9a15a] text-[#1c1a17] font-bold">
              もう一度あそぶ(ロビーへ)
            </button>
          )}
          <button onClick={onLeave} className="px-6 py-2 rounded border border-[#c9a15a] text-[#c9a15a]">ルームを離れる</button>
        </div>
        {confirmModal && (
          <ConfirmModal
            title="ゲームをリセットしますか?"
            message="全員がロビーに戻ります。よろしいですか?"
            onCancel={() => setConfirmModal(null)}
            onConfirm={doReset}
          />
        )}
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#1c1a17] text-[#f2ead9] flex flex-col">
      <div className="flex items-center justify-between px-4 py-3 border-b border-[#4a4338] bg-[#221f1a]">
        <div className="flex items-center gap-4">
          <span className="text-[#c9a15a] font-bold">城取り戦記</span>
          <span className="text-sm text-[#a89a80]">
            {state.year}年目 / <span style={{ color: SEASON_COLORS[state.season] }}>{SEASON_NAMES[state.season]}</span>
          </span>
          <button onClick={() => setShowRulebook(true)} className="text-xs px-2 py-1 rounded border border-[#4a4338] text-[#a89a80]">
            ルールブック
          </button>
          <button onClick={() => setShowChat((v) => !v)} className="text-xs px-2 py-1 rounded border border-[#4a4338] text-[#a89a80]">
            チャット
          </button>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-sm" style={{ color: activePlayer ? PLAYER_COLORS[activePlayer.id % PLAYER_COLORS.length] : "#fff" }}>
            ● {activePlayer?.name}{activePlayer?.isAI ? "(AI思考中...)" : isMyTurn ? "の手番(あなた)" : "の手番"}
          </span>
          {isMyTurn && !me.isAI && (
            <button
              disabled={busy}
              onClick={() => runAction(() => api.endTurn(session.gameId, session.token))}
              className="px-4 py-1.5 rounded bg-[#c9a15a] text-[#1c1a17] text-sm font-bold disabled:opacity-50"
            >
              ターン終了
            </button>
          )}
          {me.alive && !me.isAI && (
            <button
              disabled={busy}
              onClick={() => setConfirmModal("surrender")}
              className="text-xs px-3 py-1.5 rounded border border-[#c0392b] text-[#c0392b] disabled:opacity-40"
            >
              降参
            </button>
          )}
          {isHost && (
            <button
              disabled={busy}
              onClick={() => setConfirmModal("reset")}
              className="text-xs px-3 py-1.5 rounded border border-[#8a7f68] text-[#8a7f68] disabled:opacity-40"
            >
              リセット
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-1 overflow-hidden">
        <MapView state={state} selectedId={selectedId} onSelect={setSelectedId} />
        <SidePanel
          state={state}
          selected={selected}
          isMyTurn={isMyTurn}
          mySeatIndex={mySeatIndex}
          onAction={(key) => {
            if (!selected) return;
            if (["farm", "industry"].includes(key)) {
              runAction(() => api.doAction(session.gameId, session.token, selected.id, key));
            } else {
              setModal({ type: key, castleId: selected.id });
            }
          }}
          onOfficialClick={(officialId) => selected && setOfficialModal({ castleId: selected.id, officialId })}
          onSetAuto={(mode) => selected && runAction(() => api.setAutoMode(session.gameId, session.token, selected.id, mode))}
        />
      </div>

      {myBattles.length > 0 && (
        <BattlePanel battles={myBattles} state={state} mySeatIndex={mySeatIndex} onRetreat={retreat} />
      )}

      {(incomingTrades.length > 0 || outgoingTrades.length > 0) && (
        <TradePanel
          incoming={incomingTrades}
          outgoing={outgoingTrades}
          state={state}
          mySeatIndex={mySeatIndex}
          onRespond={(proposalId, action, params) =>
            runAction(() => api.respondTrade(session.gameId, session.token, proposalId, action, params))
          }
        />
      )}

      <div className="h-24 border-t border-[#4a4338] bg-[#141210] overflow-auto px-4 py-2 text-xs text-[#a89a80] space-y-0.5">
        {error && <div className="text-[#c0392b]">{error}</div>}
        {log.map((l) => <div key={l.id}>{l.msg}</div>)}
      </div>

      {modal && (
        <ActionModal
          modal={modal}
          state={state}
          onClose={() => setModal(null)}
          onSubmit={(action, params) => runAction(() => api.doAction(session.gameId, session.token, modal.castleId, action, params))}
        />
      )}

      {!modal && officialModal && (
        <OfficialModal
          castle={state.castles.find((c) => c.id === officialModal.castleId)!}
          official={state.castles.find((c) => c.id === officialModal.castleId)?.officials.find((o) => o.id === officialModal.officialId) || null}
          currentYear={state.year}
          onClose={() => setOfficialModal(null)}
          onDismiss={() => { runAction(() => api.dismissOfficial(session.gameId, session.token, officialModal.castleId, officialModal.officialId)); setOfficialModal(null); }}
          onGift={(amount) => runAction(() => api.giftOfficial(session.gameId, session.token, officialModal.castleId, officialModal.officialId, amount))}
        />
      )}

      {!modal && !officialModal && pendingHire && (
        <HireModal
          castle={pendingHire}
          onPick={(off) => runAction(() => api.hireOfficial(session.gameId, session.token, pendingHire.id, off ? off.id : null))}
        />
      )}

      {showRulebook && <RulebookModal onClose={() => setShowRulebook(false)} />}

      {showChat && (
        <ChatPanel
          messages={chatMessages}
          players={state.players}
          mySeatIndex={mySeatIndex}
          input={chatInput}
          onInputChange={setChatInput}
          onSend={sendChat}
          onClose={() => setShowChat(false)}
          activeTab={chatTab}
          onTabChange={setChatTab}
        />
      )}

      {confirmModal && (
        <ConfirmModal
          title={confirmModal === "surrender" ? "降参しますか?" : "ゲームをリセットしますか?"}
          message={
            confirmModal === "surrender"
              ? "降参すると、あなたは脱落し元に戻せません。よろしいですか?"
              : "ゲームの進行状況はすべて失われ、全員がロビーに戻ります。よろしいですか?"
          }
          onCancel={() => setConfirmModal(null)}
          onConfirm={confirmModal === "surrender" ? doSurrender : doReset}
        />
      )}
    </div>
  );
}

function useTerrain(seedKey: number) {
  return React.useMemo(() => {
    // ゲームごとに一度だけ生成する演出用の地形(ゲームプレイには影響しない)
    let s = seedKey * 9301 + 49297;
    const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
    const mountains = Array.from({ length: 6 }, () => ({ x: 40 + rnd() * 780, y: 30 + rnd() * 100, r: 14 + rnd() * 10 }));
    const forests = Array.from({ length: 24 }, () => ({ x: 20 + rnd() * 820, y: 20 + rnd() * 560, r: 5 + rnd() * 4 }));
    const riverPoints: [number, number][] = [];
    let rx = 60, ry = 560;
    for (let i = 0; i < 8; i++) {
      riverPoints.push([rx, ry]);
      rx += 90 + rnd() * 40;
      ry -= 60 + rnd() * 30;
    }
    return { mountains, forests, riverPoints };
  }, [seedKey]);
}

function MapView({ state, selectedId, onSelect }: { state: GameState; selectedId: number | null; onSelect: (id: number) => void }) {
  const terrain = useTerrain(state.castles.length * 7 + state.players.length);
  const riverPath = terrain.riverPoints.map((p, i) => (i === 0 ? `M${p[0]},${p[1]}` : `L${p[0]},${p[1]}`)).join(" ");
  return (
    <div className="flex-[2] overflow-auto bg-[#141210] relative">
      <svg viewBox="0 0 860 600" className="w-full h-full">
        {/* 地形装飾(演出のみ、ゲームには影響しない) */}
        <path d={riverPath} stroke="#2c4a5e" strokeWidth={10} fill="none" opacity={0.5} strokeLinecap="round" />
        {terrain.forests.map((f, i) => (
          <circle key={`f${i}`} cx={f.x} cy={f.y} r={f.r} fill="#2f4a34" opacity={0.55} />
        ))}
        {terrain.mountains.map((m, i) => (
          <polygon key={`m${i}`} points={`${m.x - m.r},${m.y + m.r} ${m.x},${m.y - m.r} ${m.x + m.r},${m.y + m.r}`} fill="#3a3530" opacity={0.6} />
        ))}

        {state.castles.map((c) =>
          c.edges.map((eid) => {
            if (eid < c.id) return null;
            const t = state.castles.find((cc) => cc.id === eid);
            if (!t) return null;
            const ek = `${c.id}-${eid}`;
            const hasBandit = state.bandits[ek] !== undefined;
            const isBlocked = !!state.landslides[ek];
            return (
              <g key={ek}>
                <line x1={c.x} y1={c.y} x2={t.x} y2={t.y}
                  stroke={isBlocked ? "#8a5a2b" : hasBandit ? "#7d3c98" : "#4a4338"}
                  strokeWidth={isBlocked ? 4 : hasBandit ? 3 : 2}
                  strokeDasharray={isBlocked ? "2 5" : hasBandit ? "6 4" : undefined} />
                {isBlocked && (
                  <text x={(c.x + t.x) / 2} y={(c.y + t.y) / 2} textAnchor="middle" fontSize="10" fill="#c9a15a">⛔</text>
                )}
              </g>
            );
          })
        )}
        {state.castles.map((c) => {
          const owner = state.players.find((p) => p.id === c.ownerId);
          const isSel = selectedId === c.id;
          const underSiege = state.battles.some((b) => b.targetCastleId === c.id);
          return (
            <g key={c.id} onClick={() => onSelect(c.id)} className="cursor-pointer">
              {underSiege && (
                <rect
                  x={c.x - (c.isMain ? 27 : 21)} y={c.y - (c.isMain ? 27 : 21)}
                  width={c.isMain ? 54 : 42} height={c.isMain ? 54 : 42}
                  rx={7} fill="none" stroke="#c0392b" strokeWidth={2} strokeDasharray="4 3"
                />
              )}
              <rect
                x={c.x - (c.isMain ? 22 : 16)} y={c.y - (c.isMain ? 22 : 16)}
                width={c.isMain ? 44 : 32} height={c.isMain ? 44 : 32}
                rx={5}
                fill={c.centerType === "bandit" ? "#5c1f1f" : c.centerType === "vacant" ? "#2a2620" : owner ? PLAYER_COLORS[owner.id % PLAYER_COLORS.length] : "#333"}
                stroke={isSel ? "#f2ead9" : c.centerType === "vacant" ? "#665f50" : "#1c1a17"}
                strokeWidth={isSel ? 3 : 1.5}
                strokeDasharray={c.centerType === "vacant" ? "4 3" : undefined}
                opacity={owner && !owner.alive ? 0.3 : 0.9}
              />
              {c.isMain && <text x={c.x} y={c.y - (c.isMain ? 27 : 21)} textAnchor="middle" fontSize="9" fill="#c9a15a">本城</text>}
              {c.centerType === "bandit" && <text x={c.x} y={c.y - 21} textAnchor="middle" fontSize="9" fill="#e0a0a0">空城</text>}
              {c.centerType === "vacant" && <text x={c.x} y={c.y - 21} textAnchor="middle" fontSize="9" fill="#8a7f68">空き地</text>}
              <text x={c.x} y={c.y + 3} textAnchor="middle" fontSize="10" fill="#f2ead9" fontWeight="bold">#{c.id}</text>
              {c.centerType !== "vacant" && (
                <text x={c.x} y={c.y + (c.isMain ? 34 : 27)} textAnchor="middle" fontSize="8" fill="#a89a80">兵{fmt(totalSoldiers(c))}</text>
              )}
              {c.buildQueue && (
                <text x={c.x} y={c.y + 27} textAnchor="middle" fontSize="8" fill="#c9a15a">築城中</text>
              )}
            </g>
          );
        })}
      </svg>
      <div className="absolute bottom-2 left-2 text-[10px] text-[#665f50] space-y-0.5">
        <div>紫の破線=山賊の待ち伏せ配置 / 茶色の太線⛔=土砂崩れで封鎖中</div>
        <div>暗赤=空城(山賊が占拠) / 破線グレー=空き地(築城可能)</div>
      </div>
    </div>
  );
}

/* ========================================================= 進行中の戦闘パネル ========================================================= */
function BattlePanel({
  battles, state, mySeatIndex, onRetreat,
}: { battles: Battle[]; state: GameState; mySeatIndex: number; onRetreat: (battleId: string, retreatToCastleId?: number) => void }) {
  const [destChoice, setDestChoice] = useState<Record<string, number>>({});

  return (
    <div className="border-t border-[#4a4338] bg-[#221f1a] px-4 py-2 space-y-2 max-h-40 overflow-auto">
      {battles.map((b) => {
        const target = state.castles.find((c) => c.id === b.targetCastleId);
        if (!target) return null;
        const isAttacker = b.attackerOwnerId === mySeatIndex;
        const atkTotal = b.attackerGroups.reduce((s, g) => s + g.count, 0);
        const defTotal = totalSoldiers(target);
        const originName = state.castles.find((c) => c.id === b.originCastleId);
        const ownFriendlyNeighbors = isAttacker ? [] : target.edges
          .map((eid) => state.castles.find((c) => c.id === eid))
          .filter((c): c is Castle => !!c && c.ownerId === mySeatIndex && c.alive);

        return (
          <div key={b.id} className="flex items-center justify-between text-xs bg-[#141210] rounded px-3 py-2">
            <div>
              <div className="text-[#c9a15a]">#{b.originCastleId}({originName ? state.players.find((p) => p.id === originName.ownerId)?.name : "?"}) が #{b.targetCastleId} を包囲中(第{b.round + 1}ラウンド)</div>
              <div className="text-[#a89a80]">攻撃側 兵{fmt(atkTotal)} / 防衛側 兵{fmt(defTotal)}{isAttacker ? "(あなたは攻撃側)" : "(あなたは防衛側)"}</div>
            </div>
            <div className="flex items-center gap-2">
              {!isAttacker && ownFriendlyNeighbors.length > 0 && (
                <select
                  value={destChoice[b.id] ?? ownFriendlyNeighbors[0].id}
                  onChange={(e) => setDestChoice((prev) => ({ ...prev, [b.id]: +e.target.value }))}
                  className="bg-[#1c1a17] border border-[#4a4338] rounded p-1 text-[10px]"
                >
                  {ownFriendlyNeighbors.map((n) => <option key={n.id} value={n.id}>#{n.id}へ退却</option>)}
                </select>
              )}
              <button
                onClick={() => onRetreat(b.id, isAttacker ? undefined : (destChoice[b.id] ?? ownFriendlyNeighbors[0]?.id))}
                disabled={!isAttacker && ownFriendlyNeighbors.length === 0}
                className="px-2 py-1 rounded border border-[#c0392b] text-[#c0392b] text-[10px] disabled:opacity-40"
              >
                退却
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* ========================================================= 外交(資源交換)パネル ========================================================= */
function TradePanel({
  incoming, outgoing, state, mySeatIndex, onRespond,
}: {
  incoming: TradeProposal[]; outgoing: TradeProposal[]; state: GameState; mySeatIndex: number;
  onRespond: (proposalId: string, action: "approve" | "reject" | "counter", params: any) => void;
}) {
  const myCastles = state.castles.filter((c) => c.ownerId === mySeatIndex && c.alive);
  const [editing, setEditing] = useState<string | null>(null);
  const [castleChoice, setCastleChoice] = useState<Record<string, number>>({});
  const [counterOffer, setCounterOffer] = useState<Record<string, { resource: TradeResource; amount: number }>>({});
  const [counterRequest, setCounterRequest] = useState<Record<string, { resource: TradeResource; amount: number }>>({});

  function playerName(id: number) {
    return state.players.find((p) => p.id === id)?.name || "?";
  }

  return (
    <div className="border-t border-[#4a4338] bg-[#221f1a] px-4 py-2 space-y-2 max-h-56 overflow-auto">
      {incoming.map((t) => {
        const chosenCastle = castleChoice[t.id] ?? myCastles[0]?.id;
        const recOffer = recommendedAmount(t.requestResource, t.requestAmount, t.offerResource);
        const co = counterOffer[t.id] ?? { resource: t.requestResource, amount: t.requestAmount };
        const cr = counterRequest[t.id] ?? { resource: t.offerResource, amount: t.offerAmount };
        return (
          <div key={t.id} className="bg-[#141210] rounded px-3 py-2 text-xs">
            <div className="text-[#c9a15a] mb-1">{playerName(t.fromPlayerId)}からの外交提案</div>
            <div className="text-[#f2ead9] mb-1">
              相手が渡す: {TRADE_RESOURCE_LABEL[t.offerResource]}{fmt(t.offerAmount)} ⇔ あなたが渡す: {TRADE_RESOURCE_LABEL[t.requestResource]}{fmt(t.requestAmount)}
            </div>
            <div className="text-[10px] text-[#8a7f68] mb-2">
              目安レート: {TRADE_RESOURCE_LABEL[t.requestResource]}{fmt(t.requestAmount)}なら{TRADE_RESOURCE_LABEL[t.offerResource]}{fmt(recOffer)}程度が相場です
            </div>
            {editing !== t.id ? (
              <div className="flex flex-wrap items-center gap-2">
                <select value={chosenCastle} onChange={(e) => setCastleChoice((p) => ({ ...p, [t.id]: +e.target.value }))} className="bg-[#1c1a17] border border-[#4a4338] rounded p-1 text-[10px]">
                  {myCastles.map((c) => <option key={c.id} value={c.id}>#{c.id}で応じる</option>)}
                </select>
                <button onClick={() => onRespond(t.id, "approve", { respondCastleId: chosenCastle })} className="px-2 py-1 rounded bg-[#c9a15a] text-[#1c1a17] text-[10px] font-bold">承認</button>
                <button onClick={() => setEditing(t.id)} className="px-2 py-1 rounded border border-[#8a7f68] text-[#8a7f68] text-[10px]">条件修正</button>
                <button onClick={() => onRespond(t.id, "reject", {})} className="px-2 py-1 rounded border border-[#c0392b] text-[#c0392b] text-[10px]">拒否</button>
              </div>
            ) : (
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] text-[#8a7f68] w-16">あなたが渡す</span>
                  <select value={co.resource} onChange={(e) => setCounterOffer((p) => ({ ...p, [t.id]: { ...co, resource: e.target.value as TradeResource } }))} className="bg-[#1c1a17] border border-[#4a4338] rounded p-1 text-[10px]">
                    <option value="gold">金</option><option value="food">食料</option><option value="soldiers">兵士</option>
                  </select>
                  <input type="number" min={1} value={co.amount} onChange={(e) => setCounterOffer((p) => ({ ...p, [t.id]: { ...co, amount: +e.target.value } }))} className="w-20 bg-[#1c1a17] border border-[#4a4338] rounded p-1 text-[10px]" />
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] text-[#8a7f68] w-16">相手が渡す</span>
                  <select value={cr.resource} onChange={(e) => setCounterRequest((p) => ({ ...p, [t.id]: { ...cr, resource: e.target.value as TradeResource } }))} className="bg-[#1c1a17] border border-[#4a4338] rounded p-1 text-[10px]">
                    <option value="gold">金</option><option value="food">食料</option><option value="soldiers">兵士</option>
                  </select>
                  <input type="number" min={1} value={cr.amount} onChange={(e) => setCounterRequest((p) => ({ ...p, [t.id]: { ...cr, amount: +e.target.value } }))} className="w-20 bg-[#1c1a17] border border-[#4a4338] rounded p-1 text-[10px]" />
                </div>
                <div className="flex items-center gap-2">
                  <select value={chosenCastle} onChange={(e) => setCastleChoice((p) => ({ ...p, [t.id]: +e.target.value }))} className="bg-[#1c1a17] border border-[#4a4338] rounded p-1 text-[10px]">
                    {myCastles.map((c) => <option key={c.id} value={c.id}>#{c.id}で提案</option>)}
                  </select>
                  <button
                    onClick={() => {
                      onRespond(t.id, "counter", {
                        respondCastleId: chosenCastle,
                        offerResource: co.resource, offerAmount: co.amount,
                        requestResource: cr.resource, requestAmount: cr.amount,
                      });
                      setEditing(null);
                    }}
                    className="px-2 py-1 rounded bg-[#c9a15a] text-[#1c1a17] text-[10px] font-bold"
                  >この条件で提案し直す</button>
                  <button onClick={() => setEditing(null)} className="px-2 py-1 rounded border border-[#4a4338] text-[#a89a80] text-[10px]">キャンセル</button>
                </div>
              </div>
            )}
          </div>
        );
      })}
      {outgoing.map((t) => (
        <div key={t.id} className="bg-[#141210] rounded px-3 py-2 text-xs text-[#8a7f68]">
          {playerName(t.toPlayerId)}への提案(返答待ち): {TRADE_RESOURCE_LABEL[t.offerResource]}{fmt(t.offerAmount)} ⇔ {TRADE_RESOURCE_LABEL[t.requestResource]}{fmt(t.requestAmount)}
        </div>
      ))}
    </div>
  );
}

function StatRow({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="flex justify-between items-baseline py-0.5 border-b border-[#2a2620]">
      <span className="text-[#a89a80]">{label}</span>
      <span className="text-right">
        <span className="text-[#f2ead9] font-mono">{value}</span>
        {sub && <span className="text-[10px] text-[#8a7f68] ml-1">{sub}</span>}
      </span>
    </div>
  );
}

function officialSummary(castle: Castle) {
  let civilFood = 0, civilGold = 0, civilPop = 0, hpPct = 0, atkPct = 0, doubleDef = false, doubleDev = false, defBuffPct = 0, siegeAtkPct = 0, siegeHpPct = 0, schemeShield = false;
  for (const o of castle.officials) {
    const eff: any = o.effect;
    if (eff.resource === "food") civilFood += eff.pct;
    else if (eff.resource === "gold") civilGold += eff.pct;
    else if (eff.resource === "pop") civilPop += eff.pct;
    else if (eff.stat === "hp") hpPct += eff.pct;
    else if (eff.stat === "atk") atkPct += eff.pct;
    else if (eff.special === "defx2") doubleDef = true;
    else if (eff.special === "devx2") doubleDev = true;
    else if (eff.special === "defbuff30") defBuffPct += 30;
    else if (eff.special === "defcombo") { doubleDef = true; defBuffPct += 30; }
    else if (eff.special === "atkbuff") { siegeAtkPct += 100; siegeHpPct -= 20; }
    else if (eff.special === "schemeShield") schemeShield = true;
  }
  return { civilFood, civilGold, civilPop, hpPct, atkPct, doubleDef, doubleDev, defBuffPct, siegeAtkPct, siegeHpPct, schemeShield };
}

function AutoModeControl({ selected, onSetAuto }: { selected: Castle; onSetAuto: (mode: AutoMode | null) => void }) {
  const [open, setOpen] = useState(!!selected.autoMode);
  const current = selected.autoMode ?? null;
  return (
    <div className="mb-3">
      {current ? (
        <div className="text-[10px] text-[#7fb3a3] mb-1">この城はオート運営中です。設定を変えるにはタップしてください。</div>
      ) : null}
      <button
        onClick={() => setOpen((v) => !v)}
        className={`text-xs px-2 py-1 rounded border ${current ? "border-[#7fb3a3] text-[#7fb3a3]" : "border-[#4a4338] text-[#a89a80]"}`}
      >
        オート{current ? `: ${AUTO_MODE_LABEL[current]}` : "(オフ)"}
      </button>
      {open && (
        <div className="mt-2 space-y-1 bg-[#221f1a] rounded p-2">
          <div className="text-[10px] text-[#8a7f68] mb-1">
            方針を選ぶと、残った行動力をその方針で自動的に使います。雇用・外交・謀略・出兵は行いません。
          </div>
          {AUTO_MODE_LIST.map((m) => (
            <button
              key={m}
              onClick={() => { onSetAuto(m); setOpen(false); }}
              className={`w-full text-left text-xs px-2 py-1 rounded border ${current === m ? "border-[#7fb3a3] text-[#7fb3a3]" : "border-[#4a4338] text-[#f2ead9]"}`}
            >
              {AUTO_MODE_LABEL[m]}
            </button>
          ))}
          <button
            onClick={() => { onSetAuto(null); setOpen(false); }}
            className="w-full text-left text-xs px-2 py-1 rounded border border-[#c0392b] text-[#c0392b]"
          >
            オートを解除(手動に戻す)
          </button>
        </div>
      )}
    </div>
  );
}

function SidePanel({
  state, selected, isMyTurn, mySeatIndex, onAction, onOfficialClick, onSetAuto,
}: {
  state: GameState; selected: Castle | null; isMyTurn: boolean; mySeatIndex: number;
  onAction: (key: string) => void; onOfficialClick: (officialId: string) => void; onSetAuto: (mode: AutoMode | null) => void;
}) {
  if (!selected) return <div className="flex-1 border-l border-[#4a4338] p-4 text-sm text-[#a89a80]">城を選択してください</div>;

  if (selected.centerType === "bandit") {
    return (
      <div className="flex-1 border-l border-[#4a4338] p-4 overflow-auto text-sm">
        <div className="font-bold text-[#e0a0a0] mb-1">#{selected.id} 空城(山賊が占拠)</div>
        <div className="text-xs text-[#a89a80] mb-3">出兵して倒すと自分の城にできます(占領直後は人口・食料・金が0になります)</div>
        <StatRow label="山賊兵" value={fmt(totalSoldiers(selected))} />
        {selected.soldiers.length > 0 && (
          <div className="mt-1 mb-2 text-[10px] text-[#8a7f68] space-y-0.5">
            {[...selected.soldiers].sort((a, b) => b.level - a.level).map((g) => (
              <div key={g.id}>Lv{g.level}({fmt(g.count)}体) 倍率×{levelMultiplier(g.level).toFixed(1)}</div>
            ))}
          </div>
        )}
        {selected.gold > 0 && <StatRow label="金(制圧後に入手)" value={fmt(selected.gold)} />}
        {selected.banditBoss && (
          <div className="mt-3 text-xs bg-[#221f1a] rounded p-2">
            <div className="text-[#c9a15a] mb-1">ボスの特殊効果</div>
            <div className="text-[#d9cbb0]">{selected.banditBoss.desc}</div>
          </div>
        )}
      </div>
    );
  }

  if (selected.centerType === "vacant") {
    const builder = selected.buildQueue ? state.players.find((p) => p.id === selected.buildQueue!.ownerId) : null;
    return (
      <div className="flex-1 border-l border-[#4a4338] p-4 overflow-auto text-sm">
        <div className="font-bold text-[#8a7f68] mb-1">#{selected.id} 空き地</div>
        {selected.buildQueue ? (
          <div className="text-xs text-[#c9a15a]">{builder?.name || "誰か"}が築城中です</div>
        ) : (
          <div className="text-xs text-[#a89a80]">
            隣接する自分の城から「築城」(金{fmt(BUILD_COST)}、{BUILD_TURNS}ターン)を実行すると、この土地に新しい城を築けます。
          </div>
        )}
      </div>
    );
  }

  const owner = state.players.find((p) => p.id === selected.ownerId);
  const isMine = isMyTurn && owner?.id === mySeatIndex;
  const isOwner = owner?.id === mySeatIndex && !owner?.isAI;
  const ap = state.ap[selected.id] ?? 0;
  const bonuses = officialSummary(selected);

  const foodPct = selected.foodBonus + (selected.pendingFoodMod || 0);
  const foodRate = 0.5 * Math.max(0, 1 + foodPct / 100);
  const foodProduced = selected.pop * foodRate;
  const foodConsumed = selected.pop * 0.4 + totalSoldiers(selected) * 0.4;
  const goldPct = selected.goldBonus + bonuses.civilGold;
  const goldRate = 0.15 * (1 + goldPct / 100);
  const goldIncome = selected.pop * goldRate;

  return (
    <div className="flex-1 border-l border-[#4a4338] p-4 overflow-auto text-sm">
      <div className="flex items-center gap-2 mb-1">
        <span className="w-3 h-3 rounded-full" style={{ background: owner ? PLAYER_COLORS[owner.id % PLAYER_COLORS.length] : "#666" }} />
        <span className="font-bold text-[#f2ead9]">#{selected.id} {selected.isMain ? "本城" : "支城"}</span>
      </div>
      <div className="text-xs text-[#a89a80] mb-3">所有: {owner?.name}{owner && !owner.alive ? "(敗北)" : ""}</div>

      {isOwner && <AutoModeControl key={selected.id} selected={selected} onSetAuto={onSetAuto} />}

      <StatRow label="人口" value={fmt(selected.pop)} sub={`+${(2 + selected.popBonus).toFixed(1)}%/年`} />
      <StatRow label="食料" value={fmt(selected.food)} sub={`生産率+${selected.foodBonus}%${bonuses.doubleDev ? "(農地開発は役人により2倍)" : ""}`} />
      <StatRow label="├ 食料生産量" value={`+${fmt(foodProduced)}/年(秋)`} />
      <StatRow label="└ 食料消費量" value={`-${fmt(foodConsumed)}/年`} />
      <StatRow label="金" value={fmt(selected.gold)} sub={`獲得率+${selected.goldBonus + bonuses.civilGold}%${bonuses.doubleDev ? "(産業支援は役人により2倍)" : ""}`} />
      <StatRow label="└ 金獲得量" value={`+${fmt(goldIncome)}/年(冬)`} />
      <StatRow label="兵士" value={fmt(totalSoldiers(selected))} sub={`役人補正 HP+${bonuses.hpPct}% 攻+${bonuses.atkPct}%${bonuses.defBuffPct ? `(防衛戦時さらに+${bonuses.defBuffPct}%)` : ""}${bonuses.siegeAtkPct ? `(攻城戦時さらに攻+${bonuses.siegeAtkPct}%・HP${bonuses.siegeHpPct}%)` : ""}`} />
      {selected.soldiers.length > 0 && (
        <div className="mt-1 mb-1 text-[10px] text-[#8a7f68] space-y-0.5">
          {[...selected.soldiers].sort((a, b) => b.level - a.level).map((g) => (
            <div key={g.id} className="flex justify-between">
              <span>Lv{g.level}({fmt(g.count)}体) 倍率×{levelMultiplier(g.level).toFixed(1)}</span>
              <span>{g.level < MAX_SOLDIER_LEVEL ? `経験値${g.xp}/${xpThreshold(g.level)}` : "MAX"}</span>
            </div>
          ))}
        </div>
      )}
      <StatRow label="防御" value={`+${selected.defBonus}%`} sub={bonuses.doubleDef ? `役人により戦闘時2倍(実質+${Math.min(90, selected.defBonus * 2)}%)` : undefined} />
      {bonuses.schemeShield && (
        <div className="mt-1 text-[10px] text-[#7fb3a3] bg-[#221f1a] rounded p-1.5">役人により、この城への謀略(調査・寝返り・物資強奪)は無効化されます</div>
      )}
      <StatRow label="土地整備" value={`${selected.landDev}回`} />
      <StatRow label="行動力" value={`${ap}`} sub={selected.pop < CASTLE_ACTIVATION_POP ? `人口${fmt(CASTLE_ACTIVATION_POP)}未満のため未稼働` : undefined} />

      {selected.officials.length > 0 && (
        <div className="mt-3">
          <div className="text-xs text-[#c9a15a] mb-1">役人(タップで詳細)</div>
          {selected.officials.map((o) => (
            <div key={o.id} onClick={() => onOfficialClick(o.id)} className="text-xs text-[#d9cbb0] mb-0.5 cursor-pointer hover:text-[#c9a15a] hover:underline">
              ★{o.star} {o.name} — {o.desc}
            </div>
          ))}
        </div>
      )}

      {selected.pending && selected.pending.length > 0 && (
        <div className="mt-2 text-[10px] text-[#c9a15a] bg-[#221f1a] rounded p-1.5">
          次のターンに反映: {selected.pending.map((p) => {
            const label: Record<string, string> = { farm: "農地開発", industry: "産業支援", land: "土地整備", conscript: "徴兵", train: "兵訓練", invest: "設備投資", move: "移動", scheme: "謀略", dispatch: "出兵", diplomacy: "外交", build: "築城" };
            return label[p.type] || p.type;
          }).join("、")}
        </div>
      )}

      {isMine && (
        <div className="mt-4 space-y-1.5">
          <div className="text-xs text-[#c9a15a] mb-1">行動 (行動力 {ap}/2)</div>
          {ACTION_LIST.map((a) => {
            const enabled = ap >= a.ap && !(a.key === "dispatch" && state.season !== 1) && !(a.key === "hire" && selected.hireQueue) && !(a.key === "invest" && selected.defBonus >= 30);
            return (
              <button
                key={a.key}
                disabled={!enabled}
                onClick={() => onAction(a.key)}
                className={`w-full text-left px-3 py-1.5 rounded border text-xs ${enabled ? "border-[#4a4338] hover:border-[#c9a15a] text-[#f2ead9]" : "border-[#332f28] text-[#5c5548] cursor-not-allowed"}`}
              >
                <div className="flex justify-between"><span>{a.name}</span><span className="text-[#8a7f68]">AP{a.ap}</span></div>
                <div className="text-[10px] text-[#8a7f68]">{a.desc}</div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ========================================================= 行動モーダル ========================================================= */
function ActionModal({
  modal, state, onClose, onSubmit,
}: { modal: { type: string; castleId: number }; state: GameState; onClose: () => void; onSubmit: (action: string, params: any) => void }) {
  const castle = state.castles.find((c) => c.id === modal.castleId);
  const [units, setUnits] = useState(1);
  const [trainCounts, setTrainCounts] = useState<Record<number, number>>({});
  const [targetId, setTargetId] = useState<number | null>(null);
  const [amount, setAmount] = useState(0);
  const [moveType, setMoveType] = useState<"people" | "soldier" | "goods" | "official">("people");
  const [moveOfficialId, setMoveOfficialId] = useState<string>("");
  const [schemeType, setSchemeType] = useState("investigate");
  const [goldSpent, setGoldSpent] = useState(500);
  const [officialTarget, setOfficialTarget] = useState<string>("");
  const [soldiers, setSoldiers] = useState(0);
  const [moveSoldierCounts, setMoveSoldierCounts] = useState<Record<number, number>>({});
  const [food, setFood] = useState(0);
  const [tradeToPlayer, setTradeToPlayer] = useState<number | null>(null);
  const [tradeOfferResource, setTradeOfferResource] = useState<TradeResource>("gold");
  const [tradeOfferAmount, setTradeOfferAmount] = useState(1000);
  const [tradeRequestResource, setTradeRequestResource] = useState<TradeResource>("soldiers");
  const [tradeRequestAmount, setTradeRequestAmount] = useState(100);
  const [landMode, setLandMode] = useState<"improve" | "clear">("improve");
  const [landTargetId, setLandTargetId] = useState<number | null>(null);

  if (!castle) return null;

  const neighbors = castle.edges.map((eid) => state.castles.find((c) => c.id === eid)!).filter(Boolean);
  const ownNeighbors = neighbors.filter((n) => n.ownerId === castle.ownerId);
  const enemyNeighbors = neighbors.filter((n) => n.ownerId !== castle.ownerId);

  function Wrap({ title, children, onConfirm, confirmLabel }: { title: string; children: React.ReactNode; onConfirm: () => void; confirmLabel?: string }) {
    return (
      <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50">
        <div className="bg-[#2a2620] border border-[#4a4338] rounded-lg p-6 w-80 text-sm text-[#f2ead9]">
          <div className="font-bold text-[#c9a15a] mb-3">{title}</div>
          <div className="space-y-3">{children}</div>
          <div className="flex gap-2 mt-5">
            <button onClick={onClose} className="flex-1 py-1.5 rounded border border-[#4a4338] text-[#a89a80]">キャンセル</button>
            <button onClick={onConfirm} className="flex-1 py-1.5 rounded bg-[#c9a15a] text-[#1c1a17] font-bold">{confirmLabel || "実行"}</button>
          </div>
        </div>
      </div>
    );
  }

  if (modal.type === "conscript") {
    const maxUnits = Math.max(1, Math.floor(Math.min(castle.pop / 100, castle.gold / 1000)));
    return (
      <Wrap title="徴兵" onConfirm={() => { onSubmit("conscript", { units }); onClose(); }}>
        <div>兵士 {units * 100} を人口{fmt(units * 100)}+金{fmt(units * 1000)}で獲得</div>
        <input type="range" min={1} max={maxUnits} value={units} onChange={(e) => setUnits(+e.target.value)} className="w-full" />
        <div className="text-xs text-[#a89a80]">単位: {units}(最大{maxUnits})</div>
      </Wrap>
    );
  }
  if (modal.type === "train") {
    const byLevel = new Map<number, number>();
    for (const g of castle.soldiers) byLevel.set(g.level, (byLevel.get(g.level) || 0) + g.count);
    const levels = [...byLevel.keys()].sort((a, b) => a - b);
    const totalSelected = Object.values(trainCounts).reduce((s, n) => s + (n || 0), 0);
    return (
      <Wrap
        title="兵訓練(金は1体あたり5)"
        onConfirm={() => {
          const allocations = levels
            .map((lv) => ({ level: lv, count: Math.min(trainCounts[lv] || 0, byLevel.get(lv) || 0) }))
            .filter((a) => a.count > 0);
          onSubmit("train", { allocations });
          onClose();
        }}
      >
        <div className="text-xs text-[#a89a80]">選んだレベル・人数の兵士に経験値+100(複数レベル同時選択可)。Lv1→2は経験値100、以降1レベルごとに必要経験値が20%ずつ増加します。</div>
        {levels.length === 0 ? (
          <div className="text-[#c0392b] text-xs">訓練できる兵士がいません</div>
        ) : (
          <div className="space-y-2">
            {levels.map((lv) => (
              <div key={lv} className="flex items-center gap-2">
                <span className="text-xs w-14">Lv{lv}(最大{byLevel.get(lv)})</span>
                <input
                  type="number" min={0} max={byLevel.get(lv)} value={trainCounts[lv] || 0}
                  onChange={(e) => setTrainCounts((prev) => ({ ...prev, [lv]: Math.max(0, Math.min(byLevel.get(lv) || 0, +e.target.value)) }))}
                  className="flex-1 bg-[#1c1a17] border border-[#4a4338] rounded p-1 text-xs"
                />
              </div>
            ))}
            <div className="text-[10px] text-[#8a7f68]">合計 {totalSelected} 体を訓練(金{fmt(totalSelected * 5)}消費)</div>
          </div>
        )}
      </Wrap>
    );
  }
  if (modal.type === "land") {
    const blockedNeighbors = castle.edges.filter((eid) => state.landslides[edgeKey(castle.id, eid)]);
    const target = landTargetId ?? blockedNeighbors[0];
    return (
      <Wrap
        title="土地整備"
        confirmLabel={landMode === "clear" && blockedNeighbors.length === 0 ? undefined : "実行"}
        onConfirm={() => {
          if (landMode === "clear") onSubmit("land", { mode: "clear", targetId: target });
          else onSubmit("land", { mode: "improve" });
          onClose();
        }}
      >
        <div className="flex gap-2">
          <button onClick={() => setLandMode("improve")} className={`flex-1 py-1 rounded border text-xs ${landMode === "improve" ? "border-[#c9a15a] text-[#c9a15a]" : "border-[#4a4338]"}`}>災害対策</button>
          <button onClick={() => setLandMode("clear")} className={`flex-1 py-1 rounded border text-xs ${landMode === "clear" ? "border-[#c9a15a] text-[#c9a15a]" : "border-[#4a4338]"}`}>土砂撤去</button>
        </div>
        {landMode === "improve" ? (
          <div className="text-xs text-[#a89a80]">干ばつ・台風・大雪の発生率を-3%します(下限5%、重ねがけ可)。</div>
        ) : blockedNeighbors.length === 0 ? (
          <div className="text-[#c0392b] text-xs">隣接する通路に土砂崩れは発生していません</div>
        ) : (
          <>
            <select value={target} onChange={(e) => setLandTargetId(+e.target.value)} className="w-full bg-[#1c1a17] border border-[#4a4338] rounded p-1.5">
              {blockedNeighbors.map((eid) => <option key={eid} value={eid}>通路 #{castle.id}-{eid}</option>)}
            </select>
            <div className="text-xs text-[#a89a80]">金{fmt(LANDSLIDE_CLEAR_COST)}を消費して撤去作業を開始します。完了まで{LANDSLIDE_CLEAR_TURNS}ターンかかり、その間は通路が使えません。</div>
          </>
        )}
        <div className="text-[10px] text-[#665f50] pt-1">「戻る」を押すとキャンセルできます。</div>
      </Wrap>
    );
  }
  if (modal.type === "invest") {
    return <Wrap title="設備投資(金800)" onConfirm={() => { onSubmit("invest", {}); onClose(); }}><div>防御力+2%(最大30%)。防衛時に受ける最終ダメージをその割合だけ軽減します。</div></Wrap>;
  }
  if (modal.type === "hire") {
    return <Wrap title="雇用" onConfirm={() => { onSubmit("hire", {}); onClose(); }}><div>雇用を開始します。2ターン後に候補(0〜2人)が出現します。</div></Wrap>;
  }
  if (modal.type === "move") {
    const target = targetId ?? ownNeighbors[0]?.id;
    const maxAmount = moveType === "people" ? castle.pop : castle.gold;
    const byLevel = new Map<number, number>();
    for (const g of castle.soldiers) byLevel.set(g.level, (byLevel.get(g.level) || 0) + g.count);
    const levels = [...byLevel.keys()].sort((a, b) => a - b);
    const totalSelected = Object.values(moveSoldierCounts).reduce((s, n) => s + (n || 0), 0);
    return (
      <Wrap
        title="移動"
        onConfirm={() => {
          if (moveType === "soldier") {
            const allocations = levels
              .map((lv) => ({ level: lv, count: Math.min(moveSoldierCounts[lv] || 0, byLevel.get(lv) || 0) }))
              .filter((a) => a.count > 0);
            onSubmit("move", { toId: target, moveType: "soldier", allocations });
          } else if (moveType === "official") {
            onSubmit("move", { toId: target, moveType: "official", officialId: moveOfficialId });
          } else {
            onSubmit("move", { toId: target, moveType, amount: Number(amount) });
          }
          onClose();
        }}
      >
        {ownNeighbors.length === 0 ? <div className="text-[#c0392b]">隣接する自城がありません</div> : (
          <>
            <div className="flex gap-2 flex-wrap">
              {(["people", "soldier", "goods", "official"] as const).map((t) => (
                <button key={t} onClick={() => setMoveType(t)} className={`flex-1 py-1 rounded border text-xs ${moveType === t ? "border-[#c9a15a] text-[#c9a15a]" : "border-[#4a4338]"}`}>
                  {t === "people" ? "人口" : t === "soldier" ? "兵士" : t === "goods" ? "金" : "役人"}
                </button>
              ))}
            </div>
            <select value={target} onChange={(e) => setTargetId(+e.target.value)} className="w-full bg-[#1c1a17] border border-[#4a4338] rounded p-1.5">
              {ownNeighbors.map((n) => <option key={n.id} value={n.id}>#{n.id} {n.isMain ? "本城" : "支城"}</option>)}
            </select>
            {moveType === "soldier" ? (
              levels.length === 0 ? (
                <div className="text-[#c0392b] text-xs">移動できる兵士がいません</div>
              ) : (
                <div className="space-y-2">
                  {levels.map((lv) => (
                    <div key={lv} className="flex items-center gap-2">
                      <span className="text-xs w-14">Lv{lv}(最大{byLevel.get(lv)})</span>
                      <input
                        type="number" min={0} max={byLevel.get(lv)} value={moveSoldierCounts[lv] || 0}
                        onChange={(e) => setMoveSoldierCounts((prev) => ({ ...prev, [lv]: Math.max(0, Math.min(byLevel.get(lv) || 0, +e.target.value)) }))}
                        className="flex-1 bg-[#1c1a17] border border-[#4a4338] rounded p-1 text-xs"
                      />
                    </div>
                  ))}
                  <div className="text-[10px] text-[#8a7f68]">合計 {totalSelected} 体を移動(輸送ロス3%)</div>
                </div>
              )
            ) : moveType === "official" ? (
              castle.officials.length === 0 ? (
                <div className="text-[#c0392b] text-xs">移動できる役人がいません</div>
              ) : (
                <>
                  <select value={moveOfficialId} onChange={(e) => setMoveOfficialId(e.target.value)} className="w-full bg-[#1c1a17] border border-[#4a4338] rounded p-1.5">
                    <option value="">役人を選択</option>
                    {castle.officials.map((o) => <option key={o.id} value={o.id}>★{o.star} {o.name}({o.type === "civil" ? "文官" : "武官"})</option>)}
                  </select>
                  <div className="text-[10px] text-[#8a7f68]">金{fmt(OFFICIAL_MOVE_GOLD_COST)}・食料{fmt(OFFICIAL_MOVE_FOOD_COST)}を消費し、幸福度が{OFFICIAL_MOVE_HAPPINESS_LOSS}下がります(移動先の同種役人が3人未満である必要あり)</div>
                </>
              )
            ) : (
              <input type="number" min={0} max={maxAmount} value={amount} onChange={(e) => setAmount(+e.target.value)} className="w-full bg-[#1c1a17] border border-[#4a4338] rounded p-1.5" placeholder={`最大 ${fmt(maxAmount)}`} />
            )}
          </>
        )}
      </Wrap>
    );
  }
  if (modal.type === "scheme") {
    const otherCastles = state.castles.filter((c) => c.id !== castle.id && c.ownerId !== castle.ownerId);
    const target = targetId ?? enemyNeighbors[0]?.id ?? otherCastles[0]?.id;
    const targetCastle = state.castles.find((c) => c.id === target);
    return (
      <Wrap title="謀略" onConfirm={() => {
        if (schemeType === "ambush") onSubmit("scheme", { subtype: "ambush", targetId: target });
        else onSubmit("scheme", { subtype: schemeType, targetId: target, goldSpent: Number(goldSpent), extra: officialTarget || undefined });
        onClose();
      }}>
        <select value={schemeType} onChange={(e) => setSchemeType(e.target.value)} className="w-full bg-[#1c1a17] border border-[#4a4338] rounded p-1.5">
          <option value="investigate">調査</option>
          <option value="betray">寝返り</option>
          <option value="bandit">物資強奪</option>
          <option value="ambush">待ち伏せ(通路に配置・金300)</option>
        </select>
        {schemeType !== "ambush" ? (
          <>
            <select value={target} onChange={(e) => setTargetId(+e.target.value)} className="w-full bg-[#1c1a17] border border-[#4a4338] rounded p-1.5">
              {otherCastles.map((c) => <option key={c.id} value={c.id}>#{c.id} ({state.players.find((p) => p.id === c.ownerId)?.name})</option>)}
            </select>
            {schemeType === "betray" && targetCastle && (
              <select value={officialTarget} onChange={(e) => setOfficialTarget(e.target.value)} className="w-full bg-[#1c1a17] border border-[#4a4338] rounded p-1.5">
                <option value="">役人を選択</option>
                {targetCastle.officials.map((o) => <option key={o.id} value={o.id}>★{o.star} {o.name}(幸福度{o.happiness})</option>)}
              </select>
            )}
            <input type="number" min={0} value={goldSpent} onChange={(e) => setGoldSpent(+e.target.value)} className="w-full bg-[#1c1a17] border border-[#4a4338] rounded p-1.5" placeholder="投入する金額" />
          </>
        ) : (
          <select value={target} onChange={(e) => setTargetId(+e.target.value)} className="w-full bg-[#1c1a17] border border-[#4a4338] rounded p-1.5">
            {castle.edges.map((eid) => <option key={eid} value={eid}>通路 #{castle.id}-{eid}</option>)}
          </select>
        )}
      </Wrap>
    );
  }
  if (modal.type === "dispatch") {
    const target = targetId ?? enemyNeighbors[0]?.id;
    return (
      <Wrap title="出兵(行動力2)" onConfirm={() => { onSubmit("dispatch", { targetId: target, soldiers: Number(soldiers), food: Number(food) }); onClose(); }}>
        {enemyNeighbors.length === 0 ? <div className="text-[#c0392b]">隣接する敵城がありません</div> : (
          <>
            <select value={target} onChange={(e) => setTargetId(+e.target.value)} className="w-full bg-[#1c1a17] border border-[#4a4338] rounded p-1.5">
              {enemyNeighbors.map((n) => <option key={n.id} value={n.id}>#{n.id} {n.isMain ? "本城" : "支城"} ({state.players.find((p) => p.id === n.ownerId)?.name})</option>)}
            </select>
            <input type="number" min={1} max={totalSoldiers(castle)} value={soldiers} onChange={(e) => setSoldiers(+e.target.value)} className="w-full bg-[#1c1a17] border border-[#4a4338] rounded p-1.5" placeholder={`兵士数(最大${fmt(totalSoldiers(castle))})`} />
            <input type="number" min={0} max={castle.food} value={food} onChange={(e) => setFood(+e.target.value)} className="w-full bg-[#1c1a17] border border-[#4a4338] rounded p-1.5" placeholder={`携行食料(最大${fmt(castle.food)})`} />
          </>
        )}
      </Wrap>
    );
  }
  if (modal.type === "diplomacy") {
    const others = state.players.filter((p) => p.id !== castle.ownerId && p.alive);
    const toPlayer = tradeToPlayer ?? others[0]?.id;
    const recRequest = recommendedAmount(tradeOfferResource, tradeOfferAmount, tradeRequestResource);
    return (
      <Wrap
        title="外交(行動力1)"
        onConfirm={() => {
          onSubmit("diplomacy", {
            toPlayerId: toPlayer,
            offerResource: tradeOfferResource, offerAmount: Number(tradeOfferAmount),
            requestResource: tradeRequestResource, requestAmount: Number(tradeRequestAmount),
          });
          onClose();
        }}
      >
        {others.length === 0 ? <div className="text-[#c0392b]">交渉できる相手がいません</div> : (
          <>
            <select value={toPlayer} onChange={(e) => setTradeToPlayer(+e.target.value)} className="w-full bg-[#1c1a17] border border-[#4a4338] rounded p-1.5">
              {others.map((p) => <option key={p.id} value={p.id}>{p.name}{p.isAI ? "(AI)" : ""}</option>)}
            </select>
            <div className="text-xs text-[#a89a80] mt-2 mb-1">あなたが渡すもの</div>
            <div className="flex gap-2">
              <select value={tradeOfferResource} onChange={(e) => setTradeOfferResource(e.target.value as TradeResource)} className="bg-[#1c1a17] border border-[#4a4338] rounded p-1.5 text-xs">
                <option value="gold">金</option><option value="food">食料</option><option value="soldiers">兵士</option>
              </select>
              <input type="number" min={1} value={tradeOfferAmount} onChange={(e) => setTradeOfferAmount(+e.target.value)} className="flex-1 bg-[#1c1a17] border border-[#4a4338] rounded p-1.5 text-xs" />
            </div>
            <div className="text-xs text-[#a89a80] mt-2 mb-1">相手に求めるもの</div>
            <div className="flex gap-2">
              <select value={tradeRequestResource} onChange={(e) => setTradeRequestResource(e.target.value as TradeResource)} className="bg-[#1c1a17] border border-[#4a4338] rounded p-1.5 text-xs">
                <option value="gold">金</option><option value="food">食料</option><option value="soldiers">兵士</option>
              </select>
              <input type="number" min={1} value={tradeRequestAmount} onChange={(e) => setTradeRequestAmount(+e.target.value)} className="flex-1 bg-[#1c1a17] border border-[#4a4338] rounded p-1.5 text-xs" />
            </div>
            <div className="text-[10px] text-[#8a7f68] mt-1">
              目安レート: {TRADE_RESOURCE_LABEL[tradeOfferResource]}{fmt(tradeOfferAmount)}なら{TRADE_RESOURCE_LABEL[tradeRequestResource]}{fmt(recRequest)}程度が相場です
            </div>
          </>
        )}
      </Wrap>
    );
  }
  if (modal.type === "build") {
    const vacantNeighbors = neighbors.filter((n) => n.centerType === "vacant" && !n.buildQueue);
    const target = targetId ?? vacantNeighbors[0]?.id;
    return (
      <Wrap
        title={`築城(金${fmt(BUILD_COST)}、${BUILD_TURNS}ターン)`}
        onConfirm={() => { onSubmit("build", { targetId: target }); onClose(); }}
      >
        {vacantNeighbors.length === 0 ? (
          <div className="text-[#c0392b]">隣接する空き地(築城可能な土地)がありません</div>
        ) : (
          <>
            <select value={target} onChange={(e) => setTargetId(+e.target.value)} className="w-full bg-[#1c1a17] border border-[#4a4338] rounded p-1.5">
              {vacantNeighbors.map((n) => <option key={n.id} value={n.id}>#{n.id} 空き地</option>)}
            </select>
            <div className="text-xs text-[#a89a80]">
              金{fmt(BUILD_COST)}を消費し、{BUILD_TURNS}ターン後に新しい支城として完成します(それまでは進行状況を確認できます)。
            </div>
          </>
        )}
      </Wrap>
    );
  }
  return null;
}

/* ========================================================= 雇用結果モーダル ========================================================= */
function HireModal({ castle, onPick }: { castle: Castle; onPick: (o: Official | null) => void }) {
  const candidates = castle.hireCandidates || [];
  const civilCount = castle.officials.filter((o) => o.type === "civil").length;
  const militaryCount = castle.officials.filter((o) => o.type === "military").length;
  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50">
      <div className="bg-[#2a2620] border border-[#4a4338] rounded-lg p-6 w-96 text-sm text-[#f2ead9]">
        <div className="font-bold text-[#c9a15a] mb-1">#{castle.id} の雇用候補</div>
        <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 text-xs text-[#a89a80] mb-4 bg-[#221f1a] rounded p-2">
          <div>金: <span className="text-[#f2ead9] font-mono">{fmt(castle.gold)}</span></div>
          <div>人口: <span className="text-[#f2ead9] font-mono">{fmt(castle.pop)}</span></div>
          <div>食料: <span className="text-[#f2ead9] font-mono">{fmt(castle.food)}</span></div>
          <div>兵士: <span className="text-[#f2ead9] font-mono">{fmt(totalSoldiers(castle))}</span></div>
          <div>文官: <span className="text-[#f2ead9] font-mono">{civilCount}/3</span></div>
          <div>武官: <span className="text-[#f2ead9] font-mono">{militaryCount}/3</span></div>
        </div>
        {candidates.length === 0 ? (
          <div className="text-[#a89a80] mb-4">今回は候補が現れませんでした。</div>
        ) : (
          <div className="space-y-2 mb-4">
            {candidates.map((o) => {
              const full = (o.type === "civil" ? civilCount : militaryCount) >= 3;
              const unaffordable = castle.gold < o.price;
              const disabled = full || unaffordable;
              return (
                <div key={o.id} className="border border-[#4a4338] rounded p-2 flex justify-between items-center">
                  <div>
                    <div>★{o.star} {o.name}({o.type === "civil" ? "文官" : "武官"})</div>
                    <div className="text-xs text-[#a89a80]">{o.desc} / 金<span className={unaffordable ? "text-[#c0392b]" : ""}> {fmt(o.price)}</span></div>
                    {full && <div className="text-[10px] text-[#c0392b]">{o.type === "civil" ? "文官" : "武官"}が上限(3人)です</div>}
                    {!full && unaffordable && <div className="text-[10px] text-[#c0392b]">金が不足しています</div>}
                  </div>
                  <button disabled={disabled} onClick={() => onPick(o)} className={`px-3 py-1 rounded text-xs font-bold ${disabled ? "bg-[#4a4338] text-[#8a7f68] cursor-not-allowed" : "bg-[#c9a15a] text-[#1c1a17]"}`}>雇用</button>
                </div>
              );
            })}
          </div>
        )}
        <button onClick={() => onPick(null)} className="w-full py-1.5 rounded border border-[#4a4338] text-[#a89a80]">見送る</button>
      </div>
    </div>
  );
}

/* ========================================================= 役人詳細モーダル ========================================================= */
function OfficialModal({ castle, official, currentYear, onClose, onDismiss, onGift }: {
  castle: Castle; official: Official | null; currentYear: number; onClose: () => void; onDismiss: () => void; onGift: (amount: number) => void;
}) {
  const [giftAmount, setGiftAmount] = useState(500);
  if (!castle || !official) return null;
  const alreadyGifted = official.lastGiftYear === currentYear;
  const maxGift = castle.gold;
  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50">
      <div className="bg-[#2a2620] border border-[#4a4338] rounded-lg p-6 w-80 text-sm text-[#f2ead9]">
        <div className="font-bold text-[#c9a15a] mb-1">{official.name}({official.type === "civil" ? "文官" : "武官"})</div>
        <div className="text-xs text-[#a89a80] mb-3">#{castle.id}に所属</div>
        <div className="space-y-1 mb-4 bg-[#221f1a] rounded p-2 text-xs">
          <div className="flex justify-between"><span className="text-[#a89a80]">レア度</span><span>★{official.star}</span></div>
          <div className="flex justify-between"><span className="text-[#a89a80]">効果</span><span>{official.desc}</span></div>
          <div className="flex justify-between"><span className="text-[#a89a80]">年齢</span><span>{official.age}歳</span></div>
          <div className="flex justify-between items-center">
            <span className="text-[#a89a80]">幸福度</span>
            <span className="flex items-center gap-2">
              <span className="w-24 h-1.5 bg-[#4a4338] rounded overflow-hidden">
                <span className="h-full block" style={{ width: `${official.happiness}%`, background: official.happiness >= 90 ? "#7fb3a3" : official.happiness >= 50 ? "#c9a15a" : "#c0392b" }} />
              </span>
              {official.happiness}
            </span>
          </div>
          {official.happiness < 90 && <div className="text-[10px] text-[#c0392b]">幸福度が低いと敵の謀略(寝返り)を受けやすくなります</div>}
        </div>
        <div className="space-y-2">
          <div className="text-xs text-[#c9a15a]">贈り物(金) — 行動力を消費せず、年に1回まで</div>
          {alreadyGifted ? (
            <div className="text-xs text-[#8a7f68]">今年はすでに贈り物をしています</div>
          ) : (
            <div className="flex gap-2">
              <input type="number" min={0} max={maxGift} value={giftAmount} onChange={(e) => setGiftAmount(+e.target.value)} className="flex-1 bg-[#1c1a17] border border-[#4a4338] rounded p-1.5 text-xs" placeholder={`最大 ${fmt(maxGift)}`} />
              <button onClick={() => onGift(giftAmount)} className="px-3 py-1 rounded bg-[#c9a15a] text-[#1c1a17] text-xs font-bold">贈る</button>
            </div>
          )}
          <div className="text-[10px] text-[#8a7f68]">金額100につき幸福度+1(目安)</div>
        </div>
        <div className="flex gap-2 mt-5">
          <button onClick={onClose} className="flex-1 py-1.5 rounded border border-[#4a4338] text-[#a89a80]">閉じる</button>
          <button onClick={onDismiss} className="flex-1 py-1.5 rounded border border-[#c0392b] text-[#c0392b]">解雇する</button>
        </div>
      </div>
    </div>
  );
}

/* ========================================================= ルールブック ========================================================= */
const RULEBOOK_TEXT = `【基本情報】
・プレイヤー数: 2〜4人(AI含む)
・勝敗条件: 本城が陥落したら敗北。最後まで守り抜いたプレイヤーが勝者。
・城の増減は「奪う」ことでのみ発生する(奪う以外に新設はできない)。
・全員が使える「降参」、ホストだけが使える「リセット」(全員をロビーに戻す)がある。どちらも実行前に確認が入る。
・チャットは全体チャットと2人間の個別チャットがあり、いつでも切り替えられる。
・城ごとに「オート」を設定でき、方針(バランスよく/食糧生産に力を/産業開発に力を/軍事力拡大)に沿って残りの行動力を自動で使う。雇用・外交・謀略・出兵・移動などの複雑な行動は自動では行わない。オートの行動は自分のターンの終わりに一括処理される。オート中の城をタップすると、手動に戻す選択肢が表示される。

【マップ】
・1人あたり本城1+支城2〜3の、合計3〜4城でスタートする。
・城同士は通路(最大3本/城)で繋がっており、隣接する城との間でしか移動・出兵・待ち伏せはできない。
・山・森・川は見た目の演出のみで、ゲームには影響しない。
・マップ中央には「空城」(山賊が占拠、出兵で倒すと入手可)と「空き地」(築城で入手可)がランダムに配置される。プレイヤーの陣地配置も毎回ランダムに変わる(ただし同プレイヤーの初期城同士は必ず隣接する)。

【ターンと季節】
・1ターン=1季節(春→夏→秋→冬)。4ターンで1年。
・春: 人口増加の決算 / 夏: 出兵が可能な季節 / 秋: 食料増加の決算 / 冬: 出兵不可、金の総決算

【行動力】
・各城は毎ターン行動力2(引き継ぎ無し)。通常行動は1、出兵は2消費。
・雇用を除く全ての行動は、実行した次のターンに結果が反映される(「予約」扱い)。
・役人への「贈り物」「解雇」、戦闘中の「退却」は行動力を消費せず、いつでも行える。
・城は人口5,000未満だと行動力を得られず稼働しない。特に奪ったばかりの城は人口0からのスタートなので、他の城から人口を移動して稼働させる必要がある。

【リソースの増減】
・人口(春決算): 基礎+2%
・食料(秋決算): 生産は人口の0.5倍が基準、消費は人口×0.4+兵士×0.4(兵士は食料を生産しない)。不足分は金で自動補填。
・金(冬決算): 収入は人口の0.15倍が基準
・農地開発/産業支援は初期獲得量に対して+2.5%(重ねがけ可、複利ではなく単純加算)

【行動一覧(全12種)】
農地開発/産業支援/土地整備/徴兵/兵訓練/設備投資/雇用/謀略/移動/外交/築城/出兵

・農地開発: 食料獲得量+2.5%
・産業支援: 金獲得量+2.5%
・土地整備: 「災害対策」(干ばつ/台風/大雪の発生率-3%、下限5%)または「土砂撤去」(金2,000、2ターンで隣接する封鎖済み通路を復旧)を選択
・徴兵: 兵士数と同数の人口+金1,000につき兵士100(基本Lv1、まれにLv2、ごくまれにLv3)
・兵訓練: 訓練する兵士1体につき金5で、選んだレベル・人数の兵士に経験値+100
・設備投資: 金800で防御+2%(上限30%)。防衛時に受ける最終ダメージをその割合だけ軽減
・雇用: 2ターン後に役人候補(0〜2人)が出現
・謀略: 調査/寝返り/物資強奪(旧・山賊派遣)/待ち伏せ
・移動: 隣接する自城へ人口/兵士(レベル別に指定)/金/役人を移動(人口・兵士・金は輸送ロス: 民5%/兵3%/金5%)。役人移動は金3,000・食料2,000を消費し、対象役人の幸福度が15下がる(輸送ロスなし、移動先に同種役人の空きが必要)
・外交(行動力1): 他プレイヤーに金・食料・兵士の交換を提案する。相手は承認/条件修正/拒否を選べる。画面に目安の交換レートが表示される
・築城(行動力1): 隣接する空き地に金20,000を投じて着工。10ターン後に自分の支城として完成する
・出兵(行動力2): 隣接する敵城・空城を攻撃(夏のみ)。空き地は出兵では奪えない

【空城・空き地】
・空城は山賊が占拠する中立の城で、通常の敵城より兵力が強め。倒すと自分の城になる。
・それぞれの空城には「ボス」がおり、ランダムな特殊効果を持つ(例: 山賊兵のHP・攻撃力+20〜50%、攻撃側のサイコロは5までしか出ない、攻撃側の武官の効果を無視する)。
・空き地は「築城」でのみ入手できる(出兵では奪えない)。
・城を奪う(空城制圧・敵城陥落)と、占領直後は人口・食料・金がすべて0になる。他の城から移動で物資・人口を送り込むのが定石。

【兵士レベル】
・兵士はレベル1〜11を持ち、1レベルごとにHP・攻撃力が+10%。
・徴兵で生まれる兵士は基本Lv1、まれにLv2、ごくまれにLv3。
・兵訓練は選んだレベル・人数の兵士に経験値+100(Lv1→2は経験値100必要、以降1レベルごとに必要経験値が20%増加)。
・戦闘でも生き残った兵士は経験値を得てレベルアップする。

【戦闘(出兵)】
・出兵すると即決着ではなく、決着がつくまで複数ターンにわたって毎ターン1ラウンドずつ進行する。
・毎ラウンド両者がサイコロ(1d6)を振り、出目が大きい方が「差分×攻撃力」のダメージを与える。
・ダメージを受けた側は、レベルの低い兵士ほど死亡しやすい(重み付きランダム)。
・携行食料が尽きると、攻撃側のサイコロの最大値が4に低下する。
・戦闘中はいつでも「退却」を選べる(行動力を消費しない)。退却すると兵士の半数は脱出、半数は敵に奪われる。
・攻撃側が退却すると出撃元の城へ帰還。防衛側が退却すると隣接する自分の城を選んで逃げ込み、城は攻撃側に奪われる。
・城が陥落すると、金・人口・役人も奪われる。本城が陥落したプレイヤーは脱落する。

【季節イベント(抜粋)】
・イナゴ大量発生: 特定の1城ではなく、近隣の城2〜4つほどからなる一部地域で発生し、対象城すべての食料が-25%になる(秋のみ)。
・土砂崩れ: 季節を問わず低確率で発生し、通路を1本封鎖する。封鎖中はその通路を使う移動・出兵ができない。土地整備の「土砂撤去」(金2,000、2ターン)で復旧できる。

【役人】
・武官/文官があり、雇用時はランダムに出現。1城につき各3人まで。
・星1〜5、星が高いほど出現率は低いが効果は高い。星5は数値バフではなく特殊な効果を持つ。
　文官★5: 行動力+1 / 産業支援・農地開発の効果2倍 / この城への謀略を無効化(調査・寝返り・物資強奪。待ち伏せは対象外) / 災害無効化(この城で災害が起きなくなり、豊作の確率が2倍)
　武官★5: 戦闘時のサイコロが必ず6 / 防御力2倍+防衛戦時HP・攻撃力+30% / 攻城戦時、攻撃力+100%・HP-20% / 兵訓練の経験値2倍
・幸福度(0〜100)と年齢を持つ。幸福度が低いと敵の謀略(寝返り)を受けやすい(90以上は寝返り不可)。
・「贈り物」で金を渡すと幸福度を上げられる(1人年1回まで、行動力を消費しない)。「解雇」もいつでも可能。

【謀略】
・調査: 成功率=min(90%,金÷20)。相手の金・兵士数がわかる。
・寝返り: 成功率=(100-幸福度)%×min(1,金÷2000)。
・物資強奪(旧・山賊派遣): 成功率=max(5%,60%-相手兵力/50+金/20)。
・待ち伏せ: 通路に山賊(金300)を配置。相手がその通路で物資移動を行うとサイコロで奪取(発見不可)。

詳細な数値バランスはアプリ内の各行動説明を参照してください。`;

function RulebookModal({ onClose }: { onClose: () => void }) {
  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50">
      <div className="bg-[#2a2620] border border-[#4a4338] rounded-lg p-6 w-[32rem] max-h-[80vh] flex flex-col text-sm text-[#f2ead9]">
        <div className="font-bold text-[#c9a15a] mb-3">ルールブック</div>
        <div className="overflow-auto whitespace-pre-wrap text-xs text-[#d9cbb0] leading-relaxed pr-2 flex-1">{RULEBOOK_TEXT}</div>
        <button onClick={onClose} className="mt-4 w-full py-1.5 rounded bg-[#c9a15a] text-[#1c1a17] font-bold">閉じる</button>
      </div>
    </div>
  );
}

/* ========================================================= 確認モーダル(降参・リセット共通) ========================================================= */
function ConfirmModal({ title, message, onCancel, onConfirm }: { title: string; message: string; onCancel: () => void; onConfirm: () => void }) {
  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50">
      <div className="bg-[#2a2620] border border-[#c0392b] rounded-lg p-6 w-80 text-sm text-[#f2ead9]">
        <div className="font-bold text-[#c0392b] mb-2">{title}</div>
        <div className="text-xs text-[#d9cbb0] mb-5">{message}</div>
        <div className="flex gap-2">
          <button onClick={onCancel} className="flex-1 py-1.5 rounded border border-[#4a4338] text-[#a89a80]">キャンセル</button>
          <button onClick={onConfirm} className="flex-1 py-1.5 rounded bg-[#c0392b] text-[#f2ead9] font-bold">実行する</button>
        </div>
      </div>
    </div>
  );
}

/* ========================================================= チャットパネル ========================================================= */
function ChatPanel({
  messages, players, mySeatIndex, input, onInputChange, onSend, onClose, activeTab, onTabChange,
}: {
  messages: ChatMessage[]; players: GameState["players"]; mySeatIndex: number;
  input: string; onInputChange: (v: string) => void; onSend: () => void; onClose: () => void;
  activeTab: "global" | number; onTabChange: (t: "global" | number) => void;
}) {
  const bottomRef = useRef<HTMLDivElement>(null);
  const others = players.filter((p) => p.id !== mySeatIndex);

  const visible = messages.filter((m) => {
    if (activeTab === "global") return m.toSeatIndex === undefined;
    return (
      (m.seatIndex === mySeatIndex && m.toSeatIndex === activeTab) ||
      (m.seatIndex === activeTab && m.toSeatIndex === mySeatIndex)
    );
  });

  useEffect(() => { bottomRef.current?.scrollIntoView({ block: "end" }); }, [visible.length]);

  function colorFor(seatIndex: number) {
    return PLAYER_COLORS[seatIndex % PLAYER_COLORS.length];
  }

  return (
    <div className="fixed right-4 bottom-4 top-20 w-80 bg-[#221f1a] border border-[#4a4338] rounded-lg flex flex-col z-40 shadow-xl">
      <div className="flex items-center justify-between px-3 py-2 border-b border-[#4a4338]">
        <span className="text-xs font-bold text-[#c9a15a]">チャット</span>
        <button onClick={onClose} className="text-xs text-[#8a7f68]">閉じる</button>
      </div>
      <div className="flex gap-1 px-2 pt-2 flex-wrap">
        <button
          onClick={() => onTabChange("global")}
          className={`text-[10px] px-2 py-1 rounded border ${activeTab === "global" ? "border-[#c9a15a] text-[#c9a15a]" : "border-[#4a4338] text-[#8a7f68]"}`}
        >
          全体
        </button>
        {others.map((p) => (
          <button
            key={p.id}
            onClick={() => onTabChange(p.id)}
            className={`text-[10px] px-2 py-1 rounded border ${activeTab === p.id ? "border-[#c9a15a] text-[#c9a15a]" : "border-[#4a4338] text-[#8a7f68]"}`}
            style={activeTab === p.id ? {} : { color: colorFor(p.id) }}
          >
            {p.name}
          </button>
        ))}
      </div>
      <div className="flex-1 overflow-auto px-3 py-2 space-y-1.5 text-xs mt-1">
        {visible.length === 0 && (
          <div className="text-[#665f50]">
            {activeTab === "global" ? "まだメッセージはありません" : "まだ個別メッセージはありません"}
          </div>
        )}
        {visible.map((m) => (
          <div key={m.id}>
            <span className="font-bold" style={{ color: colorFor(m.seatIndex) }}>
              {m.name}{m.seatIndex === mySeatIndex ? "(あなた)" : ""}:
            </span>{" "}
            <span className="text-[#f2ead9] break-words">{m.text}</span>
          </div>
        ))}
        <div ref={bottomRef} />
      </div>
      <div className="flex gap-1.5 p-2 border-t border-[#4a4338]">
        <input
          value={input}
          onChange={(e) => onInputChange(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") onSend(); }}
          maxLength={300}
          placeholder={activeTab === "global" ? "全体へメッセージを入力..." : "個別メッセージを入力..."}
          className="flex-1 bg-[#1c1a17] border border-[#4a4338] rounded p-1.5 text-xs"
        />
        <button onClick={onSend} className="px-3 py-1 rounded bg-[#c9a15a] text-[#1c1a17] text-xs font-bold">送信</button>
      </div>
    </div>
  );
}
