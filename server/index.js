const http = require("node:http");
const crypto = require("node:crypto");
const dns = require("node:dns");
const { WebSocketServer, WebSocket } = require("ws");

dns.setDefaultResultOrder("ipv4first");
const { createSentimentService } = require("./sentiment/service");
const { createFallbackProvider } = require("./sentiment/fallback-provider");
const eastmoneyProvider = require("./sentiment/eastmoney-provider");
const mockSentimentProvider = require("./sentiment/mock-provider");
const { createCrawlScheduler } = require("./sentiment/eastmoney/scheduler");
const { createStockService } = require("./sentiment/eastmoney/stock-service");
const { createRefreshService } = require("./sentiment/eastmoney/refresh-service");
const { createNasdaqService } = require("./sentiment/eastmoney/nasdaq-service");
const { createFundService } = require("./sentiment/eastmoney/fund-service");
const { createQuantService } = require("./sentiment/quant/service");
const { createApeWisdomService } = require("./sentiment/us/apewisdom-service");
const { createUsSentimentService } = require("./sentiment/us/us-sentiment-service");

const requestedPort = Number(process.env.PORT || 3000);
const PORT = Number.isFinite(requestedPort) ? requestedPort : 3000;
const requestedMaxPlayers = Number(process.env.MAX_PLAYERS || 10);
const MAX_PLAYERS = Number.isFinite(requestedMaxPlayers)
  ? Math.max(2, Math.min(20, Math.floor(requestedMaxPlayers)))
  : 10;
const SNAPSHOT_INTERVAL = 100;
const PLAYER_TIMEOUT = 45000;
const CHAT_COOLDOWN = 700;
const CHAT_HISTORY_LIMIT = 50;
const ACTION_DURATIONS = {
  pray: 7600,
  dance: 9200,
  bell: 1400,
  woodfish: 2200,
  incense: 6400
};
const AVATAR_KEYS = new Set(["basketball", "zen", "lotus", "panda", "fox", "blossom"]);
const SKIN_KEYS = new Set(["caixukun", "monk", "layperson"]);
const BOUNDS = { minX: -12, maxX: 12, minZ: -3.3, maxZ: 15.3 };
const rooms = new Map();
const sentimentProvider = createFallbackProvider({
  primary: eastmoneyProvider,
  fallback: mockSentimentProvider
});
const sentimentService = createSentimentService({ provider: sentimentProvider });
const stockService = createStockService();
const refreshService = createRefreshService({ logger: console });
const nasdaqService = createNasdaqService();
const fundService = createFundService();
const quantService = createQuantService({ stockService, nasdaqService });
const apeWisdomService = createApeWisdomService();
const usSentimentService = createUsSentimentService({ apeWisdomService });
const crawlScheduler = process.env.EASTMONEY_AUTO_CRAWL === "1"
  ? createCrawlScheduler({ logger: console })
  : null;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function normalizeAngle(value) {
  return Math.atan2(Math.sin(value), Math.cos(value));
}

function sanitizeText(value, maxLength) {
  return String(value ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim()
    .slice(0, maxLength);
}

function normalizeRoomId(value) {
  return sanitizeText(value, 24).replace(/[^\p{L}\p{N}_-]/gu, "") || "lobby";
}

function sanitizeChatText(value) {
  return sanitizeText(value, 80).replace(/\s+/g, " ");
}

function normalizeAvatar(value) {
  const key = String(value ?? "").trim().toLowerCase();
  return AVATAR_KEYS.has(key) ? key : "basketball";
}

function normalizeSkin(value) {
  const key = String(value ?? "").trim().toLowerCase();
  return SKIN_KEYS.has(key) ? key : "caixukun";
}

function send(socket, payload) {
  if (socket.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify(payload));
  }
}

function broadcast(room, payload, exceptPlayerId = null) {
  const data = JSON.stringify(payload);
  for (const player of room.players.values()) {
    if (player.id !== exceptPlayerId && player.socket.readyState === WebSocket.OPEN) {
      player.socket.send(data);
    }
  }
}

function publicPlayer(player) {
  const actionActive = player.actionUntil > Date.now();
  return {
    id: player.id,
    nickname: player.nickname,
    avatar: player.avatar,
    skin: player.skin,
    x: Math.round(player.x * 1000) / 1000,
    z: Math.round(player.z * 1000) / 1000,
    heading: Math.round(player.heading * 1000) / 1000,
    animation: actionActive ? player.actionAnimation : player.animation
  };
}

function getRoom(roomId) {
  let room = rooms.get(roomId);
  if (!room) {
    room = { id: roomId, players: new Map(), messages: [], createdAt: Date.now() };
    rooms.set(roomId, room);
  }
  return room;
}

function getPlayerBySocket(socket) {
  if (!socket.roomId || !socket.playerId) return null;
  return rooms.get(socket.roomId)?.players.get(socket.playerId) || null;
}

function removePlayer(player) {
  const room = rooms.get(player.roomId);
  if (!room || !room.players.delete(player.id)) return;
  broadcast(room, { type: "player_leave", playerId: player.id });
  if (!room.players.size) rooms.delete(room.id);
}

function handleJoin(socket, message) {
  if (socket.playerId) return;
  const roomId = normalizeRoomId(message.roomId);
  const nickname = sanitizeText(message.nickname, 16) || "香客";
  const avatar = normalizeAvatar(message.avatar);
  const skin = normalizeSkin(message.skin);
  const room = getRoom(roomId);

  if (room.players.size >= MAX_PLAYERS) {
    send(socket, { type: "error", code: "room_full", message: "房间已满" });
    socket.close(4003, "room full");
    return;
  }

  const spawnX = Number(message.x);
  const spawnZ = Number(message.z);
  const spawnHeading = Number(message.heading);
  const hasSpawn = [spawnX, spawnZ, spawnHeading].every(Number.isFinite);

  const player = {
    id: crypto.randomUUID(),
    roomId,
    socket,
    nickname,
    avatar,
    skin,
    x: hasSpawn ? clamp(spawnX, BOUNDS.minX, BOUNDS.maxX) : 0,
    z: hasSpawn ? clamp(spawnZ, BOUNDS.minZ, BOUNDS.maxZ) : 3,
    heading: hasSpawn ? normalizeAngle(spawnHeading) : Math.PI,
    animation: "idle",
    actionAnimation: null,
    actionUntil: 0,
    lastSeen: Date.now(),
    lastMoveAt: Date.now(),
    lastChatAt: 0
  };

  room.players.set(player.id, player);
  socket.roomId = roomId;
  socket.playerId = player.id;

  send(socket, {
    type: "welcome",
    playerId: player.id,
    roomId,
    serverTime: Date.now(),
    players: [...room.players.values()].map(publicPlayer),
    messages: room.messages
  });
  broadcast(room, { type: "player_join", player: publicPlayer(player) }, player.id);
}

function handleMove(player, message) {
  const x = Number(message.x);
  const z = Number(message.z);
  const heading = Number(message.heading);
  if (![x, z, heading].every(Number.isFinite)) return;

  const now = Date.now();
  const elapsed = clamp((now - player.lastMoveAt) / 1000, 0.03, 1);
  const nextX = clamp(x, BOUNDS.minX, BOUNDS.maxX);
  const nextZ = clamp(z, BOUNDS.minZ, BOUNDS.maxZ);
  const maxDistance = 2.2 + elapsed * 3.5;
  if (Math.hypot(nextX - player.x, nextZ - player.z) > maxDistance) return;

  player.x = nextX;
  player.z = nextZ;
  player.heading = normalizeAngle(heading);
  player.animation = message.animation === "walk" ? "walk" : "idle";
  player.lastSeen = now;
  player.lastMoveAt = now;
}

function handleChat(player, message) {
  const text = sanitizeChatText(message.text);
  if (!text) return;

  const now = Date.now();
  if (now - player.lastChatAt < CHAT_COOLDOWN) return;

  const room = rooms.get(player.roomId);
  if (!room) return;

  const chat = {
    type: "chat",
    playerId: player.id,
    nickname: player.nickname,
    avatar: player.avatar,
    skin: player.skin,
    text,
    at: now
  };
  player.lastChatAt = now;
  player.lastSeen = now;
  room.messages.push(chat);
  if (room.messages.length > CHAT_HISTORY_LIMIT) room.messages.shift();
  broadcast(room, chat);
}

function handleProfile(player, message) {
  const room = rooms.get(player.roomId);
  if (!room) return;
  player.nickname = sanitizeText(message.nickname, 16) || player.nickname;
  player.avatar = normalizeAvatar(message.avatar ?? player.avatar);
  player.skin = normalizeSkin(message.skin ?? player.skin);
  player.lastSeen = Date.now();
  broadcast(room, { type: "player_join", player: publicPlayer(player) }, player.id);
}

function handleAction(player, message) {
  const action = String(message.action || "");
  const duration = ACTION_DURATIONS[action];
  if (!duration) return;

  const room = rooms.get(player.roomId);
  if (!room) return;

  player.actionAnimation = action;
  player.actionUntil = Date.now() + duration;
  player.lastSeen = Date.now();
  broadcast(room, {
    type: "action",
    playerId: player.id,
    animation: action,
    duration
  }, player.id);
}

function setApiCors(response) {
  response.setHeader("Access-Control-Allow-Origin", "*");
  response.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  response.setHeader("Access-Control-Allow-Headers", "Content-Type");
}

const server = http.createServer(async (request, response) => {
  const requestUrl = new URL(request.url, "http://localhost");
  if (requestUrl.pathname === "/api/not-a-leek/sentiment") {
    setApiCors(response);
    if (request.method === "OPTIONS") {
      response.writeHead(204);
      response.end();
      return;
    }
    if (request.method !== "GET") {
      response.writeHead(405, { "content-type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({ error: "method_not_allowed" }));
      return;
    }
    const requestedRange = Number(requestUrl.searchParams.get("range") || 30);
    const range = Number.isFinite(requestedRange) ? Math.max(7, Math.min(90, Math.floor(requestedRange))) : 30;
    const positionParam = requestUrl.searchParams.get("position");
    const currentPosition = positionParam === null || positionParam === "" ? null : Number(positionParam);
    try {
      const data = await sentimentService.getDaily({ range, currentPosition });
      response.writeHead(200, {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "public, max-age=60"
      });
      response.end(JSON.stringify(data));
    } catch {
      response.writeHead(500, { "content-type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({ error: "sentiment_unavailable" }));
    }
    return;
  }
  if (requestUrl.pathname === "/api/not-a-leek/refresh") {
    setApiCors(response);
    if (request.method === "OPTIONS") {
      response.writeHead(204);
      response.end();
      return;
    }
    if (request.method !== "POST") {
      response.writeHead(405, { "content-type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({ error: "method_not_allowed" }));
      return;
    }
    const result = refreshService.start();
    response.writeHead(result.accepted ? 202 : 200, {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store"
    });
    response.end(JSON.stringify(result));
    return;
  }
  if (requestUrl.pathname === "/api/not-a-leek/refresh/status") {
    setApiCors(response);
    if (request.method === "OPTIONS") {
      response.writeHead(204);
      response.end();
      return;
    }
    if (request.method !== "GET") {
      response.writeHead(405, { "content-type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({ error: "method_not_allowed" }));
      return;
    }
    response.writeHead(200, {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store"
    });
    response.end(JSON.stringify(refreshService.status()));
    return;
  }
  if (requestUrl.pathname === "/api/not-a-leek/stocks/search") {
    setApiCors(response);
    if (request.method === "OPTIONS") {
      response.writeHead(204);
      response.end();
      return;
    }
    if (request.method !== "GET") {
      response.writeHead(405, { "content-type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({ error: "method_not_allowed" }));
      return;
    }
    const query = requestUrl.searchParams.get("q") || "";
    try {
      const data = await stockService.searchStocks(query);
      response.writeHead(200, {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "public, max-age=120"
      });
      response.end(JSON.stringify(data));
    } catch {
      response.writeHead(502, { "content-type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({ error: "stock_search_unavailable" }));
    }
    return;
  }
  if (requestUrl.pathname === "/api/not-a-leek/stocks/kline") {
    setApiCors(response);
    if (request.method === "OPTIONS") {
      response.writeHead(204);
      response.end();
      return;
    }
    if (request.method !== "GET") {
      response.writeHead(405, { "content-type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({ error: "method_not_allowed" }));
      return;
    }
    try {
      const data = await stockService.getKline(
        requestUrl.searchParams.get("secid"),
        requestUrl.searchParams.get("range")
      );
      response.writeHead(200, {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "public, max-age=30"
      });
      response.end(JSON.stringify(data));
    } catch (error) {
      const status = Number(error?.statusCode) || 502;
      response.writeHead(status, { "content-type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({ error: error?.message || "stock_kline_unavailable" }));
    }
    return;
  }
  if (requestUrl.pathname === "/api/not-a-leek/nasdaq/index") {
    setApiCors(response);
    if (request.method === "OPTIONS") {
      response.writeHead(204);
      response.end();
      return;
    }
    if (request.method !== "GET") {
      response.writeHead(405, { "content-type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({ error: "method_not_allowed" }));
      return;
    }
    try {
      const data = await nasdaqService.getIndexKline(requestUrl.searchParams.get("range"));
      response.writeHead(200, {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "public, max-age=30"
      });
      response.end(JSON.stringify(data));
    } catch (error) {
      response.writeHead(Number(error?.statusCode) || 502, { "content-type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({ error: error?.message || "nasdaq_index_unavailable" }));
    }
    return;
  }
  if (requestUrl.pathname === "/api/not-a-leek/fund") {
    setApiCors(response);
    if (request.method === "OPTIONS") {
      response.writeHead(204);
      response.end();
      return;
    }
    if (request.method !== "GET") {
      response.writeHead(405, { "content-type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({ error: "method_not_allowed" }));
      return;
    }
    try {
      const data = await fundService.getFund(
        requestUrl.searchParams.get("code") || "021277",
        requestUrl.searchParams.get("range")
      );
      response.writeHead(200, {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "no-store"
      });
      response.end(JSON.stringify(data));
    } catch (error) {
      response.writeHead(Number(error?.statusCode) || 502, { "content-type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({ error: error?.message || "fund_unavailable" }));
    }
    return;
  }
  if (requestUrl.pathname === "/api/not-a-leek/nasdaq/sentiment") {
    setApiCors(response);
    if (request.method === "OPTIONS") {
      response.writeHead(204);
      response.end();
      return;
    }
    if (request.method !== "GET") {
      response.writeHead(405, { "content-type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({ error: "method_not_allowed" }));
      return;
    }
    try {
      const data = await usSentimentService.getSentiment({ kline: [] });
      response.writeHead(200, {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "public, max-age=300"
      });
      response.end(JSON.stringify(data));
    } catch (error) {
      response.writeHead(502, { "content-type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({ error: error?.message || "nasdaq_sentiment_unavailable" }));
    }
    return;
  }
  if (requestUrl.pathname === "/api/not-a-leek/quant/trend") {
    setApiCors(response);
    if (request.method === "OPTIONS") {
      response.writeHead(204);
      response.end();
      return;
    }
    if (request.method !== "GET") {
      response.writeHead(405, { "content-type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({ error: "method_not_allowed" }));
      return;
    }
    try {
      const data = await quantService.getTrend({
        market: requestUrl.searchParams.get("market") || "a",
        secid: requestUrl.searchParams.get("secid"),
        range: requestUrl.searchParams.get("range")
      });
      response.writeHead(200, {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "no-store"
      });
      response.end(JSON.stringify(data));
    } catch (error) {
      response.writeHead(Number(error?.statusCode) || 502, { "content-type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({ error: error?.message || "quant_trend_unavailable" }));
    }
    return;
  }
  if (requestUrl.pathname === "/api/not-a-leek/nasdaq/search") {
    setApiCors(response);
    if (request.method === "OPTIONS") {
      response.writeHead(204);
      response.end();
      return;
    }
    if (request.method !== "GET") {
      response.writeHead(405, { "content-type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({ error: "method_not_allowed" }));
      return;
    }
    try {
      const data = await nasdaqService.searchStocks(requestUrl.searchParams.get("q"));
      response.writeHead(200, {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "public, max-age=120"
      });
      response.end(JSON.stringify(data));
    } catch {
      response.writeHead(502, { "content-type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({ error: "nasdaq_search_unavailable" }));
    }
    return;
  }
  if (requestUrl.pathname === "/api/not-a-leek/nasdaq/kline") {
    setApiCors(response);
    if (request.method === "OPTIONS") {
      response.writeHead(204);
      response.end();
      return;
    }
    if (request.method !== "GET") {
      response.writeHead(405, { "content-type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({ error: "method_not_allowed" }));
      return;
    }
    try {
      const data = await nasdaqService.getKline(
        requestUrl.searchParams.get("secid"),
        requestUrl.searchParams.get("range")
      );
      response.writeHead(200, {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "public, max-age=30"
      });
      response.end(JSON.stringify(data));
    } catch (error) {
      response.writeHead(Number(error?.statusCode) || 502, { "content-type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({ error: error?.message || "nasdaq_kline_unavailable" }));
    }
    return;
  }
  if (requestUrl.pathname === "/healthz") {
    response.writeHead(200, { "content-type": "text/plain; charset=utf-8" });
    response.end("ok");
    return;
  }
  if (requestUrl.pathname === "/api/not-a-leek/diagnostics") {
    setApiCors(response);
    if (request.method === "OPTIONS") {
      response.writeHead(204);
      response.end();
      return;
    }
    if (request.method !== "GET") {
      response.writeHead(405, { "content-type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({ error: "method_not_allowed" }));
      return;
    }
    try {
      const [latest, seed] = await Promise.all([
        eastmoneyProvider.inspectLatest(),
        eastmoneyProvider.inspectSeed()
      ]);
      const nasdaq = await nasdaqService.diagnostics();
      response.writeHead(200, {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "no-store"
      });
      response.end(JSON.stringify({ latest, seed, refresh: refreshService.status(), nasdaq }));
    } catch (error) {
      response.writeHead(500, { "content-type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({ error: error?.message || "diagnostics_unavailable" }));
    }
    return;
  }
  if (requestUrl.pathname.startsWith("/api/")) {
    setApiCors(response);
    response.writeHead(404, { "content-type": "application/json; charset=utf-8" });
    response.end(JSON.stringify({ error: "not_found", path: requestUrl.pathname }));
    return;
  }
  response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
  response.end("not found");
});

const wss = new WebSocketServer({ server, path: "/ws", maxPayload: 16 * 1024 });

function handleServerError(error) {
  if (error?.code === "EADDRINUSE") {
    console.error([
      `端口 ${PORT} 已被占用，服务未启动。`,
      `查看占用：lsof -nP -iTCP:${PORT} -sTCP:LISTEN`,
      "结束旧进程后重新执行 npm start，或使用 PORT=3001 npm start 换端口。"
    ].join("\n"));
    process.exit(1);
  }
  console.error(`server error: ${error?.message || error}`);
  process.exit(1);
}

server.on("error", handleServerError);
wss.on("error", handleServerError);
wss.on("connection", socket => {
  socket.isAlive = true;
  socket.on("pong", () => {
    socket.isAlive = true;
    const player = getPlayerBySocket(socket);
    if (player) player.lastSeen = Date.now();
  });

  socket.on("message", raw => {
    let message;
    try {
      message = JSON.parse(raw.toString());
    } catch {
      return;
    }
    if (!message || typeof message !== "object") return;

    const player = getPlayerBySocket(socket);
    if (!player && message.type !== "join") {
      send(socket, { type: "error", code: "join_required", message: "请先加入房间" });
      return;
    }

    if (message.type === "join") handleJoin(socket, message);
    else if (message.type === "move" && player) handleMove(player, message);
    else if (message.type === "action" && player) handleAction(player, message);
    else if (message.type === "chat" && player) handleChat(player, message);
    else if (message.type === "profile" && player) handleProfile(player, message);
    else if (message.type === "ping" && player) {
      player.lastSeen = Date.now();
      send(socket, { type: "pong", serverTime: Date.now() });
    }
  });

  socket.on("close", () => {
    const player = getPlayerBySocket(socket);
    if (player) removePlayer(player);
  });
  socket.on("error", () => {});
});

const snapshotTimer = setInterval(() => {
  const now = Date.now();
  for (const room of rooms.values()) {
    if (!room.players.size) continue;
    broadcast(room, {
      type: "snapshot",
      serverTime: now,
      players: [...room.players.values()].map(publicPlayer)
    });
  }
}, SNAPSHOT_INTERVAL);

const heartbeatTimer = setInterval(() => {
  const now = Date.now();
  for (const room of rooms.values()) {
    for (const player of [...room.players.values()]) {
      if (now - player.lastSeen > PLAYER_TIMEOUT) {
        player.socket.terminate();
        removePlayer(player);
      } else if (player.socket.readyState === WebSocket.OPEN) {
        player.socket.ping();
      }
    }
  }
}, 15000);

function shutdown() {
  crawlScheduler?.stop();
  clearInterval(snapshotTimer);
  clearInterval(heartbeatTimer);
  for (const room of rooms.values()) {
    for (const player of room.players.values()) player.socket.close(1001, "server shutdown");
  }
  wss.close(() => server.close(() => process.exit(0)));
}

process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);

server.listen(PORT, () => {
  console.log(`temple-realtime listening on ${PORT}, max players per room: ${MAX_PLAYERS}`);
  console.log("not-a-leek api: /sentiment, /stocks/*, /nasdaq/*, /quant/trend, /refresh, /diagnostics");
  if (crawlScheduler) {
    crawlScheduler.start().catch(error => {
      console.warn(`[scheduler] start failed: ${error?.message || error}`);
    });
  }
});
