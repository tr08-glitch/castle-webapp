const API_BASE = import.meta.env.VITE_API_BASE || "http://localhost:4000/api";

async function request(path: string, body?: any) {
  const res = await fetch(`${API_BASE}${path}`, {
    method: body ? "POST" : "GET",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "リクエストに失敗しました");
  return data;
}

export const api = {
  createGame: (hostName: string) => request("/games", { hostName }),
  joinGame: (code: string, name: string) => request(`/games/by-code/${code}/join`, { name }),
  addAi: (gameId: string, token: string) => request(`/games/${gameId}/add-ai`, { token }),
  setAiLevel: (gameId: string, token: string, seatIndex: number, level: number) =>
    request(`/games/${gameId}/set-ai-level`, { token, seatIndex, level }),
  startGame: (gameId: string, token: string) => request(`/games/${gameId}/start`, { token }),
  getGame: (gameId: string) => request(`/games/${gameId}`),
  doAction: (gameId: string, token: string, castleId: number, action: string, params: any = {}) =>
    request(`/games/${gameId}/action`, { token, castleId, action, params }),
  endTurn: (gameId: string, token: string) => request(`/games/${gameId}/end-turn`, { token }),
  hireOfficial: (gameId: string, token: string, castleId: number, officialId: string | null) =>
    request(`/games/${gameId}/official/hire`, { token, castleId, officialId }),
  dismissOfficial: (gameId: string, token: string, castleId: number, officialId: string) =>
    request(`/games/${gameId}/official/dismiss`, { token, castleId, officialId }),
  giftOfficial: (gameId: string, token: string, castleId: number, officialId: string, amount: number) =>
    request(`/games/${gameId}/official/gift`, { token, castleId, officialId, amount }),
  setAutoMode: (gameId: string, token: string, castleId: number, mode: string | null) =>
    request(`/games/${gameId}/castle/auto`, { token, castleId, mode }),
  respondTrade: (gameId: string, token: string, proposalId: string, action: "approve" | "reject" | "counter", params: any = {}) =>
    request(`/games/${gameId}/trade/respond`, { token, proposalId, action, ...params }),
  retreatBattle: (gameId: string, token: string, battleId: string, retreatToCastleId?: number) =>
    request(`/games/${gameId}/battle/retreat`, { token, battleId, retreatToCastleId }),
  surrender: (gameId: string, token: string) => request(`/games/${gameId}/surrender`, { token }),
  reset: (gameId: string, token: string) => request(`/games/${gameId}/reset`, { token }),
  sendChat: (gameId: string, token: string, text: string, toSeatIndex?: number) => request(`/games/${gameId}/chat`, { token, text, toSeatIndex }),
};

export const API_BASE_URL = API_BASE;
