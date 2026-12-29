const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { WebSocketServer, WebSocket } = require('ws');

const PORT = Number(process.env.PORT || 8080);
const STATIC_DIR = path.resolve(process.env.STATIC_DIR || __dirname);
const LEADERBOARD_FILE = path.resolve(process.env.LEADERBOARD_FILE || path.join(__dirname, 'leaderboard.json'));
const MAX_PLAYERS_PER_ROOM = 4;
const MAX_ENTITIES = 64;
const MAX_WORLD_EVENTS = 300;
const RECONNECT_GRACE_MS = 30_000;
const LOBBY_SPAWN = { x: 14, y: 0, z: 20 };
const lobbyPads = [
  { id: 'pad-1', label: 'SALA 1', x: 8, z: 12, radius: 1.85, status: 'free', hostId: null, mode: null, maxPlayers: 4, stageNum: 1, autoStart: false, playerIds: [] },
  { id: 'pad-2', label: 'SALA 2', x: 12, z: 12, radius: 1.85, status: 'free', hostId: null, mode: null, maxPlayers: 4, stageNum: 1, autoStart: false, playerIds: [] },
  { id: 'pad-3', label: 'SALA 3', x: 16, z: 12, radius: 1.85, status: 'free', hostId: null, mode: null, maxPlayers: 4, stageNum: 1, autoStart: false, playerIds: [] },
  { id: 'pad-4', label: 'SALA 4', x: 20, z: 12, radius: 1.85, status: 'free', hostId: null, mode: null, maxPlayers: 4, stageNum: 1, autoStart: false, playerIds: [] }
];
const lobbyPlayers = new Map(); // playerId -> player
const connections = new Map(); // playerId -> current connection state

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.glb': 'model/gltf-binary',
  '.mp3': 'audio/mpeg',
  '.mp4': 'video/mp4'
};

const rooms = new Map(); // code -> room
const disconnected = new Map(); // playerId -> { roomCode, player, timer }

function makeCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out;
  do {
    out = '';
    for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
  } while (rooms.has(out));
  return out;
}

function clientAddress(req) {
  // Use the transport peer address, not an untrusted X-Forwarded-For header.
  return req.socket.remoteAddress || '';
}

function send(ws, msg) {
  if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
}

function broadcast(room, msg, excludeId = null) {
  const raw = JSON.stringify(msg);
  for (const [pid, player] of room.players) {
    if (pid !== excludeId && player.ws && player.ws.readyState === WebSocket.OPEN) {
      player.ws.send(raw);
    }
  }
}

function publicRoomList() {
  const list = [];
  for (const room of rooms.values()) {
    if (room.isPublic && !room.started && room.players.size < room.maxPlayers) {
      list.push({ code: room.code, stageNum: room.stageNum, count: room.players.size });
    }
  }
  return list;
}

function serializePads() {
  return lobbyPads.map((pad) => ({
    id: pad.id, label: pad.label, x: pad.x, z: pad.z, radius: pad.radius, status: pad.status,
    hostId: pad.hostId, mode: pad.mode, maxPlayers: pad.maxPlayers, stageNum: pad.stageNum,
    autoStart: pad.autoStart, count: pad.playerIds.length, playerIds: [...pad.playerIds],
    players: pad.playerIds.map((id) => { const p = lobbyPlayers.get(id); return p ? { id: p.id, name: p.name } : null; }).filter(Boolean)
  }));
}

function serializeLobbyPlayers() {
  return Array.from(lobbyPlayers.values(), (player) => ({
    id: player.id, name: player.name, avatar: player.avatar, pos: player.pos, yaw: player.yaw,
    state: player.state, speed: player.speed, flashlightOn: player.flashlightOn
  }));
}

function broadcastLobby(msg, excludeId = null) {
  const raw = JSON.stringify(msg);
  for (const [id, player] of lobbyPlayers) {
    if (id !== excludeId && player.ws && player.ws.readyState === WebSocket.OPEN) player.ws.send(raw);
  }
}

function resetPad(pad) {
  pad.status = 'free'; pad.hostId = null; pad.mode = null; pad.maxPlayers = 4;
  pad.stageNum = 1; pad.autoStart = false; pad.playerIds = [];
}

function setConnectionRoom(playerId, room, player) {
  const state = connections.get(playerId);
  if (!state) return;
  state.activeRoom = room; state.activePlayer = player; state.inLobby = false; state.activePadId = null;
  state.activeLobbyPlayer = null;
}

function leavePad(playerId, broadcastChange = true) {
  const pad = lobbyPads.find((candidate) => candidate.playerIds.includes(playerId));
  if (!pad) return;
  pad.playerIds = pad.playerIds.filter((id) => id !== playerId);
  const state = connections.get(playerId);
  if (state) state.activePadId = null;
  if (pad.playerIds.length === 0) resetPad(pad);
  else if (pad.hostId === playerId) {
    pad.hostId = pad.playerIds[0];
    const newHost = lobbyPlayers.get(pad.hostId);
    if (newHost) send(newHost.ws, { type: 'pad_assigned', pad: serializePads().find((item) => item.id === pad.id), isHost: true });
  }
  if (broadcastChange) broadcastLobby({ type: 'lobby_pads', pads: serializePads() });
}

function launchPadMatch(pad) {
  if (!pad || !pad.playerIds.length) return;
  const room = {
    code: makeCode(), hostId: pad.hostId, stageNum: pad.stageNum,
    seed: crypto.randomInt(0, 1_000_000), maxPlayers: pad.maxPlayers, mode: pad.mode || 'multiplayer',
    isPublic: false, started: true, players: new Map(), worldEvents: []
  };
  const transferring = [...pad.playerIds];
  for (const playerId of transferring) {
    const player = lobbyPlayers.get(playerId);
    if (!player) continue;
    setConnectionRoom(playerId, room, player);
    lobbyPlayers.delete(playerId);
    room.players.set(playerId, player);
  }
  rooms.set(room.code, room);
  for (const playerId of transferring) {
    const player = room.players.get(playerId);
    if (!player) continue;
    send(player.ws, { type: 'room_joined', roomCode: room.code, hostId: room.hostId, stageNum: room.stageNum,
      players: serializePlayers(room), reconnectToken: player.reconnectToken, maxPlayers: room.maxPlayers, mode: room.mode });
    send(player.ws, { type: 'game_start', stageNum: room.stageNum, seed: room.seed, roomCode: room.code, maxPlayers: room.maxPlayers, mode: room.mode });
  }
  resetPad(pad);
  for (const playerId of transferring) broadcastLobby({ type: 'lobby_player_left', playerId });
  broadcastLobby({ type: 'lobby_pads', pads: serializePads() });
}

function serializePlayers(room) {
  return Array.from(room.players.values(), (player) => ({
    id: player.id,
    name: player.name,
    avatar: player.avatar,
    pos: player.pos,
    yaw: player.yaw,
    state: player.state,
    speed: player.speed,
    flashlightOn: player.flashlightOn
  }));
}

function error(ws, message) {
  send(ws, { type: 'error', message });
}

function boundedNumber(value, fallback, min, max) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
}

function normalizeName(value) {
  return String(value || 'Explorador').replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 20) || 'Explorador';
}

function normalizeAvatar(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  try {
    const json = JSON.stringify(value);
    return json.length <= 4096 ? JSON.parse(json) : null;
  } catch {
    return null;
  }
}

function createPlayer(id, ws, msg, address) {
  return {
    id,
    ws,
    address,
    reconnectToken: crypto.randomBytes(32).toString('hex'),
    name: normalizeName(msg.name),
    avatar: normalizeAvatar(msg.avatar),
    pos: { x: 6, y: 0, z: 6 },
    yaw: 0,
    state: 'idle',
    speed: 0,
    flashlightOn: true
  };
}

function sendRoomSnapshot(ws, room, player) {
  send(ws, {
    type: 'room_joined',
    roomCode: room.code,
    hostId: room.hostId,
    stageNum: room.stageNum,
    players: serializePlayers(room),
    reconnectToken: player.reconnectToken,
    maxPlayers: room.maxPlayers,
    mode: room.mode || 'multiplayer'
  });
}

function removePlayerFromRoom(playerId, roomCode, immediate = false, expectedPlayer = null) {
  const room = rooms.get(roomCode);
  if (!room) return;
  const player = room.players.get(playerId);
  if (!player || (expectedPlayer && player !== expectedPlayer)) return;

  if (!immediate) {
    const previous = disconnected.get(playerId);
    if (previous) clearTimeout(previous.timer);
    player.ws = null;
    const timer = setTimeout(() => {
      const current = disconnected.get(playerId);
      if (!current || current.player !== player) return;
      disconnected.delete(playerId);
      removePlayerFromRoom(playerId, roomCode, true, player);
    }, RECONNECT_GRACE_MS);
    disconnected.set(playerId, { roomCode, player, timer });
    return;
  }

  room.players.delete(playerId);
  if (room.players.size === 0) {
    rooms.delete(roomCode);
    return;
  }
  if (room.hostId === playerId) room.hostId = room.players.keys().next().value;
  broadcast(room, { type: 'player_left', playerId, hostId: room.hostId });
}

async function serveStatic(req, res, pathname) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' });
    res.end('Method Not Allowed');
    return;
  }

  let decodedPath;
  try {
    decodedPath = decodeURIComponent(pathname);
  } catch {
    res.writeHead(400);
    res.end('Bad Request');
    return;
  }
  if (decodedPath.includes('\0') || decodedPath.includes('\\')) {
    res.writeHead(400);
    res.end('Bad Request');
    return;
  }

  let requestedPath = decodedPath.replace(/^\/+/, '');
  if (!requestedPath || decodedPath.endsWith('/')) requestedPath += 'index.html';

  const parts = requestedPath.split('/');
  const publicRoots = new Set(["BufferGeometryUtils.js", "CopyShader.js", "EffectComposer.js", "GLTFLoader.js", "LuminosityHighPassShader.js", "MaskPass.js", "OutputPass.js", "OutputShader.js", "Pass.js", "RenderPass.js", "RoomEnvironment.js", "ShaderPass.js", "SkeletonUtils.js", "UnrealBloomPass.js", "audio.js", "avatar.js", "breath_female.mp3", "breath_male.mp3", "building_apt.glb", "building_cafe.glb", "building_house_red.glb", "building_shop.glb", "building_townhouse.glb", "car_sedan_blue.glb", "car_suv_red.glb", "carpet_ao.jpg", "carpet_color.jpg", "carpet_normal.jpg", "carpet_rough.jpg", "ceiling_ao.jpg", "ceiling_color.jpg", "ceiling_normal.jpg", "ceiling_rough.jpg", "concrete_color.jpg", "concrete_normal.jpg", "concrete_rough.jpg", "config.js", "creak_reverb.mp3", "door_close.mp3", "door_heavy.mp3", "door_knob.mp3", "door_lock.mp3", "door_open.mp3", "drips.mp3", "drone_creepy.mp3", "drone_creepy_2.mp3", "entities.js", "game.js", "heartbeat.mp3", "hum_fluorescent.mp3", "hum_industrial.mp3", "icon.svg", "impact_heavy.mp3", "index.html", "leaderboard.js", "levels.js", "lobby_wall_color.jpg", "logo3d.js", "manifest.json", "metal_color.jpg", "metal_normal.jpg", "metal_rough.jpg", "monster_blood.mp3", "monster_chew.mp3", "monster_choke.mp3", "monster_eat.mp3", "monster_roar_1.mp3", "monster_roar_2.mp3", "monster_shriek.mp3", "motorcycle.glb", "multiplayer.js", "music_caverns.mp3", "music_dark_ambient.mp3", "p1_01_millon.mp3", "p1_02_kevillyn.mp3", "p1_03_millon.mp3", "p1_04_kevillyn.mp3", "p2_01_kevillyn.mp3", "p2_02_millon.mp3", "p2_03_kevillyn.mp3", "p2_04_kevillyn.mp3", "p2_05_millon.mp3", "personagem-feminina.glb", "personagem-masculino.glb", "pickup_item.mp3", "pool_tile_color.jpg", "pool_tile_normal.jpg", "pool_tile_rough.jpg", "postfx.js", "scream_alt_f.mp3", "scream_alt_m.mp3", "scream_female.mp3", "scream_male.mp3", "static_radio.mp3", "step_carpet_1.mp3", "step_carpet_2.mp3", "step_concrete_1.mp3", "step_concrete_2.mp3", "step_concrete_3.mp3", "step_land.mp3", "step_metal_1.mp3", "step_metal_land.mp3", "step_metal_walk_1.mp3", "step_metal_walk_2.mp3", "step_run_1.mp3", "step_run_2.mp3", "step_soft_1.mp3", "step_soft_2.mp3", "step_soft_3.mp3", "storage.js", "story.js", "street_lamp.glb", "styles.css", "sw.js", "switch_click.mp3", "textures.js", "three.core.js", "three.module.js", "tree_elm.glb", "wall_yellow_color.jpg", "wall_yellow_normal.jpg", "wall_yellow_rough.jpg", "water_loop.mp3", "water_splash.mp3", "whistle_1.mp3", "whistle_2.mp3", "whistle_3.mp3", "wood_color.jpg", "wood_normal.jpg", "wood_rough.jpg", "zombie_brute.glb", "zombie_rotten.glb"]);
  if (parts.length !== 1 || !publicRoots.has(parts[0]) || parts[0].startsWith('.') ||
      path.resolve(STATIC_DIR, requestedPath) === LEADERBOARD_FILE) {
    res.writeHead(404);
    res.end('Not found');
    return;
  }

  try {
    const root = await fs.promises.realpath(STATIC_DIR);
    let filePath = path.resolve(root, requestedPath);
    let relativePath = path.relative(root, filePath);
    if (relativePath === '..' || relativePath.startsWith(`..${path.sep}`) || path.isAbsolute(relativePath)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }

    let realFilePath = await fs.promises.realpath(filePath);
    if (realFilePath === LEADERBOARD_FILE) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    relativePath = path.relative(root, realFilePath);
    if (relativePath === '..' || relativePath.startsWith(`..${path.sep}`) || path.isAbsolute(relativePath)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }

    let stat = await fs.promises.stat(realFilePath);
    if (stat.isDirectory()) {
      realFilePath = await fs.promises.realpath(path.join(realFilePath, 'index.html'));
      relativePath = path.relative(root, realFilePath);
      if (relativePath === '..' || relativePath.startsWith(`..${path.sep}`) || path.isAbsolute(relativePath)) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }
      stat = await fs.promises.stat(realFilePath);
    }
    if (!stat.isFile()) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }

    const contentType = MIME_TYPES[path.extname(realFilePath).toLowerCase()] || 'application/octet-stream';
    const range = req.headers.range;
    if (range && req.method === 'GET') {
      const m = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (m && stat.size > 0) {
        const start = m[1] ? Number(m[1]) : 0;
        const end = m[2] ? Math.min(stat.size - 1, Number(m[2])) : stat.size - 1;
        if (Number.isInteger(start) && Number.isInteger(end) && start >= 0 && start <= end && end < stat.size) {
          res.writeHead(206, {
            'Content-Type': contentType,
            'Content-Range': `bytes ${start}-${end}/${stat.size}`,
            'Accept-Ranges': 'bytes',
            'Content-Length': end - start + 1,
            'X-Content-Type-Options': 'nosniff'
          });
          fs.createReadStream(realFilePath, { start, end }).on('error', () => res.destroy()).pipe(res);
          return;
        }
      }
      res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` });
      res.end();
      return;
    }

    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': stat.size,
      'Accept-Ranges': 'bytes',
      'X-Content-Type-Options': 'nosniff'
    });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    fs.createReadStream(realFilePath).on('error', () => res.destroy()).pipe(res);
  } catch (err) {
    if (err.code === 'ENOENT' || err.code === 'ENOTDIR') {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    res.writeHead(500);
    res.end('Internal Server Error');
  }
}

const LEADERBOARD_LIMIT = 200;
const LEADERBOARD_POST_MAX_BYTES = 4 * 1024;
const LEADERBOARD_DIFFICULTIES = new Set(['normal', 'easy', 'medium', 'hard', 'insane']);
let leaderboardState = null;
let leaderboardLoadPromise = null;
let leaderboardMutation = Promise.resolve();
const leaderboardRateLimits = new Map();

function sanitizeLeaderboardName(value) {
  if (typeof value !== 'string') return 'Explorador';
  const cleaned = value
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/[<>&"'`]/g, '')
    .trim();
  return Array.from(cleaned).slice(0, 20).join('') || 'Explorador';
}

function sortLeaderboard(entries) {
  return entries.sort((a, b) => a.stageNum - b.stageNum || a.timeSeconds - b.timeSeconds ||
    a.createdAt.localeCompare(b.createdAt));
}

function cleanStoredEntry(entry) {
  if (!entry || typeof entry !== 'object' || !Number.isInteger(entry.stageNum) ||
      entry.stageNum < 1 || entry.stageNum > 9 || typeof entry.timeSeconds !== 'number' ||
      !Number.isFinite(entry.timeSeconds) || entry.timeSeconds <= 0 || entry.timeSeconds > 86400) return null;
  const createdAt = typeof entry.createdAt === 'string' && Number.isFinite(Date.parse(entry.createdAt))
    ? entry.createdAt : new Date(0).toISOString();
  return {
    id: typeof entry.id === 'string' && entry.id.length <= 100 ? entry.id : crypto.randomUUID(),
    name: sanitizeLeaderboardName(entry.name),
    stageNum: entry.stageNum,
    timeSeconds: entry.timeSeconds,
    difficulty: LEADERBOARD_DIFFICULTIES.has(entry.difficulty) ? entry.difficulty : 'normal',
    createdAt
  };
}

async function loadLeaderboard() {
  if (leaderboardState) return leaderboardState;
  if (!leaderboardLoadPromise) {
    leaderboardLoadPromise = (async () => {
      try {
        const parsed = JSON.parse(await fs.promises.readFile(LEADERBOARD_FILE, 'utf8'));
        const entries = Array.isArray(parsed.entries)
          ? parsed.entries.map(cleanStoredEntry).filter(Boolean).slice(0, LEADERBOARD_LIMIT)
          : [];
        const updatedAt = typeof parsed.updatedAt === 'string' && Number.isFinite(Date.parse(parsed.updatedAt))
          ? parsed.updatedAt : null;
        leaderboardState = { entries: sortLeaderboard(entries), updatedAt };
      } catch {
        leaderboardState = { entries: [], updatedAt: null };
      }
      return leaderboardState;
    })();
  }
  return leaderboardLoadPromise;
}

async function persistLeaderboard(state) {
  const directory = path.dirname(LEADERBOARD_FILE);
  await fs.promises.mkdir(directory, { recursive: true });
  const temporaryFile = `${LEADERBOARD_FILE}.${process.pid}.${crypto.randomUUID()}.tmp`;
  try {
    await fs.promises.writeFile(temporaryFile, `${JSON.stringify(state, null, 2)}\n`, { flag: 'wx', mode: 0o600 });
    await fs.promises.rename(temporaryFile, LEADERBOARD_FILE);
  } catch (err) {
    await fs.promises.unlink(temporaryFile).catch(() => {});
    throw err;
  }
}

function recordLeaderboardEntry(entry) {
  const operation = leaderboardMutation.then(async () => {
    const current = await loadLeaderboard();
    const existingIndex = current.entries.findIndex((candidate) =>
      candidate.stageNum === entry.stageNum && candidate.name.toLocaleLowerCase() === entry.name.toLocaleLowerCase());
    if (existingIndex >= 0 && current.entries[existingIndex].timeSeconds <= entry.timeSeconds) {
      return { accepted: false, entry: current.entries[existingIndex], updatedAt: current.updatedAt };
    }

    const entries = current.entries.slice();
    if (existingIndex >= 0) entries.splice(existingIndex, 1);
    entries.push(entry);
    sortLeaderboard(entries);
    entries.splice(LEADERBOARD_LIMIT);
    const next = { entries, updatedAt: new Date().toISOString() };
    await persistLeaderboard(next);
    leaderboardState = next;
    return { accepted: true, entry, updatedAt: next.updatedAt, entries: next.entries };
  });
  leaderboardMutation = operation.catch(() => {});
  return operation;
}

async function getLeaderboardSnapshot() {
  await leaderboardMutation;
  const state = await loadLeaderboard();
  return state;
}

function sendJson(res, statusCode, value, headOnly = false) {
  const body = JSON.stringify(value);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store'
  });
  res.end(headOnly ? undefined : body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    let tooLarge = false;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > LEADERBOARD_POST_MAX_BYTES) {
        tooLarge = true;
        chunks.length = 0;
      } else if (!tooLarge) chunks.push(chunk);
    });
    req.on('end', () => {
      if (tooLarge) {
        const err = new Error('Corpo excede 4 KB');
        err.statusCode = 413;
        reject(err);
        return;
      }
      try {
        const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('JSON precisa ser um objeto');
        resolve(value);
      } catch {
        const err = new Error('JSON inválido');
        err.statusCode = 400;
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function checkLeaderboardRateLimit(ip) {
  const now = Date.now();
  const recent = (leaderboardRateLimits.get(ip) || []).filter((time) => now - time < 60_000);
  const last = recent[recent.length - 1];
  if (last !== undefined && now - last < 2_000) {
    leaderboardRateLimits.set(ip, recent);
    return Math.ceil((2_000 - (now - last)) / 1000);
  }
  if (recent.length >= 10) {
    leaderboardRateLimits.set(ip, recent);
    return Math.ceil((60_000 - (now - recent[0])) / 1000);
  }
  recent.push(now);
  leaderboardRateLimits.set(ip, recent);
  if (leaderboardRateLimits.size > 10_000) {
    for (const [address, times] of leaderboardRateLimits) {
      if (!times.length || now - times[times.length - 1] >= 60_000) leaderboardRateLimits.delete(address);
    }
  }
  return 0;
}

async function handleLeaderboard(req, res, url) {
  if (req.method === 'GET' || req.method === 'HEAD') {
    const stageParam = url.searchParams.get('stage');
    const limitParam = url.searchParams.get('limit');
    if (stageParam !== null && !/^[1-9]$/.test(stageParam)) {
      sendJson(res, 400, { ok: false, error: 'stage deve ser um inteiro de 1 a 9' }, req.method === 'HEAD');
      return;
    }
    if (limitParam !== null && !/^(?:[1-9]|[1-9][0-9]|100)$/.test(limitParam)) {
      sendJson(res, 400, { ok: false, error: 'limit deve ser um inteiro de 1 a 100' }, req.method === 'HEAD');
      return;
    }
    const limit = limitParam === null ? 50 : Number(limitParam);
    const state = await getLeaderboardSnapshot();
    const entries = state.entries
      .filter((entry) => stageParam === null || entry.stageNum === Number(stageParam))
      .slice(0, limit);
    sendJson(res, 200, { ok: true, mode: 'shared', entries, updatedAt: state.updatedAt }, req.method === 'HEAD');
    return;
  }

  if (req.method !== 'POST') {
    res.writeHead(405, { Allow: 'GET, POST, HEAD, OPTIONS' });
    res.end();
    return;
  }

  const retryAfter = checkLeaderboardRateLimit(clientAddress(req));
  if (retryAfter > 0) {
    res.setHeader('Retry-After', String(retryAfter));
    sendJson(res, 429, { ok: false, error: 'Rate limit excedido; aguarde antes de enviar novamente.' });
    return;
  }

  let body;
  try {
    body = await readJsonBody(req);
  } catch (err) {
    sendJson(res, err.statusCode || 400, { ok: false, error: err.message || 'Corpo inválido' });
    return;
  }
  if (!Number.isInteger(body.stageNum) || body.stageNum < 1 || body.stageNum > 9) {
    sendJson(res, 400, { ok: false, error: 'stageNum deve ser um inteiro de 1 a 9' });
    return;
  }
  if (typeof body.timeSeconds !== 'number' || !Number.isFinite(body.timeSeconds) ||
      body.timeSeconds <= 0 || body.timeSeconds > 86400) {
    sendJson(res, 400, { ok: false, error: 'timeSeconds deve ser um número finito maior que 0 e até 86400' });
    return;
  }
  const difficulty = body.difficulty === undefined ? 'normal' : body.difficulty;
  if (typeof difficulty !== 'string' || !LEADERBOARD_DIFFICULTIES.has(difficulty)) {
    sendJson(res, 400, { ok: false, error: 'difficulty inválida' });
    return;
  }

  const entry = {
    id: crypto.randomUUID(),
    name: sanitizeLeaderboardName(body.name),
    stageNum: body.stageNum,
    timeSeconds: body.timeSeconds,
    difficulty,
    createdAt: new Date().toISOString()
  };
  try {
    const result = await recordLeaderboardEntry(entry);
    if (result.accepted) {
      for (const client of wss.clients) {
        send(client, { type: 'leaderboard_updated', mode: 'shared', entry: result.entry, entries: result.entries, updatedAt: result.updatedAt });
      }
    }
    sendJson(res, 200, {
      ok: true,
      mode: 'shared',
      accepted: result.accepted,
      ...(result.accepted ? {} : { reason: 'not_better' }),
      entry: result.entry,
      updatedAt: result.updatedAt
    });
  } catch {
    sendJson(res, 500, { ok: false, error: 'Não foi possível persistir o placar' });
  }
}

const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, HEAD, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  let pathname;
  let url;
  try {
    url = new URL(req.url, 'http://localhost');
    pathname = url.pathname;
  } catch {
    res.writeHead(400);
    res.end('Bad Request');
    return;
  }
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }
  if (pathname === '/api/leaderboard') {
    handleLeaderboard(req, res, url).catch(() => sendJson(res, 500, { ok: false, error: 'Erro interno no placar' }));
    return;
  }
  if (pathname === '/healthz') {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(req.method === 'HEAD' ? '' : 'ok');
    return;
  }
  if (pathname === '/health') {
    const body = JSON.stringify({
      ok: true,
      service: 'backrooms-terror-server',
      rooms: rooms.size,
      uptime: Math.round(process.uptime())
    });
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body) });
    if (req.method === 'HEAD') res.end();
    else res.end(body);
    return;
  }
  serveStatic(req, res, pathname);
});

const wss = new WebSocketServer({ server, maxPayload: 256 * 1024 });

wss.on('connection', (ws, req) => {
  const connectionId = crypto.randomUUID().slice(0, 10);
  const address = clientAddress(req);
  const connState = { activeRoom: null, activePlayer: null, inLobby: false, activePadId: null, activeLobbyPlayer: null };
  connections.set(connectionId, connState);
  ws.isAlive = true;

  ws.on('pong', () => { ws.isAlive = true; });
  send(ws, { type: 'welcome', playerId: connectionId });

  ws.on('message', (buf) => {
    let msg;
    try { msg = JSON.parse(String(buf)); }
    catch { error(ws, 'Mensagem JSON inválida.'); return; }
    if (!msg || typeof msg !== 'object' || Array.isArray(msg) || typeof msg.type !== 'string') {
      error(ws, 'Formato de mensagem inválido.'); return;
    }

    const activeRoom = connState.activeRoom;
    const activePlayer = connState.activePlayer;
    const playerId = activePlayer ? activePlayer.id : connectionId;
    const findPad = (padId) => lobbyPads.find((pad) => pad.id === String(padId));
    const leaveLobby = () => {
      if (!connState.inLobby) return;
      leavePad(playerId, false);
      lobbyPlayers.delete(playerId);
      connState.inLobby = false;
      connState.activePadId = null;
      connState.activeLobbyPlayer = null;
      broadcastLobby({ type: 'lobby_player_left', playerId });
      broadcastLobby({ type: 'lobby_pads', pads: serializePads() });
    };

    switch (msg.type) {
      case 'leaderboard_get':
        getLeaderboardSnapshot().then((state) => send(ws, { type: 'leaderboard_data', mode: 'shared', entries: state.entries.slice(0, 50), updatedAt: state.updatedAt }))
          .catch(() => error(ws, 'Não foi possível carregar o placar.'));
        break;
      case 'list_rooms': send(ws, { type: 'rooms', rooms: publicRoomList() }); break;

      case 'join_lobby': {
        if (activePlayer && connections.get(activePlayer.id) === connState) connections.delete(activePlayer.id);
        if (connState.activeRoom && activePlayer) removePlayerFromRoom(activePlayer.id, connState.activeRoom.code, true, activePlayer);
        leaveLobby();
        const player = createPlayer(connectionId, ws, msg, address);
        player.pos = { x: LOBBY_SPAWN.x + (Math.random() * 3 - 1.5), y: 0, z: LOBBY_SPAWN.z + (Math.random() * 1.6 - 0.8) };
        lobbyPlayers.set(player.id, player);
        connState.activeRoom = null; connState.activePlayer = null; connState.inLobby = true; connState.activePadId = null;
        connState.activeLobbyPlayer = player;
        connections.set(player.id, connState);
        send(ws, { type: 'lobby_joined', playerId: player.id, spawn: player.pos, players: serializeLobbyPlayers(), pads: serializePads() });
        broadcastLobby({ type: 'lobby_player_joined', player: { id: player.id, name: player.name, avatar: player.avatar, pos: player.pos, yaw: player.yaw, state: player.state, speed: player.speed, flashlightOn: player.flashlightOn } }, player.id);
        break;
      }
      case 'leave_lobby':
        if (!connState.inLobby) { error(ws, 'Você não está no lobby.'); break; }
        leaveLobby();
        connState.activePlayer = null;
        send(ws, { type: 'lobby_left' });
        break;
      case 'lobby_state': {
        if (!connState.inLobby) { error(ws, 'Você não está no lobby.'); break; }
        const player = lobbyPlayers.get(playerId);
        if (!player) break;
        const pos = msg.pos && typeof msg.pos === 'object' ? msg.pos : {};
        player.pos = { x: boundedNumber(pos.x, player.pos.x, -100000, 100000), y: boundedNumber(pos.y, player.pos.y, -1000, 1000), z: boundedNumber(pos.z, player.pos.z, -100000, 100000) };
        player.yaw = boundedNumber(msg.yaw, player.yaw, -100000, 100000);
        player.state = String(msg.state || 'idle').slice(0, 32);
        player.speed = boundedNumber(msg.speed, 0, 0, 100);
        player.flashlightOn = msg.flashlightOn !== false;
        broadcastLobby({ type: 'lobby_player_state', playerId, pos: player.pos, yaw: player.yaw, state: player.state, speed: player.speed, flashlightOn: player.flashlightOn }, playerId);
        break;
      }
      case 'pad_enter': {
        if (!connState.inLobby) { error(ws, 'Entre no lobby antes de escolher um quadradinho.'); break; }
        const pad = findPad(msg.padId);
        if (!pad) { error(ws, 'Quadradinho inválido.'); break; }
        if (connState.activePadId && connState.activePadId !== pad.id) leavePad(playerId, true);
        if (pad.playerIds.includes(playerId)) {
          send(ws, { type: 'pad_assigned', pad: serializePads().find((item) => item.id === pad.id), isHost: pad.hostId === playerId });
          break;
        }
        if (pad.status === 'free') {
          pad.hostId = playerId; pad.status = 'configuring'; pad.mode = null; pad.maxPlayers = 4; pad.playerIds = [playerId];
          connState.activePadId = pad.id;
          send(ws, { type: 'pad_assigned', pad: serializePads().find((item) => item.id === pad.id), isHost: true });
          broadcastLobby({ type: 'lobby_pads', pads: serializePads() });
        } else if (pad.mode === 'solo') {
          send(ws, { type: 'pad_rejected', padId: pad.id, reason: 'solo', message: 'Este quadradinho está em modo Solo.' });
        } else if (pad.playerIds.length >= pad.maxPlayers) {
          send(ws, { type: 'pad_rejected', padId: pad.id, reason: 'full', message: 'Sala cheia.' });
        } else {
          pad.playerIds.push(playerId); connState.activePadId = pad.id;
          send(ws, { type: 'pad_assigned', pad: serializePads().find((item) => item.id === pad.id), isHost: pad.hostId === playerId });
          broadcastLobby({ type: 'lobby_pads', pads: serializePads() });
          if (pad.status === 'waiting' && pad.autoStart && pad.playerIds.length >= pad.maxPlayers) launchPadMatch(pad);
        }
        break;
      }
      case 'pad_leave':
        if (!connState.inLobby) { error(ws, 'Você não está no lobby.'); break; }
        leavePad(playerId, true); send(ws, { type: 'pad_left' }); break;
      case 'pad_configure': {
        if (!connState.inLobby) { error(ws, 'Você não está no lobby.'); break; }
        const pad = findPad(msg.padId);
        if (!pad || pad.hostId !== playerId || !pad.playerIds.includes(playerId)) { error(ws, 'Somente o líder do quadradinho pode configurá-lo.'); break; }
        if (msg.mode !== 'solo' && msg.mode !== 'multiplayer') { error(ws, 'mode deve ser solo ou multiplayer.'); break; }
        if (!Number.isInteger(msg.stageNum) || msg.stageNum < 1 || msg.stageNum > 9) { error(ws, 'stageNum deve ser um inteiro de 1 a 9.'); break; }
        if (msg.mode === 'solo') {
          if (pad.playerIds.length !== 1) { error(ws, 'O modo Solo exige exatamente um jogador.'); break; }
          pad.mode = 'solo'; pad.maxPlayers = 1; pad.stageNum = msg.stageNum; pad.autoStart = false;
          launchPadMatch(pad);
          break;
        }
        if (!Number.isInteger(msg.maxPlayers) || msg.maxPlayers < 1 || msg.maxPlayers > 4) { error(ws, 'maxPlayers deve ser um inteiro de 1 a 4.'); break; }
        if (msg.maxPlayers < pad.playerIds.length) { error(ws, 'maxPlayers não pode ser menor que o número de jogadores presentes.'); break; }
        pad.mode = 'multiplayer'; pad.maxPlayers = msg.maxPlayers; pad.stageNum = msg.stageNum;
        pad.autoStart = Boolean(msg.autoStart); pad.status = 'waiting';
        broadcastLobby({ type: 'lobby_pads', pads: serializePads() });
        if (msg.startNow || (pad.autoStart && pad.playerIds.length >= pad.maxPlayers)) launchPadMatch(pad);
        break;
      }
      case 'pad_start': {
        if (!connState.inLobby) { error(ws, 'Entre no lobby antes de iniciar a sala.'); break; }
        const pad = findPad(msg.padId);
        if (!pad || pad.hostId !== playerId) { error(ws, 'Somente o líder do quadradinho pode iniciar a sala.'); break; }
        if (pad.mode !== 'multiplayer' || pad.status !== 'waiting') { error(ws, 'Configure o quadradinho em modo Multiplayer antes de iniciar.'); break; }
        if (pad.playerIds.length < 1) { error(ws, 'Não há jogadores na sala.'); break; }
        launchPadMatch(pad); break;
      }

      case 'create_room': {
        if (connState.activeRoom) { error(ws, 'Você já está em uma sala.'); break; }
        leaveLobby();
        const maxPlayers = msg.maxPlayers === undefined ? MAX_PLAYERS_PER_ROOM : msg.maxPlayers;
        if (!Number.isInteger(maxPlayers) || maxPlayers < 1 || maxPlayers > MAX_PLAYERS_PER_ROOM) { error(ws, 'maxPlayers deve ser um inteiro de 1 a 4.'); break; }
        const room = { code: makeCode(), hostId: connectionId, stageNum: Math.round(boundedNumber(msg.stageNum, 1, 1, 9)), seed: crypto.randomInt(0, 1_000_000), maxPlayers, mode: 'multiplayer', isPublic: msg.isPublic !== false, started: false, players: new Map(), worldEvents: [] };
        const player = createPlayer(connectionId, ws, msg, address);
        room.players.set(player.id, player); rooms.set(room.code, room);
        connState.activeRoom = room; connState.activePlayer = player; connState.inLobby = false; connState.activePadId = null;
        sendRoomSnapshot(ws, room, player); break;
      }
      case 'join_room': {
        if (connState.activeRoom) { error(ws, 'Você já está em uma sala.'); break; }
        leaveLobby();
        const code = String(msg.roomCode || '').toUpperCase().trim();
        const room = rooms.get(code);
        if (!room) { error(ws, 'Sala não encontrada.'); break; }
        if (room.players.size >= room.maxPlayers) { error(ws, `Sala cheia (máximo ${room.maxPlayers}).`); break; }
        const player = createPlayer(connectionId, ws, msg, address);
        room.players.set(player.id, player); connState.activeRoom = room; connState.activePlayer = player;
        sendRoomSnapshot(ws, room, player);
        broadcast(room, { type: 'player_joined', player: serializePlayers(room).find((p) => p.id === player.id) }, player.id);
        if (room.started) send(ws, { type: 'game_start', stageNum: room.stageNum, seed: room.seed, roomCode: room.code, maxPlayers: room.maxPlayers, mode: room.mode || 'multiplayer' });
        for (const event of room.worldEvents) send(ws, event);
        break;
      }
      case 'rejoin': {
        const code = String(msg.roomCode || '').toUpperCase().trim();
        const requestedId = String(msg.playerId || '');
        const previous = disconnected.get(requestedId);
        if (!previous || previous.roomCode !== code || previous.player.id !== requestedId || typeof msg.reconnectToken !== 'string' || msg.reconnectToken !== previous.player.reconnectToken) { error(ws, 'Sessão expirada para reconexão.'); break; }
        const room = rooms.get(previous.roomCode);
        if (!room || room.players.get(previous.player.id) !== previous.player) {
          clearTimeout(previous.timer); disconnected.delete(previous.player.id); error(ws, 'Sessão expirada para reconexão.'); break;
        }
        clearTimeout(previous.timer); disconnected.delete(previous.player.id);
        previous.player.ws = ws; previous.player.address = address;
        connState.activeRoom = room; connState.activePlayer = previous.player; connState.inLobby = false; connState.activePadId = null;
        connections.delete(connectionId); connections.set(previous.player.id, connState);
        send(ws, { type: 'welcome', playerId: previous.player.id });
        sendRoomSnapshot(ws, room, previous.player);
        if (room.started) send(ws, { type: 'game_start', stageNum: room.stageNum, seed: room.seed, roomCode: room.code, maxPlayers: room.maxPlayers, mode: room.mode || 'multiplayer' });
        for (const event of room.worldEvents) send(ws, event);
        break;
      }
      case 'start_game': {
        if (!connState.activeRoom || !connState.activePlayer || connState.activeRoom.hostId !== connState.activePlayer.id) break;
        const room = connState.activeRoom;
        room.stageNum = Math.round(boundedNumber(msg.stageNum, room.stageNum, 1, 9));
        room.seed = Math.floor(boundedNumber(msg.seed, crypto.randomInt(0, 1_000_000), 0, 999_999));
        room.started = true; room.worldEvents = [];
        broadcast(room, { type: 'game_start', stageNum: room.stageNum, seed: room.seed }); break;
      }
      case 'player_state': {
        const room = connState.activeRoom; const player = connState.activePlayer;
        if (!room || !player) break;
        const pos = msg.pos && typeof msg.pos === 'object' ? msg.pos : {};
        player.pos = { x: boundedNumber(pos.x, player.pos.x, -100000, 100000), y: boundedNumber(pos.y, player.pos.y, -1000, 1000), z: boundedNumber(pos.z, player.pos.z, -100000, 100000) };
        player.yaw = boundedNumber(msg.yaw, player.yaw, -100000, 100000); player.state = String(msg.state || 'idle').slice(0, 32);
        player.speed = boundedNumber(msg.speed, 0, 0, 100); player.flashlightOn = msg.flashlightOn !== false;
        broadcast(room, { type: 'player_state', playerId: player.id, pos: player.pos, yaw: player.yaw, state: player.state, speed: player.speed, flashlightOn: player.flashlightOn }, player.id); break;
      }
      case 'world_event': {
        const room = connState.activeRoom; const player = connState.activePlayer;
        if (!room || !player) break;
        const event = String(msg.event || '').slice(0, 64);
        if (!event) { error(ws, 'Evento de mundo inválido.'); break; }
        let data = msg.data; if (!data || typeof data !== 'object' || Array.isArray(data)) data = {};
        if (JSON.stringify(data).length > 8192) { error(ws, 'Evento de mundo muito grande.'); break; }
        const packet = { type: 'world_event', event, data, by: player.id };
        room.worldEvents.push(packet); if (room.worldEvents.length > MAX_WORLD_EVENTS) room.worldEvents.shift();
        broadcast(room, packet, player.id); break;
      }
      case 'entity_sync': {
        const room = connState.activeRoom; const player = connState.activePlayer;
        if (!room || !player || room.hostId !== player.id) break;
        const entities = Array.isArray(msg.entities) ? msg.entities.slice(0, MAX_ENTITIES) : [];
        broadcast(room, { type: 'entity_sync', entities }, player.id); break;
      }
      case 'chat': {
        const room = connState.activeRoom; const player = connState.activePlayer;
        if (!room || !player) break;
        const text = String(msg.text || '').replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 180);
        if (!text.trim()) break;
        broadcast(room, { type: 'chat', playerId: player.id, name: player.name, text }); break;
      }
      case 'rtc_offer':
      case 'rtc_answer':
      case 'rtc_ice': {
        const targetId = String(msg.targetId || '');
        if (!targetId) break;
        let targetPlayer = null;
        if (connState.activeRoom) {
          targetPlayer = connState.activeRoom.players.get(targetId);
        } else if (connState.inLobby) {
          targetPlayer = lobbyPlayers.get(targetId);
        }
        if (targetPlayer && targetPlayer.ws && targetPlayer.ws.readyState === WebSocket.OPEN) {
          const packet = { type: msg.type, fromId: playerId };
          if (msg.type === 'rtc_ice') packet.candidate = msg.candidate;
          else packet.sdp = msg.sdp;
          send(targetPlayer.ws, packet);
        }
        break;
      }
      case 'mic_noise': {
        const now = Date.now();
        if (connState._lastMicAt && now - connState._lastMicAt < 220) break;
        connState._lastMicAt = now;
        const level = boundedNumber(msg.level, 0, 0, 1);
        const pos = msg.pos && typeof msg.pos === 'object'
          ? { x: boundedNumber(msg.pos.x, 0, -100000, 100000), y: boundedNumber(msg.pos.y, 0, -1000, 1000), z: boundedNumber(msg.pos.z, 0, -100000, 100000) }
          : null;
        const packet = { type: 'mic_noise', playerId, level, pos };
        if (connState.activeRoom) broadcast(connState.activeRoom, packet, playerId);
        else if (connState.inLobby) broadcastLobby(packet, playerId);
        break;
      }
      case 'player_whistle': {
        const now = Date.now();
        if (connState._lastWhistleAt && now - connState._lastWhistleAt < 650) break;
        connState._lastWhistleAt = now;
        const variant = Math.floor(boundedNumber(msg.variant, 0, 0, 5));
        const pos = msg.pos && typeof msg.pos === 'object'
          ? { x: boundedNumber(msg.pos.x, 0, -100000, 100000), y: boundedNumber(msg.pos.y, 0, -1000, 1000), z: boundedNumber(msg.pos.z, 0, -100000, 100000) }
          : null;
        const packet = { type: 'player_whistle', playerId, variant, pos };
        if (connState.activeRoom) broadcast(connState.activeRoom, packet, playerId);
        else if (connState.inLobby) broadcastLobby(packet, playerId);
        break;
      }
      default: error(ws, 'Tipo de mensagem desconhecido.');
    }
  });

  ws.on('close', () => {
    // A superseded socket must not remove the currently active session.
    if (connState.inLobby) {
      const id = connState.activeLobbyPlayer ? connState.activeLobbyPlayer.id : connectionId;
      const lobbyPlayer = lobbyPlayers.get(id);
      if (lobbyPlayer && lobbyPlayer.ws === ws) {
        leavePad(id);
        lobbyPlayers.delete(id);
        broadcastLobby({ type: 'lobby_player_left', playerId: id });
      }
    }
    if (connState.activeRoom && connState.activePlayer && connState.activePlayer.ws === ws) {
      removePlayerFromRoom(connState.activePlayer.id, connState.activeRoom.code, false, connState.activePlayer);
    }
    const mappedId = connState.activePlayer ? connState.activePlayer.id : (connState.activeLobbyPlayer ? connState.activeLobbyPlayer.id : connectionId);
    if (connections.get(mappedId) === connState) connections.delete(mappedId);
  });
});

// Keepalive ping every 25 seconds.
const heartbeat = setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) { ws.terminate(); continue; }
    ws.isAlive = false;
    ws.ping();
  }
}, 25_000);

wss.on('close', () => clearInterval(heartbeat));
server.on('close', () => clearInterval(heartbeat));

server.listen(PORT, () => {
  console.log(`BACKROOMS TERROR WebSocket Server ativo na porta ${PORT}`);
});
