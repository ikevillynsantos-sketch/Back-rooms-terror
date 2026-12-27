// Backrooms Terror — servidor Node para o Render (plano gratuito).
//
// Sem nenhuma dependência: só usa o que já vem no Node. Ele serve o jogo
// (index.html, jogo.js, jogo.css, modelos 3D, áudios e o logo) e cuida do
// multiplayer: salas de 1 a 5 pessoas com código, sala inicial com os
// quadrados verdinhos, chat digitado, assovio, chat de voz (sinalização
// WebRTC — a voz vai direto de um celular para o outro), placar e o
// progresso de cada pessoa (guardado por um cookie no navegador dela).
//
// No Render gratuito o servidor dorme depois de um tempo sem uso e os
// dados da memória (salas, placar e progresso) zeram quando ele reinicia.
// É o comportamento normal do plano gratuito; o jogo continua completo.

"use strict";

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");
const crypto = require("node:crypto");

const PORT = Number(process.env.PORT) || 3000;
const ROOT = __dirname;

// ---------------------------------------------------------------------------
// Estado em memória (salas, jogadores, chat, placar, progresso)
// ---------------------------------------------------------------------------

const players = new Map(); // playerId -> jogador
const rooms = new Map(); // código -> sala
const messagesByRoom = new Map(); // código -> [mensagens]
const voiceSignals = []; // sinalização do chat de voz
let nextMessageId = 1;
let nextSignalId = 1;
const scores = new Map(); // nome -> { name, maxStage, escapes }
const progressByCookie = new Map(); // cookie -> progresso

const STALE_MS = 25000; // some da sala quem ficar 25s sem dar sinal

function cleanupStalePlayers() {
  const limite = Date.now() - STALE_MS;
  for (const [id, p] of players) {
    if (p.updatedAt < limite) players.delete(id);
  }
}

function playersInRoom(code) {
  const lista = [];
  for (const p of players.values()) if (p.room === code) lista.push(p);
  return lista;
}

function addMessage(code, name, text) {
  const lista = messagesByRoom.get(code) || [];
  lista.push({ id: nextMessageId++, name, text, createdAt: Date.now() });
  if (lista.length > 200) lista.splice(0, lista.length - 200);
  messagesByRoom.set(code, lista);
}

function publicPlayer(p) {
  return {
    id: p.id, name: p.name, x: p.x, z: p.z, yaw: p.yaw, stage: p.stage,
    health: p.health, keys: p.keys, skin: p.skin, isMonster: p.isMonster,
    hitTarget: p.hitTarget, hitAt: p.hitAt,
    whistleAt: p.whistleAt, whistleIdx: p.whistleIdx,
  };
}

// ---------------------------------------------------------------------------
// Validação simples (mesmas regras do jogo)
// ---------------------------------------------------------------------------

class ErroDoJogo extends Error {}

function texto(valor, min, max, mensagem) {
  if (typeof valor !== "string") throw new ErroDoJogo(mensagem);
  const t = valor.trim();
  if (t.length < min || t.length > max) throw new ErroDoJogo(mensagem);
  return t;
}

function inteiro(valor, min, max, padrao) {
  const n = Number(valor);
  if (!Number.isFinite(n)) {
    if (padrao !== undefined) return padrao;
    throw new ErroDoJogo("Dados inválidos. Tente de novo.");
  }
  return Math.max(min, Math.min(max, Math.round(n)));
}

function numero(valor, min, max, padrao) {
  const n = Number(valor);
  if (!Number.isFinite(n)) {
    if (padrao !== undefined) return padrao;
    throw new ErroDoJogo("Dados inválidos. Tente de novo.");
  }
  return Math.max(min, Math.min(max, n));
}

function codigoSala(valor) {
  const code = typeof valor === "string" ? valor.trim().toUpperCase() : "";
  if (!/^[A-Z0-9]{4,6}$/.test(code)) throw new ErroDoJogo("Código da sala inválido");
  return code;
}

function nomeJogador(valor) {
  const name = texto(valor, 1, 24, "Digite seu nome");
  return name.toLowerCase() === "sistema" ? "Jogador" : name;
}

function sessao(args) {
  const room = codigoSala(args.room);
  const me = players.get(typeof args.playerId === "string" ? args.playerId : "");
  if (!me || me.token !== args.token || me.room !== room) {
    throw new ErroDoJogo("Sessão inválida. Saia e entre na sala de novo.");
  }
  return { room, me };
}

function progressoDe(ctx) {
  let id = ctx.cookieId;
  if (!id || !/^[a-f0-9-]{16,64}$/i.test(id)) {
    id = crypto.randomUUID();
    ctx.setCookie = id;
  }
  let p = progressByCookie.get(id);
  if (!p) {
    p = { escapes: 0, deaths: 0, bestTimeSec: null, maxMissions: 0, stageUnlocked: 1 };
    progressByCookie.set(id, p);
  }
  return p;
}

// ---------------------------------------------------------------------------
// Ações do jogo (mesmos nomes que o jogo chama)
// ---------------------------------------------------------------------------

const actions = {
  getProgress(args, ctx) {
    const p = progressoDe(ctx);
    return { ...p, stageUnlocked: Math.max(1, Math.min(50, p.stageUnlocked)) };
  },

  recordResult(args, ctx) {
    const p = progressoDe(ctx);
    const escaped = args.escaped === true;
    const timeSec = inteiro(args.timeSec, 0, 86400, 0);
    const stage = inteiro(args.stage, 1, 50, 1);
    p.escapes += escaped ? 1 : 0;
    p.deaths += escaped ? 0 : 1;
    if (escaped) p.bestTimeSec = p.bestTimeSec == null ? timeSec : Math.min(p.bestTimeSec, timeSec);
    p.maxMissions = Math.max(p.maxMissions, inteiro(args.missionsDone, 0, 20, 0));
    if (escaped) p.stageUnlocked = Math.max(p.stageUnlocked, Math.min(50, stage + 1));
    return { ...p };
  },

  // nivel da sala (facil/dificil/insano): quem cria escolhe ao clicar
  // em Comecar e todo mundo entra no mesmo nivel e no mesmo mapa
  joinRoom(args) {
    cleanupStalePlayers();
    const room = codigoSala(args.room);
    const name = nomeJogador(args.name);
    const stage = inteiro(args.stage, 1, 50, 1);
    const skin = inteiro(args.skin, 0, 570425343, 0);
    const isMonster = args.isMonster === true;
    const playerId = crypto.randomUUID();
    const inRoom = playersInRoom(room);
    let roomRow = rooms.get(room);

    if (args.create === true) {
      const capacity = inteiro(args.capacity, 1, 5, 5);
      if (roomRow && inRoom.length > 0) {
        throw new ErroDoJogo("Esse código já é de uma sala com gente dentro. Crie outra sala.");
      }
      roomRow = {
        code: room, capacity, hostPlayerId: playerId,
        lobbySlot: inteiro(args.lobbySlot, 0, 4, 0),
        startedAt: 0, startStage: stage, startDifficulty: "dificil",
      };
      rooms.set(room, roomRow);
    } else if (!roomRow) {
      throw new ErroDoJogo("Sala não encontrada. Confira o código ou crie uma sala nova.");
    }

    const capacity = Math.max(1, Math.min(5, roomRow.capacity));
    if (inRoom.length >= capacity) {
      throw new ErroDoJogo(
        `Sala cheia: já tem ${inRoom.length} de ${capacity} pessoa${capacity === 1 ? "" : "s"} jogando. Peça para criarem uma sala maior ou tente outra sala.`,
      );
    }

    const token = crypto.randomUUID() + crypto.randomUUID();
    players.set(playerId, {
      id: playerId, token, room, name, stage, skin, isMonster,
      x: 0, z: 0, yaw: 0, health: 100, keys: 0,
      hitTarget: "", hitAt: 0, whistleAt: 0, whistleIdx: 0,
      updatedAt: Date.now(),
    });
    addMessage(room, "Sistema", args.create === true
      ? `${name} criou a sala para até ${capacity} pessoa${capacity === 1 ? "" : "s"}.`
      : `${name} entrou na sala (${inRoom.length + 1}/${capacity}).`);

    return {
      playerId, token, room, capacity, playerCount: inRoom.length + 1,
      hostId: roomRow.hostPlayerId, lobbySlot: roomRow.lobbySlot,
      startedAt: roomRow.startedAt, startStage: roomRow.startStage,
      startDifficulty: roomRow.startDifficulty || "dificil",
    };
  },

  syncRoom(args) {
    const { room, me } = sessao(args);
    me.x = numero(args.x, -500, 500, me.x);
    me.z = numero(args.z, -500, 500, me.z);
    me.yaw = numero(args.yaw, -100, 100, me.yaw);
    me.stage = inteiro(args.stage, 1, 50, me.stage);
    me.health = inteiro(args.health, 0, 100, me.health);
    me.keys = inteiro(args.keys, 0, 5, me.keys);
    me.skin = inteiro(args.skin, 0, 570425343, me.skin);
    me.isMonster = args.isMonster === true;
    me.updatedAt = Date.now();
    cleanupStalePlayers();
    const roomRow = rooms.get(room);
    const msgs = (messagesByRoom.get(room) || []).slice(-40);
    return {
      capacity: Math.max(1, Math.min(5, roomRow ? roomRow.capacity : 5)),
      hostId: roomRow ? roomRow.hostPlayerId : "",
      lobbySlot: Math.max(0, Math.min(4, roomRow ? roomRow.lobbySlot : 0)),
      startedAt: roomRow ? roomRow.startedAt : 0,
      startStage: roomRow ? roomRow.startStage : 1,
      startDifficulty: roomRow && roomRow.startDifficulty ? roomRow.startDifficulty : "dificil",
      players: playersInRoom(room).map(publicPlayer),
      messages: msgs,
    };
  },

  configureRoom(args) {
    const { room, me } = sessao(args);
    const roomRow = rooms.get(room);
    if (!roomRow) throw new ErroDoJogo("Sessão inválida. Saia e entre na sala de novo.");
    if (roomRow.hostPlayerId !== me.id) {
      throw new ErroDoJogo("Só quem criou a sala muda quantas pessoas cabem e o quadrado.");
    }
    const capacity = inteiro(args.capacity, 1, 5, roomRow.capacity);
    const lobbySlot = inteiro(args.lobbySlot, 0, 4, roomRow.lobbySlot);
    const inRoom = playersInRoom(room);
    if (capacity < inRoom.length) {
      throw new ErroDoJogo(`Já tem ${inRoom.length} pessoas na sala: não dá para diminuir para ${capacity}.`);
    }
    roomRow.capacity = capacity;
    roomRow.lobbySlot = lobbySlot;
    return { ok: true, capacity, lobbySlot };
  },

  startRoom(args) {
    const { room, me } = sessao(args);
    const roomRow = rooms.get(room);
    if (!roomRow) throw new ErroDoJogo("Sessão inválida. Saia e entre na sala de novo.");
    if (roomRow.hostPlayerId !== me.id) {
      throw new ErroDoJogo("Só quem criou a sala clica em Começar.");
    }
    const stage = inteiro(args.stage, 1, 50, 1);
    const difficulty = ["facil", "dificil", "insano"].includes(args.difficulty)
      ? args.difficulty : "dificil";
    roomRow.startedAt = Date.now();
    roomRow.startStage = stage;
    roomRow.startDifficulty = difficulty;
    const levelLabel = difficulty === "facil" ? "Fácil" : difficulty === "insano" ? "Insano" : "Difícil";
    addMessage(room, "Sistema",
      `${me.name} clicou em Começar: todo mundo do quadrado verdinho entrou no estágio ${stage} do nível ${levelLabel}!`);
    return { ok: true, startedAt: roomRow.startedAt, startStage: stage, startDifficulty: difficulty };
  },

  whistle(args) {
    const { me } = sessao(args);
    me.whistleAt = Date.now();
    me.whistleIdx = inteiro(args.whistleIdx, 0, 2, 0);
    me.updatedAt = Date.now();
    return { ok: true, whistleAt: me.whistleAt, whistleIdx: me.whistleIdx };
  },

  sendVoiceSignal(args) {
    const { room, me } = sessao(args);
    const kind = args.kind;
    if (!["offer", "answer", "ice", "restart"].includes(kind)) {
      throw new ErroDoJogo("Dados inválidos. Tente de novo.");
    }
    const target = players.get(typeof args.toId === "string" ? args.toId : "");
    if (!target || target.room !== room) return { ok: false };
    const payload = typeof args.payload === "string" ? args.payload.slice(0, 12000) : "";
    const limite = Date.now() - 120000;
    for (let i = voiceSignals.length - 1; i >= 0; i--) {
      if (voiceSignals[i].createdAt < limite) voiceSignals.splice(i, 1);
    }
    voiceSignals.push({
      id: nextSignalId++, room, fromId: me.id, toId: target.id,
      kind, payload, createdAt: Date.now(),
    });
    return { ok: true };
  },

  pollVoiceSignals(args) {
    const { room, me } = sessao(args);
    const afterId = inteiro(args.afterId, 0, Number.MAX_SAFE_INTEGER, 0);
    const lista = voiceSignals
      .filter((s) => s.toId === me.id && s.room === room && s.id > afterId)
      .slice(0, 60)
      .map((s) => ({ id: s.id, fromId: s.fromId, kind: s.kind, payload: s.payload }));
    return {
      signals: lista,
      latestId: lista.length > 0 ? lista[lista.length - 1].id : afterId,
    };
  },

  sendChat(args) {
    const { room, me } = sessao(args);
    const text = texto(args.text, 1, 300, "Digite uma mensagem");
    addMessage(room, me.name, text);
    return { ok: true };
  },

  monsterAttack(args) {
    const { room, me } = sessao(args);
    if (!me.isMonster) throw new ErroDoJogo("Só o jogador-monstro pode atacar.");
    const target = players.get(typeof args.targetId === "string" ? args.targetId : "");
    if (!target || target.room !== room || target.stage !== me.stage || target.isMonster) {
      return { ok: false };
    }
    if (Math.hypot(me.x - target.x, me.z - target.z) > 3.2) return { ok: false };
    me.hitTarget = target.id;
    me.hitAt = Date.now();
    me.updatedAt = Date.now();
    return { ok: true };
  },

  submitScore(args) {
    const name = nomeJogador(args.name);
    const stage = inteiro(args.stage, 1, 50, 1);
    const escaped = args.escaped === true;
    const row = scores.get(name) || { name, maxStage: 1, escapes: 0 };
    row.maxStage = Math.max(row.maxStage, escaped ? Math.min(50, stage + 1) : stage);
    row.escapes += escaped ? 1 : 0;
    scores.set(name, row);
    return { ok: true };
  },

  getLeaderboard() {
    const lista = [...scores.values()]
      .sort((a, b) => b.maxStage - a.maxStage || b.escapes - a.escapes)
      .slice(0, 20);
    return { scores: lista };
  },

  leaveRoom(args) {
    const me = players.get(typeof args.playerId === "string" ? args.playerId : "");
    if (!me || me.token !== args.token) return { ok: true };
    players.delete(me.id);
    const rest = playersInRoom(me.room);
    if (rest.length === 0) {
      rooms.delete(me.room);
      messagesByRoom.delete(me.room);
    } else {
      const roomRow = rooms.get(me.room);
      if (roomRow && roomRow.hostPlayerId === me.id) roomRow.hostPlayerId = rest[0].id;
    }
    return { ok: true };
  },
};

// ---------------------------------------------------------------------------
// Arquivos do jogo (todos na raiz do repositório, sem pastas)
// ---------------------------------------------------------------------------

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".glb": "model/gltf-binary",
  ".mp3": "audio/mpeg",
  ".ogg": "audio/ogg",
  ".wav": "audio/wav",
  ".txt": "text/plain; charset=utf-8",
};

// Nunca entrega o código do servidor nem o package.json.
const ARQUIVOS_PROIBIDOS = new Set(["server.js", "package.json", "render.yaml"]);
const gzipCache = new Map();

function servirArquivo(req, res, pathname) {
  let nome = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
  // O jogo pede os modelos/áudios como "assets/arquivo": no repositório
  // eles ficam todos na raiz, então aqui só tiramos a pasta do caminho.
  if (nome.startsWith("assets/")) nome = nome.slice("assets/".length);
  nome = path.basename(decodeURIComponent(nome));
  const ext = path.extname(nome).toLowerCase();
  if (ARQUIVOS_PROIBIDOS.has(nome) || !MIME[ext]) return false;

  const arquivo = path.join(ROOT, nome);
  let stat;
  try {
    stat = fs.statSync(arquivo);
  } catch {
    return false;
  }
  if (!stat.isFile()) return false;

  const etag = `"${stat.size}-${Math.round(stat.mtimeMs)}"`;
  const comHash = /-[a-z0-9]{8}\.[a-z0-9]+$/i.test(nome);
  const cache = comHash
    ? "public, max-age=31536000, immutable"
    : nome === "index.html" || nome === "sw.js" || nome === "manifest.webmanifest"
      || nome === "jogo.js" || nome === "jogo.css"
      ? "no-cache"
      : "public, max-age=86400";

  const headers = {
    "Content-Type": MIME[ext],
    "Cache-Control": cache,
    ETag: etag,
    "X-Content-Type-Options": "nosniff",
    "Accept-Ranges": "bytes",
  };

  if (req.headers["if-none-match"] === etag) {
    res.writeHead(304, headers);
    res.end();
    return true;
  }

  // Áudio/modelo com pedido de pedaço (Range), como o celular pede.
  const range = req.headers.range;
  const m = typeof range === "string" ? /^bytes=(\d*)-(\d*)$/.exec(range) : null;
  if (m && (m[1] !== "" || m[2] !== "")) {
    let start = m[1] === "" ? Math.max(0, stat.size - Number(m[2])) : Number(m[1]);
    let end = m[1] === "" || m[2] === "" ? stat.size - 1 : Math.min(Number(m[2]), stat.size - 1);
    if (start > end || start >= stat.size) {
      res.writeHead(416, { "Content-Range": `bytes */${stat.size}` });
      res.end();
      return true;
    }
    res.writeHead(206, {
      ...headers,
      "Content-Range": `bytes ${start}-${end}/${stat.size}`,
      "Content-Length": end - start + 1,
    });
    if (req.method === "HEAD") { res.end(); return true; }
    fs.createReadStream(arquivo, { start, end }).pipe(res);
    return true;
  }

  const compressivel = [".html", ".js", ".css", ".webmanifest", ".svg", ".txt"].includes(ext);
  const aceitaGzip = /\bgzip\b/.test(req.headers["accept-encoding"] || "");
  if (compressivel && aceitaGzip && stat.size > 1024) {
    let gz = gzipCache.get(nome);
    if (!gz || gz.etag !== etag) {
      gz = { etag, body: zlib.gzipSync(fs.readFileSync(arquivo), { level: 9 }) };
      gzipCache.set(nome, gz);
    }
    res.writeHead(200, {
      ...headers,
      "Content-Encoding": "gzip",
      "Content-Length": gz.body.length,
      Vary: "Accept-Encoding",
    });
    res.end(req.method === "HEAD" ? undefined : gz.body);
    return true;
  }

  res.writeHead(200, { ...headers, "Content-Length": stat.size });
  if (req.method === "HEAD") { res.end(); return true; }
  fs.createReadStream(arquivo).pipe(res);
  return true;
}

// ---------------------------------------------------------------------------
// HTTP
// ---------------------------------------------------------------------------

const pedidosPorIp = new Map();
function passouDoLimite(ip) {
  const agora = Date.now();
  let registro = pedidosPorIp.get(ip);
  if (!registro || agora - registro.inicio > 60000) {
    registro = { inicio: agora, total: 0 };
    pedidosPorIp.set(ip, registro);
  }
  registro.total += 1;
  if (pedidosPorIp.size > 5000) pedidosPorIp.clear();
  return registro.total > 1500; // o jogo sincroniza ~2x por segundo por pessoa
}

function responderJson(res, status, corpo, extraHeaders) {
  const body = JSON.stringify(corpo);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store",
    ...(extraHeaders || {}),
  });
  res.end(body);
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url || "/", "http://localhost");
  const pathname = url.pathname;

  if (pathname === "/healthz") {
    res.writeHead(200, { "Content-Type": "text/plain" });
    res.end("ok");
    return;
  }

  if ((pathname === "/actions" || pathname === "/api/actions") && req.method === "POST") {
    const ip = req.headers["x-forwarded-for"]?.split(",")[0]?.trim() || req.socket.remoteAddress || "?";
    if (passouDoLimite(ip)) {
      responderJson(res, 429, { error: "Muitos pedidos. Espere um pouquinho e tente de novo." });
      return;
    }
    let tamanho = 0;
    const partes = [];
    req.on("data", (parte) => {
      tamanho += parte.length;
      if (tamanho > 65536) {
        responderJson(res, 413, { error: "Pedido grande demais." });
        req.destroy();
        return;
      }
      partes.push(parte);
    });
    req.on("end", () => {
      let pedido;
      try {
        pedido = JSON.parse(Buffer.concat(partes).toString("utf8") || "{}");
      } catch {
        responderJson(res, 400, { error: "Dados inválidos. Tente de novo." });
        return;
      }
      const handler = actions[pedido.action];
      if (!handler) {
        responderJson(res, 404, { error: "Ação não encontrada." });
        return;
      }
      const cookies = {};
      for (const parte of (req.headers.cookie || "").split(";")) {
        const [k, ...v] = parte.trim().split("=");
        if (k) cookies[k] = decodeURIComponent(v.join("=") || "");
      }
      const ctx = { cookieId: cookies["backrooms-progresso"], setCookie: null };
      try {
        const data = handler(pedido.args || {}, ctx);
        const extra = {};
        if (ctx.setCookie) {
          extra["Set-Cookie"] =
            `backrooms-progresso=${ctx.setCookie}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax`;
        }
        responderJson(res, 200, { data }, extra);
      } catch (erro) {
        if (erro instanceof ErroDoJogo) {
          responderJson(res, 400, { error: erro.message });
        } else {
          console.error("Erro na ação", pedido.action, erro);
          responderJson(res, 500, { error: "Algo deu errado no servidor. Tente de novo." });
        }
      }
    });
    return;
  }

  if (req.method === "GET" || req.method === "HEAD") {
    if (servirArquivo(req, res, pathname)) return;
    // Só caminho de PÁGINA (sem extensão de arquivo) abre o jogo.
    // Pedido de arquivo que não existe (modelo .glb, logo .webp,
    // áudio...) recebe 404 de verdade: antes ele recebia a página do
    // jogo com "200 OK", o celular guardava essa página no lugar do
    // logo e dos modelos, e a personagem, o monstro e o logo sumiam
    // da tela no aplicativo instalado (só aparecia o texto do logo).
    const pareceArquivo = /\.[a-z0-9]{2,5}$/i.test(pathname);
    if (!pareceArquivo && servirArquivo(req, res, "/")) return;
  }

  res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
  res.end("Não encontrado");
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Backrooms Terror no ar na porta ${PORT}`);
});
