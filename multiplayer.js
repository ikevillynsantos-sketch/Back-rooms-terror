export function getRenderWebSocketUrl(locationLike = window.location) {
  const hostname = String(locationLike.hostname || '').toLowerCase();
  if (!hostname.endsWith('.onrender.com')) return '';
  const protocol = locationLike.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${locationLike.host}`;
}

export async function getVerifiedSameOriginWebSocketUrl(locationLike = window.location, fetchImpl = globalThis.fetch) {
  if (isGitHubPagesHost(locationLike) || !['http:', 'https:'].includes(locationLike.protocol) || typeof fetchImpl !== 'function') return '';
  try {
    const response = await fetchImpl('./health', { method: 'GET', cache: 'no-store' });
    if (!response.ok) return '';
    const health = await response.json();
    if (health?.service !== 'backrooms-terror-server') return '';
    const protocol = locationLike.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${protocol}//${locationLike.host}`;
  } catch {
    return '';
  }
}

export function isGitHubPagesHost(locationLike = window.location) {
  return String(locationLike.hostname || '').toLowerCase().endsWith('.github.io');
}

const RTC_CONFIG = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' }
  ]
};

export class MultiplayerClient {
  constructor() {
    this.ws = null;
    this.serverUrl = '';
    this.connected = false;
    this.connecting = false;
    this.roomCode = null;
    this.playerId = null;
    this.reconnectToken = null;
    this.isHost = false;
    this.players = new Map();
    this.inLobby = false;
    this.lobbyPlayers = new Map();
    this.lobbyPads = [];
    this.activePadId = null;
    this.publicRooms = [];
    this.reconnectAttempts = 0;
    this.reconnectTimer = null;
    this.manualDisconnect = false;
    this.rejoining = false;
    this.lastSend = 0;
    this.lastMicSend = 0;
    this.onEvent = () => {};

    // WebRTC proximity voice state
    this.localStream = null;
    this.audioCtx = null;
    this.peers = new Map(); // peerId -> { pc, audioEl, sourceNode, pannerNode, gainNode }
  }

  setServerUrl(url) {
    this.serverUrl = (url || '').trim();
  }

  setAudioContext(ctx) {
    this.audioCtx = ctx;
  }

  connect(url) {
    if (url !== undefined) this.setServerUrl(url);
    if (!this.serverUrl) {
      this.onEvent('status', { state: 'unconfigured', message: 'Lobby online indisponível neste endereço.' });
      return Promise.reject(new Error('NO_SERVER'));
    }

    this.manualDisconnect = false;
    this.connecting = true;
    const resumeId = this.roomCode && this.playerId ? this.playerId : null;
    const resumeRoom = this.roomCode;
    this.rejoining = !!resumeId;
    this.onEvent('status', { state: 'connecting', message: 'Conectando ao lobby online...' });

    return new Promise((resolve, reject) => {
      try {
        if (this.ws) {
          this.ws.onclose = null;
          this.ws.close();
        }
        const ws = new WebSocket(this.serverUrl);
        this.ws = ws;
        const timeout = setTimeout(() => {
          if (!this.connected) {
            ws.close();
            this.connecting = false;
            this.onEvent('status', { state: 'error', message: 'Não foi possível conectar agora. Tente novamente em instantes.' });
            reject(new Error('TIMEOUT'));
          }
        }, 7000);

        ws.onopen = () => {
          clearTimeout(timeout);
          this.connected = true;
          this.connecting = false;
          if (!resumeId) this.reconnectAttempts = 0;
          this.onEvent('status', { state: 'connected', message: 'Online — pronto para jogar em grupo.' });
          this.send({ type: 'list_rooms' });
          if (resumeId) this.send({ type: 'rejoin', roomCode: resumeRoom, playerId: resumeId, reconnectToken: this.reconnectToken });
          resolve(true);
        };

        ws.onmessage = (evt) => {
          try {
            const msg = JSON.parse(evt.data);
            this.handleMessage(msg);
          } catch {}
        };

        ws.onerror = () => {
          clearTimeout(timeout);
          this.connecting = false;
          this.onEvent('status', { state: 'error', message: 'Lobby online indisponível no momento.' });
          if (!this.connected) reject(new Error('WS_ERROR'));
        };

        ws.onclose = () => {
          clearTimeout(timeout);
          const wasConnected = this.connected;
          this.connected = false;
          this.connecting = false;
          this.closeAllPeers();
          if (!this.manualDisconnect && (wasConnected || this.roomCode) && this.reconnectAttempts < 6) {
            const delay = Math.min(12000, 1000 * Math.pow(1.8, this.reconnectAttempts++));
            this.onEvent('status', { state: 'reconnecting', message: `Reconectando em ${Math.round(delay / 1000)}s...` });
            clearTimeout(this.reconnectTimer);
            this.reconnectTimer = setTimeout(() => {
              this.connect().catch(() => {});
            }, delay);
          } else if (!this.manualDisconnect) {
            this.onEvent('status', { state: 'disconnected', message: 'Desconectado do lobby online.' });
          }
        };
      } catch (err) {
        this.connecting = false;
        this.onEvent('status', { state: 'error', message: 'Lobby online indisponível no momento.' });
        reject(err);
      }
    });
  }

  disconnect() {
    this.manualDisconnect = true;
    clearTimeout(this.reconnectTimer);
    this.closeAllPeers();
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.connected = false;
    this.roomCode = null;
    this.reconnectToken = null;
    this.isHost = false;
    this.rejoining = false;
    this.reconnectAttempts = 0;
    this.players.clear();
    this.inLobby = false;
    this.lobbyPlayers.clear();
    this.lobbyPads = [];
    this.activePadId = null;
    this.onEvent('status', { state: 'disconnected', message: 'Desconectado.' });
  }

  send(payload) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
      return true;
    }
    return false;
  }

  // ---------- WEBRTC PROXIMITY VOICE ----------
  attachLocalStream(stream) {
    this.localStream = stream || null;
    if (!stream) return;
    const track = stream.getAudioTracks()[0];
    if (!track) return;
    for (const entry of this.peers.values()) {
      const transceiver = entry.pc.getTransceivers().find(t => t.receiver?.track?.kind === 'audio');
      if (!transceiver) continue;
      transceiver.sender.replaceTrack(track).then(() => {
        try { transceiver.direction = 'sendrecv'; } catch {}
        entry.negotiationAllowed = true;
        this.negotiatePeer(entry.peerId);
      }).catch(() => {});
    }
    this.initiateVoiceMesh();
  }

  detachLocalStream() {
    this.localStream = null;
    for (const entry of this.peers.values()) {
      const transceiver = entry.pc.getTransceivers().find(t => t.receiver?.track?.kind === 'audio');
      if (!transceiver) continue;
      transceiver.sender.replaceTrack(null).catch(() => {});
      try { transceiver.direction = 'recvonly'; } catch {}
      entry.negotiationAllowed = true;
      this.negotiatePeer(entry.peerId);
    }
  }

  getActivePeerIds() {
    const ids = new Set();
    if (this.roomCode) {
      for (const id of this.players.keys()) if (id !== this.playerId) ids.add(id);
    } else if (this.inLobby) {
      for (const id of this.lobbyPlayers.keys()) if (id !== this.playerId) ids.add(id);
    }
    return ids;
  }

  initiateVoiceMesh() {
    if (!this.connected || !this.playerId || typeof RTCPeerConnection === 'undefined') return;
    for (const peerId of this.getActivePeerIds()) {
      this.ensurePeer(peerId, this.playerId < peerId);
    }
  }

  ensurePeer(peerId, createOffer = false) {
    if (!peerId || peerId === this.playerId || typeof RTCPeerConnection === 'undefined') return null;
    let entry = this.peers.get(peerId);
    if (entry) return entry;

    const pc = new RTCPeerConnection(RTC_CONFIG);
    const audioEl = document.createElement('audio');
    audioEl.autoplay = true;
    audioEl.playsInline = true;
    entry = {
      peerId,
      pc,
      audioEl,
      sourceNode: null,
      pannerNode: null,
      gainNode: null,
      pendingIce: [],
      makingOffer: false,
      ignoreOffer: false,
      polite: this.playerId > peerId,
      negotiationAllowed: this.playerId < peerId
    };
    this.peers.set(peerId, entry);

    if (this.localStream) {
      const track = this.localStream.getAudioTracks()[0];
      try {
        pc.addTransceiver(track || 'audio', {
          direction: track ? 'sendrecv' : 'recvonly',
          ...(track ? { streams: [this.localStream] } : {})
        });
      } catch {}
    } else {
      try { pc.addTransceiver('audio', { direction: 'recvonly' }); } catch {}
    }

    pc.onicecandidate = (ev) => {
      if (ev.candidate) this.sendRtcIce(peerId, ev.candidate);
    };

    pc.ontrack = (ev) => {
      const remoteStream = ev.streams?.[0] || new MediaStream([ev.track]);
      audioEl.srcObject = remoteStream;
      if (this.audioCtx && !entry.sourceNode) {
        try {
          entry.sourceNode = this.audioCtx.createMediaStreamSource(remoteStream);
          entry.pannerNode = this.audioCtx.createPanner();
          entry.pannerNode.panningModel = 'HRTF';
          entry.pannerNode.distanceModel = 'inverse';
          entry.pannerNode.refDistance = 2.6;
          entry.pannerNode.maxDistance = 26;
          entry.pannerNode.rolloffFactor = 1.45;
          entry.gainNode = this.audioCtx.createGain();
          entry.gainNode.gain.value = 1.0;
          entry.sourceNode.connect(entry.pannerNode);
          entry.pannerNode.connect(entry.gainNode);
          entry.gainNode.connect(this.audioCtx.destination);
          audioEl.muted = true; // Play spatially through Web Audio
        } catch {
          audioEl.muted = false;
          audioEl.play().catch(() => {});
        }
      } else {
        audioEl.play().catch(() => {});
      }
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        this.closePeer(peerId);
      }
    };

    pc.onnegotiationneeded = () => {
      if (entry.negotiationAllowed) this.negotiatePeer(peerId);
    };

    if (createOffer) {
      this.negotiatePeer(peerId);
    }
    return entry;
  }

  async negotiatePeer(peerId) {
    const entry = this.peers.get(peerId);
    if (!entry || !entry.negotiationAllowed || entry.makingOffer || entry.pc.signalingState !== 'stable') return;
    entry.makingOffer = true;
    try {
      const offer = await entry.pc.createOffer();
      if (entry.pc.signalingState !== 'stable') return;
      await entry.pc.setLocalDescription(offer);
      this.sendRtcOffer(peerId, entry.pc.localDescription || offer);
    } catch {}
    finally { entry.makingOffer = false; }
  }

  async flushPendingIce(entry) {
    if (!entry?.pc.remoteDescription) return;
    const candidates = entry.pendingIce.splice(0);
    for (const candidate of candidates) {
      try { await entry.pc.addIceCandidate(new RTCIceCandidate(candidate)); } catch {}
    }
  }

  closePeer(peerId) {
    const entry = this.peers.get(peerId);
    if (!entry) return;
    try { entry.pc.close(); } catch {}
    try { entry.sourceNode?.disconnect(); } catch {}
    try { entry.pannerNode?.disconnect(); } catch {}
    try { entry.gainNode?.disconnect(); } catch {}
    try { entry.audioEl.srcObject = null; } catch {}
    this.peers.delete(peerId);
  }

  closeAllPeers() {
    for (const id of Array.from(this.peers.keys())) this.closePeer(id);
  }

  updateVoiceSpatial(listenerPos, remotePositionsMap) {
    if (!this.audioCtx) return;
    const t = this.audioCtx.currentTime;
    for (const [peerId, entry] of this.peers) {
      if (!entry.pannerNode || !entry.gainNode) continue;
      const pos = remotePositionsMap?.get?.(peerId);
      if (!pos) continue;
      if (entry.pannerNode.positionX) {
        entry.pannerNode.positionX.setValueAtTime(pos.x, t);
        entry.pannerNode.positionY.setValueAtTime((pos.y || 0) + 1.55, t);
        entry.pannerNode.positionZ.setValueAtTime(pos.z, t);
      }
      const dist = Math.hypot(pos.x - listenerPos.x, pos.z - listenerPos.z);
      const gain = dist > 26 ? 0 : Math.max(0.05, Math.min(1, 1 - dist / 28));
      entry.gainNode.gain.setTargetAtTime(gain, t, 0.08);
    }
  }

  async handleRtcOffer(fromId, sdp) {
    const entry = this.ensurePeer(fromId, false);
    if (!entry || !sdp) return;
    try {
      const pc = entry.pc;
      const offerCollision = entry.makingOffer || pc.signalingState !== 'stable';
      entry.ignoreOffer = !entry.polite && offerCollision;
      if (entry.ignoreOffer) {
        entry.pendingIce.length = 0;
        return;
      }
      if (offerCollision && pc.signalingState !== 'stable') await pc.setLocalDescription({ type: 'rollback' });
      await pc.setRemoteDescription(new RTCSessionDescription(sdp));
      await this.flushPendingIce(entry);
      const answer = await entry.pc.createAnswer();
      await entry.pc.setLocalDescription(answer);
      this.sendRtcAnswer(fromId, entry.pc.localDescription || answer);
    } catch {}
  }

  async handleRtcAnswer(fromId, sdp) {
    const entry = this.peers.get(fromId);
    if (!entry || !sdp) return;
    try {
      await entry.pc.setRemoteDescription(new RTCSessionDescription(sdp));
      await this.flushPendingIce(entry);
    } catch {}
  }

  async handleRtcIce(fromId, candidate) {
    const entry = this.ensurePeer(fromId, false);
    if (!entry || !candidate) return;
    if (!entry.pc.remoteDescription) {
      entry.pendingIce.push(candidate);
      return;
    }
    if (entry.ignoreOffer) return;
    try {
      await entry.pc.addIceCandidate(new RTCIceCandidate(candidate));
    } catch {}
  }

  sendRtcOffer(targetId, sdp) {
    return this.send({ type: 'rtc_offer', targetId, sdp });
  }

  sendRtcAnswer(targetId, sdp) {
    return this.send({ type: 'rtc_answer', targetId, sdp });
  }

  sendRtcIce(targetId, candidate) {
    return this.send({ type: 'rtc_ice', targetId, candidate });
  }

  sendMicNoise(level, pos) {
    const now = performance.now();
    if (!this.connected || (!this.roomCode && !this.inLobby) || now - this.lastMicSend < 260) return false;
    this.lastMicSend = now;
    return this.send({
      type: 'mic_noise',
      level: +Math.max(0, Math.min(1, level)).toFixed(2),
      pos: pos ? { x: +pos.x.toFixed(2), y: +pos.y.toFixed(2), z: +pos.z.toFixed(2) } : null
    });
  }

  sendWhistle(pos, variant = 0) {
    if (!this.connected || (!this.roomCode && !this.inLobby)) return false;
    return this.send({
      type: 'player_whistle',
      variant: Number(variant) || 0,
      pos: pos ? { x: +pos.x.toFixed(2), y: +pos.y.toFixed(2), z: +pos.z.toFixed(2) } : null
    });
  }

  handleMessage(msg) {
    switch (msg.type) {
      case 'welcome':
        if (!this.rejoining) this.playerId = msg.playerId;
        break;
      case 'rooms':
        this.publicRooms = msg.rooms || [];
        this.onEvent('rooms', this.publicRooms);
        break;
      case 'room_joined':
        this.closeAllPeers();
        this.inLobby = false;
        this.lobbyPlayers.clear();
        this.lobbyPads = [];
        this.activePadId = null;
        this.roomCode = msg.roomCode;
        this.reconnectToken = msg.reconnectToken || null;
        this.rejoining = false;
        this.reconnectAttempts = 0;
        this.isHost = msg.hostId === this.playerId;
        this.players.clear();
        for (const p of (msg.players || [])) this.players.set(p.id, p);
        this.onEvent('room_joined', msg);
        this.initiateVoiceMesh();
        break;
      case 'player_joined':
        this.players.set(msg.player.id, msg.player);
        this.onEvent('player_joined', msg.player);
        if (this.playerId) this.ensurePeer(msg.player.id, this.playerId < msg.player.id);
        break;
      case 'player_left':
        this.players.delete(msg.playerId);
        this.closePeer(msg.playerId);
        if (msg.hostId) this.isHost = msg.hostId === this.playerId;
        this.onEvent('player_left', msg);
        break;
      case 'player_state': {
        const p = this.players.get(msg.playerId);
        if (p) {
          p.pos = msg.pos;
          p.yaw = msg.yaw;
          p.state = msg.state;
          p.speed = msg.speed;
          p.flashlightOn = msg.flashlightOn;
        }
        this.onEvent('player_state', msg);
        break;
      }
      case 'game_start':
        this.onEvent('game_start', msg);
        break;
      case 'world_event':
        this.onEvent('world_event', msg);
        break;
      case 'entity_sync':
        this.onEvent('entity_sync', msg);
        break;
      case 'chat':
        this.onEvent('chat', msg);
        break;
      case 'mic_noise':
        this.onEvent('mic_noise', msg);
        break;
      case 'player_whistle':
        this.onEvent('player_whistle', msg);
        break;
      case 'rtc_offer':
        this.handleRtcOffer(msg.fromId, msg.sdp);
        break;
      case 'rtc_answer':
        this.handleRtcAnswer(msg.fromId, msg.sdp);
        break;
      case 'rtc_ice':
        this.handleRtcIce(msg.fromId, msg.candidate);
        break;
      case 'leaderboard_data':
        this.onEvent('leaderboard_data', msg);
        break;
      case 'leaderboard_updated':
        this.onEvent('leaderboard_updated', msg);
        break;
      case 'lobby_joined':
        this.closeAllPeers();
        this.inLobby = true;
        this.roomCode = null;
        this.isHost = false;
        this.activePadId = null;
        this.players.clear();
        this.lobbyPlayers.clear();
        for (const p of (msg.players || [])) this.lobbyPlayers.set(p.id, p);
        this.lobbyPads = msg.pads || [];
        this.onEvent('lobby_joined', msg);
        this.initiateVoiceMesh();
        break;
      case 'lobby_player_joined':
        if (msg.player?.id) this.lobbyPlayers.set(msg.player.id, msg.player);
        this.onEvent('lobby_player_joined', msg.player);
        if (this.playerId && msg.player?.id) this.ensurePeer(msg.player.id, this.playerId < msg.player.id);
        break;
      case 'lobby_player_left':
        this.lobbyPlayers.delete(msg.playerId);
        this.closePeer(msg.playerId);
        this.onEvent('lobby_player_left', msg);
        break;
      case 'lobby_player_state': {
        const lp = this.lobbyPlayers.get(msg.playerId);
        if (lp) {
          lp.pos = msg.pos;
          lp.yaw = msg.yaw;
          lp.state = msg.state;
          lp.speed = msg.speed;
          lp.flashlightOn = msg.flashlightOn;
        }
        this.onEvent('lobby_player_state', msg);
        break;
      }
      case 'lobby_pads':
        this.lobbyPads = msg.pads || [];
        this.onEvent('lobby_pads', this.lobbyPads);
        break;
      case 'pad_assigned':
        this.activePadId = msg.pad?.id || null;
        this.onEvent('pad_assigned', msg);
        break;
      case 'pad_left':
        this.activePadId = null;
        this.onEvent('pad_left', msg);
        break;
      case 'pad_rejected':
        this.onEvent('pad_rejected', msg);
        break;
      case 'error':
        this.onEvent('error', msg);
        break;
    }
  }

  createRoom({ name, avatar, stageNum = 1, isPublic = true }) {
    return this.send({ type: 'create_room', name, avatar, stageNum, isPublic });
  }

  joinRoom({ roomCode, name, avatar }) {
    return this.send({ type: 'join_room', roomCode: (roomCode || '').toUpperCase().trim(), name, avatar });
  }

  listRooms() {
    return this.send({ type: 'list_rooms' });
  }

  startMatch(stageNum = 1) {
    return this.send({ type: 'start_game', stageNum, seed: Math.floor(Math.random() * 999999) });
  }

  sendPlayerState(pos, yaw, state, speed, flashlightOn) {
    const now = performance.now();
    if (!this.connected || !this.roomCode || now - this.lastSend < 55) return;
    this.lastSend = now;
    this.send({
      type: 'player_state',
      pos: { x: +pos.x.toFixed(2), y: +pos.y.toFixed(2), z: +pos.z.toFixed(2) },
      yaw: +yaw.toFixed(3),
      state,
      speed: +speed.toFixed(2),
      flashlightOn
    });
  }

  sendWorldEvent(event, data = {}) {
    if (!this.connected || !this.roomCode) return;
    this.send({ type: 'world_event', event, data });
  }

  sendEntities(entities) {
    if (!this.connected || !this.roomCode || !this.isHost) return;
    const now = performance.now();
    if (this._lastEnt && now - this._lastEnt < 90) return;
    this._lastEnt = now;
    this.send({
      type: 'entity_sync',
      entities: entities.map(e => ({
        type: e.type,
        x: +e.root.position.x.toFixed(2),
        z: +e.root.position.z.toFixed(2),
        yaw: +e.root.rotation.y.toFixed(3),
        state: e.state
      }))
    });
  }

  sendChat(text) {
    return this.send({ type: 'chat', text: String(text).slice(0, 180) });
  }

  joinLobby({ name, avatar }) {
    return this.send({ type: 'join_lobby', name, avatar });
  }

  leaveLobby() {
    this.inLobby = false;
    this.activePadId = null;
    this.lobbyPlayers.clear();
    this.closeAllPeers();
    return this.send({ type: 'leave_lobby' });
  }

  sendLobbyState(pos, yaw, state, speed, flashlightOn) {
    const now = performance.now();
    if (!this.connected || !this.inLobby || now - this.lastSend < 55) return;
    this.lastSend = now;
    this.send({
      type: 'lobby_state',
      pos: { x: +pos.x.toFixed(2), y: +pos.y.toFixed(2), z: +pos.z.toFixed(2) },
      yaw: +yaw.toFixed(3),
      state,
      speed: +speed.toFixed(2),
      flashlightOn
    });
  }

  enterPad(padId) {
    return this.send({ type: 'pad_enter', padId });
  }

  leavePad() {
    return this.send({ type: 'pad_leave' });
  }

  configurePad({ padId, mode, maxPlayers, stageNum, autoStart, startNow }) {
    return this.send({ type: 'pad_configure', padId, mode, maxPlayers, stageNum, autoStart, startNow });
  }

  startPadMatch(padId) {
    return this.send({ type: 'pad_start', padId });
  }
}
