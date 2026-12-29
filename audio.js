const AUDIO_FILES = {
  // 11 arquivos ORIGINAIS do backup do usuário (byte-a-byte idênticos)
  whistle_1: './whistle_1.mp3',          // assovio-kevillyn-1-zw2mcvkq.mp3
  whistle_2: './whistle_2.mp3',          // assovio-kevillyn-2-9nb6n36h.mp3
  whistle_3: './whistle_3.mp3',          // assovio-kevillyn-3-9k5sek2c.mp3
  monster_roar_1: './monster_roar_1.mp3',// barulho-monstro-kevillyn-ynda88n2.mp3
  monster_roar_2: './monster_roar_2.mp3',// barulho-monstro-kevillyn-2-7rkxbe78.mp3
  scream_male: './scream_male.mp3',      // grito-masculino-kevillyn-hw61m1b0.mp3
  scream_female: './scream_female.mp3',  // grito-menina-kevillyn-gmbxw7z6.mp3
  monster_eat: './monster_eat.mp3',      // monstro-comendo-0zdt1rmg.mp3
  monster_choke: './monster_choke.mp3',  // monstro-engasgo-1grydzxg.mp3
  monster_chew: './monster_chew.mp3',    // monstro-mastigando-cp5c94wc.mp3
  monster_blood: './monster_blood.mp3',  // monstro-sangue-sxwypc7j.mp3

  // Extras / passos reais (Meta Open Sound CC0)
  step_carpet_1: './step_carpet_1.mp3',
  step_carpet_2: './step_carpet_2.mp3',
  step_soft_1: './step_soft_1.mp3',
  step_soft_2: './step_soft_2.mp3',
  step_soft_3: './step_soft_3.mp3',
  step_concrete_1: './step_concrete_1.mp3',
  step_concrete_2: './step_concrete_2.mp3',
  step_concrete_3: './step_concrete_3.mp3',
  step_metal_1: './step_metal_1.mp3',
  step_metal_walk_1: './step_metal_walk_1.mp3',
  step_metal_walk_2: './step_metal_walk_2.mp3',
  step_metal_land: './step_metal_land.mp3',
  step_run_1: './step_run_1.mp3',
  step_run_2: './step_run_2.mp3',
  step_land: './step_land.mp3',
  water_splash: './water_splash.mp3',

  // Portas, interações, impactos
  door_open: './door_open.mp3',
  door_close: './door_close.mp3',
  door_lock: './door_lock.mp3',
  door_knob: './door_knob.mp3',
  door_heavy: './door_heavy.mp3',
  switch_click: './switch_click.mp3',
  pickup_item: './pickup_item.mp3',
  impact_heavy: './impact_heavy.mp3',
  creak_reverb: './creak_reverb.mp3',

  // Respiração, batimento cardíaco (Voicenux + Meta CC0)
  breath_male: './breath_male.mp3',
  breath_female: './breath_female.mp3',
  heartbeat: './heartbeat.mp3',

  // Camadas complementares de ambiência (CC0)
  hum_fluorescent: './hum_fluorescent.mp3',
  hum_industrial: './hum_industrial.mp3',
  drone_creepy: './drone_creepy.mp3',
  drone_creepy_2: './drone_creepy_2.mp3',
  water_loop: './water_loop.mp3',
  drips: './drips.mp3',
  static_radio: './static_radio.mp3',
  music_dark_ambient: './music_dark_ambient.mp3',
  music_caverns: './music_caverns.mp3',

  // Vozes PT-BR das intros (Kevillyn & Millon)
  voice_p1_01: './p1_01_millon.mp3',
  voice_p1_02: './p1_02_kevillyn.mp3',
  voice_p1_03: './p1_03_millon.mp3',
  voice_p1_04: './p1_04_kevillyn.mp3',
  voice_p2_01: './p2_01_kevillyn.mp3',
  voice_p2_02: './p2_02_millon.mp3',
  voice_p2_03: './p2_03_kevillyn.mp3',
  voice_p2_04: './p2_04_kevillyn.mp3',
  voice_p2_05: './p2_05_millon.mp3'
};

// Constantes exatas da primeira versão (jogo.js no backup)
const WHISTLE_KEYS = ['whistle_1', 'whistle_2', 'whistle_3'];
const WHISTLE_OFFSETS = [0.48, 0.12, 0.66]; // OO
const WHISTLE_GAINS = [1.0, 0.4, 1.15];     // RO
const ORIG_SAMPLE_GAINS = {                 // IO
  monster_roar_1: 0.8,
  monster_roar_2: 1.25,
  scream_female: 1.0,
  scream_male: 1.05,
  monster_chew: 1.25,
  monster_blood: 1.2,
  monster_eat: 2.0,
  monster_choke: 0.9
};
const ORIG_CHORDS = [
  [110, 130.81, 164.81, 233.08],
  [98, 116.54, 146.83, 185],
  [87.31, 103.83, 130.81, 164.81],
  [82.41, 98, 123.47, 174.61],
  [73.42, 87.31, 110, 155.56]
];
const ORIG_MELODY_NOTES = [415.3, 440, 466.16, 523.25, 587.33, 622.25, 698.46, 739.99];

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

export class HorrorAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.sfxGain = null;
    this.musicGain = null;
    this.origHumGain = null;
    this.origHumOsc1 = null;
    this.origHumOsc2 = null;
    this.origMusicGain = null;
    this.musicTimer = null;
    this.chordIdx = 0;
    this.intensity = 0;

    this.buffers = new Map();
    this.loading = new Map();
    this.ambientSources = [];
    this.unlocked = false;
    this.volumes = { master: 0.85, sfx: 0.9, music: 0.55 };
    this.currentStage = 0;
    this.fearLevel = 0;
    this.hiddenIntensity = 0;
    this.heartbeatTimer = 0;
    this.breathTimer = 0;
    this.dripTimer = 0;
    this.distantTimer = 0;
    this.playerGender = 'male';

    // Prioridade de voz do monstro idêntica à primeira versão
    this.nextWhistleIdx = 0;
    this.monsterVoiceUntil = 0;
    this.monsterVoiceSource = null;
    this.nextMonsterNoiseIsNew = true;

    // Microfone real
    this.micStream = null;
    this.micSource = null;
    this.micAnalyser = null;
    this.micData = null;
    this.micEnabled = false;
    this.micLevel = 0;
    this.micThreshold = 0.08;
    this.preloaded = false;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.sfxGain = this.ctx.createGain();
    this.musicGain = this.ctx.createGain();

    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -12;
    comp.knee.value = 18;
    comp.ratio.value = 5;
    comp.attack.value = 0.005;
    comp.release.value = 0.22;

    this.sfxGain.connect(comp);
    this.musicGain.connect(comp);
    comp.connect(this.master);
    this.master.connect(this.ctx.destination);

    // Zumbido fluorescente contínuo original da primeira versão (120Hz sawtooth + 240Hz sine -> lowpass 500Hz)
    try {
      const hum1 = this.ctx.createOscillator();
      hum1.type = 'sawtooth';
      hum1.frequency.value = 120;
      const hum2 = this.ctx.createOscillator();
      hum2.type = 'sine';
      hum2.frequency.value = 240;
      const humFilter = this.ctx.createBiquadFilter();
      humFilter.type = 'lowpass';
      humFilter.frequency.value = 500;
      this.origHumGain = this.ctx.createGain();
      this.origHumGain.gain.value = 0.012;
      hum1.connect(humFilter);
      hum2.connect(humFilter);
      humFilter.connect(this.origHumGain);
      this.origHumGain.connect(this.musicGain);
      hum1.start();
      hum2.start();
      this.origHumOsc1 = hum1;
      this.origHumOsc2 = hum2;

      // Bus dedicado aos acordes e notas fantasmagóricas originais
      this.origMusicGain = this.ctx.createGain();
      this.origMusicGain.gain.value = 0.58;
      this.origMusicGain.connect(this.musicGain);
    } catch {}

    this.applyVolumes();
    this.unlocked = true;

    if (!this.preloaded) {
      this.preloaded = true;
      this.preloadEssential();
    }
  }

  preloadEssential() {
    const keys = [
      // Prioridade máxima: os 11 áudios originais da primeira versão
      'monster_roar_1', 'monster_roar_2',
      'scream_male', 'scream_female',
      'monster_eat', 'monster_choke', 'monster_chew', 'monster_blood',
      'whistle_1', 'whistle_2', 'whistle_3',
      // Camadas complementares
      'hum_fluorescent', 'hum_industrial', 'drone_creepy', 'drone_creepy_2',
      'water_loop', 'drips',
      'step_carpet_1', 'step_carpet_2', 'step_soft_1', 'step_soft_2',
      'step_concrete_1', 'step_concrete_2', 'step_concrete_3',
      'step_metal_walk_1', 'step_metal_walk_2', 'step_run_1', 'step_run_2', 'water_splash',
      'door_open', 'door_close', 'door_lock', 'door_knob', 'door_heavy',
      'switch_click', 'pickup_item', 'impact_heavy', 'creak_reverb',
      'heartbeat', 'breath_male', 'breath_female'
    ];
    for (const k of keys) this.loadBuffer(k);
  }

  async loadBuffer(key) {
    if (!this.ctx) return null;
    if (this.buffers.has(key)) return this.buffers.get(key);
    if (this.loading.has(key)) return this.loading.get(key);
    const url = AUDIO_FILES[key];
    if (!url) return null;
    const p = fetch(url)
      .then((r) => (r.ok ? r.arrayBuffer() : null))
      .then((ab) => (ab ? this.ctx.decodeAudioData(ab) : null))
      .then((buf) => {
        if (buf) this.buffers.set(key, buf);
        this.loading.delete(key);
        return buf;
      })
      .catch(() => {
        this.loading.delete(key);
        return null;
      });
    this.loading.set(key, p);
    return p;
  }

  setVolumes({ master, sfx, music }) {
    if (master !== undefined) this.volumes.master = master;
    if (sfx !== undefined) this.volumes.sfx = sfx;
    if (music !== undefined) this.volumes.music = music;
    this.applyVolumes();
  }

  setPlayerGender(gender) {
    this.playerGender = gender === 'female' ? 'female' : 'male';
  }

  setHum(level) {
    if (this.ctx && this.origHumGain) {
      this.origHumGain.gain.setTargetAtTime(Math.max(0, level), this.ctx.currentTime, 0.1);
    }
  }

  setIntensity(level) {
    this.intensity = Math.max(0, Math.min(1, level));
  }

  applyVolumes() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(Math.max(0, this.volumes.master), now, 0.04);
    this.sfxGain.gain.setTargetAtTime(Math.max(0, this.volumes.sfx), now, 0.04);
    this.musicGain.gain.setTargetAtTime(Math.max(0, this.volumes.music), now, 0.04);
  }

  // Fundo musical EXATO da primeira versão (jogo.js no backup)
  startOrigMusic() {
    this.init();
    if (!this.ctx || !this.origMusicGain || this.musicTimer) return;
    const playChord = () => {
      if (!this.ctx || !this.origMusicGain) return;
      const chord = ORIG_CHORDS[this.chordIdx % ORIG_CHORDS.length] || ORIG_CHORDS[0];
      this.chordIdx++;
      const now = this.ctx.currentTime;
      const dur = 6.4;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(320 + this.intensity * 700, now);
      filter.frequency.linearRampToValueAtTime(620 + this.intensity * 1500, now + dur * 0.55);
      filter.frequency.linearRampToValueAtTime(300 + this.intensity * 600, now + dur);
      filter.connect(this.origMusicGain);

      // Acorde triangle com detune [-11, 8] -> inversão s * -1.6
      for (const freq of chord) {
        for (const det of [-11, 8]) {
          const osc = this.ctx.createOscillator();
          osc.type = 'triangle';
          osc.frequency.value = freq;
          osc.detune.setValueAtTime(det, now);
          osc.detune.linearRampToValueAtTime(det * -1.6, now + dur);
          const g = this.ctx.createGain();
          g.gain.setValueAtTime(0, now);
          g.gain.linearRampToValueAtTime(0.042 + this.intensity * 0.036, now + 2.1);
          g.gain.linearRampToValueAtTime(0, now + dur);
          osc.connect(g);
          g.connect(filter);
          osc.start(now);
          osc.stop(now + dur + 0.1);
        }
      }

      // Sub-drone grave (0.5x e 0.53x da fundamental)
      for (const ratio of [0.5, 0.53]) {
        const sub = this.ctx.createOscillator();
        sub.type = 'sine';
        sub.frequency.value = (chord[0] || 110) * ratio;
        const sg = this.ctx.createGain();
        sg.gain.setValueAtTime(0, now);
        sg.gain.linearRampToValueAtTime(ratio === 0.5 ? 0.09 : 0.042, now + 1.6);
        sg.gain.linearRampToValueAtTime(0, now + dur);
        sub.connect(sg);
        sg.connect(this.origMusicGain);
        sub.start(now);
        sub.stop(now + dur + 0.1);
      }

      // Notas agudas fantasmagóricas dissonantes (exatamente como no original)
      if (Math.random() > 0.3) {
        const note = pick(ORIG_MELODY_NOTES);
        const startT = now + 0.5 + Math.random() * 3.2;
        const ratios = Math.random() > 0.55 ? [1, 1.0595] : [1];
        for (const r of ratios) {
          const osc = this.ctx.createOscillator();
          osc.type = 'sine';
          osc.frequency.value = note * r;
          const g = this.ctx.createGain();
          g.gain.setValueAtTime(0, startT);
          g.gain.linearRampToValueAtTime(0.032 + this.intensity * 0.026, startT + 0.04);
          g.gain.exponentialRampToValueAtTime(0.0005, startT + 3.1);
          osc.connect(g);
          g.connect(this.origMusicGain);
          osc.start(startT);
          osc.stop(startT + 3.3);
        }
      }
    };
    playChord();
    this.musicTimer = setInterval(playChord, 5200);
  }

  stopOrigMusic() {
    if (this.musicTimer) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  updateListener(pos, forward, up) {
    if (!this.ctx || !this.ctx.listener) return;
    const l = this.ctx.listener;
    const t = this.ctx.currentTime;
    if (l.positionX) {
      l.positionX.setValueAtTime(pos.x, t);
      l.positionY.setValueAtTime(pos.y, t);
      l.positionZ.setValueAtTime(pos.z, t);
      l.forwardX.setValueAtTime(forward.x, t);
      l.forwardY.setValueAtTime(forward.y, t);
      l.forwardZ.setValueAtTime(forward.z, t);
      l.upX.setValueAtTime(up.x, t);
      l.upY.setValueAtTime(up.y, t);
      l.upZ.setValueAtTime(up.z, t);
    } else if (l.setPosition) {
      l.setPosition(pos.x, pos.y, pos.z);
      l.setOrientation(forward.x, forward.y, forward.z, up.x, up.y, up.z);
    }
  }

  createPanner(pos, refDist = 3.2, maxDist = 32) {
    const p = this.ctx.createPanner();
    p.panningModel = 'HRTF';
    p.distanceModel = 'inverse';
    p.refDistance = refDist;
    p.maxDistance = maxDist;
    p.rolloffFactor = 1.35;
    if (p.positionX) {
      p.positionX.value = pos.x;
      p.positionY.value = pos.y;
      p.positionZ.value = pos.z;
    } else if (p.setPosition) {
      p.setPosition(pos.x, pos.y, pos.z);
    }
    return p;
  }

  playBuffer(key, {
    gain = 0.5,
    rate = 1.0,
    loop = false,
    bus = 'sfx',
    pos = null,
    refDist = 3.2,
    maxDist = 32,
    lowpass = 0,
    fadeIn = 0,
    offset = 0
  } = {}) {
    if (!this.ctx || !this.unlocked) return null;
    const playNow = (buf) => {
      if (!buf || !this.ctx) return null;
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = loop;
      src.playbackRate.value = rate;

      let tail = src;
      if (lowpass > 0) {
        const f = this.ctx.createBiquadFilter();
        f.type = 'lowpass';
        f.frequency.value = lowpass;
        tail.connect(f);
        tail = f;
      }

      const g = this.ctx.createGain();
      const now = this.ctx.currentTime;
      if (fadeIn > 0) {
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(gain, now + fadeIn);
      } else {
        g.gain.setValueAtTime(gain, now);
      }
      tail.connect(g);

      const dest = bus === 'music' ? this.musicGain : this.sfxGain;
      if (pos) {
        const pan = this.createPanner(pos, refDist, maxDist);
        g.connect(pan);
        pan.connect(dest);
      } else {
        g.connect(dest);
      }
      try {
        const startOffset = offset > 0 ? Math.min(offset, Math.max(0, buf.duration - 0.05)) : 0;
        src.start(now, startOffset);
      } catch {}
      return { src, gain: g, buf };
    };

    const cached = this.buffers.get(key);
    if (cached) return playNow(cached);
    this.loadBuffer(key).then((buf) => {
      if (buf && !loop) playNow(buf);
    });
    return null;
  }

  // Reprodução de samples originais com controle de prioridade de voz (igual ao jogo.js original)
  playOrigSample(key, gain = 1.0, { pos = null, voice = true, force = false, delayMs = 0, rate = 1.0, refDist = 3.5, maxDist = 34 } = {}) {
    this.init();
    if (!this.ctx || !this.unlocked) return;
    const run = () => {
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      if (voice && !force && now < this.monsterVoiceUntil) return;
      const trigger = (buf) => {
        if (!buf || !this.ctx) return;
        if (voice && force && this.monsterVoiceSource) {
          try { this.monsterVoiceSource.stop(); } catch {}
          this.monsterVoiceSource = null;
        }
        const scaledGain = Math.min(1.8, gain * (ORIG_SAMPLE_GAINS[key] ?? 1));
        const src = this.ctx.createBufferSource();
        src.buffer = buf;
        src.playbackRate.value = rate;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(scaledGain, this.ctx.currentTime);
        src.connect(g);
        if (pos) {
          const pan = this.createPanner(pos, refDist, maxDist);
          g.connect(pan);
          pan.connect(this.sfxGain);
        } else {
          g.connect(this.sfxGain);
        }
        if (voice) {
          this.monsterVoiceSource = src;
          this.monsterVoiceUntil = this.ctx.currentTime + buf.duration / Math.max(0.5, rate);
          src.onended = () => {
            if (this.monsterVoiceSource === src) this.monsterVoiceSource = null;
          };
        }
        try { src.start(this.ctx.currentTime); } catch {}
      };
      const cached = this.buffers.get(key);
      if (cached) trigger(cached);
      else this.loadBuffer(key).then((b) => { if (b) trigger(b); });
    };
    if (delayMs > 0) setTimeout(run, delayMs);
    else run();
  }

  monsterNoiseSample(forceFlip = false) {
    const key = this.nextMonsterNoiseIsNew ? 'monster_roar_2' : 'monster_roar_1';
    if (!forceFlip && this.ctx && this.ctx.currentTime < this.monsterVoiceUntil) return key;
    this.nextMonsterNoiseIsNew = !this.nextMonsterNoiseIsNew;
    return key;
  }

  stopAmbience() {
    this.stopOrigMusic();
    for (const item of this.ambientSources) {
      try { item.src?.stop?.(); } catch {}
      try { item.gain?.disconnect?.(); } catch {}
    }
    this.ambientSources = [];
    this.setHum(0.0);
  }

  async startAmbience(stageNum = 0) {
    this.init();
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') {
      try { await this.ctx.resume(); } catch {}
    }
    this.stopAmbience();
    const token = Symbol('amb');
    this._ambienceToken = token;
    this.currentStage = stageNum;

    // 1) Fundo musical & zumbido fluorescente EXATOS da primeira versão
    this.setHum(stageNum === 0 ? 0.01 : (stageNum === 3 || stageNum === 4 ? 0.008 : 0.016));
    this.startOrigMusic();

    // 2) Camada discreta de ambiente espacial por estágio (sem cobrir a música original)
    const bedKey = (stageNum === 3 || stageNum === 4)
      ? 'water_loop'
      : (stageNum === 8 || stageNum === 5)
        ? 'hum_industrial'
        : 'hum_fluorescent';
    const tracks = [
      { key: bedKey, gain: bedKey === 'water_loop' ? 0.16 : 0.08, bus: 'music', fadeIn: 1.0 },
      { key: stageNum >= 5 ? 'drone_creepy_2' : 'drone_creepy', gain: stageNum === 0 ? 0.05 : 0.09, bus: 'music', fadeIn: 1.8 }
    ];

    for (const tr of tracks) {
      const buf = await this.loadBuffer(tr.key);
      if (!buf || this._ambienceToken !== token) continue;
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const g = this.ctx.createGain();
      const now = this.ctx.currentTime;
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(tr.gain, now + tr.fadeIn);
      src.connect(g);
      g.connect(tr.bus === 'music' ? this.musicGain : this.sfxGain);
      try { src.start(now); } catch {}
      this.ambientSources.push({ src, gain: g });
    }
  }

  ensureAmbienceRunning() {
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    if (!this.musicTimer) this.startOrigMusic();
    if (this.ambientSources.length === 0) {
      this.startAmbience(this.currentStage || 0);
    }
  }

  // Microfone real
  async enableMic() {
    this.init();
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Microfone não suportado neste navegador ou sem HTTPS.');
    }
    if (this.micStream) {
      this.micEnabled = true;
      return this.micStream;
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
    });
    this.micStream = stream;
    this.micSource = this.ctx.createMediaStreamSource(stream);
    this.micAnalyser = this.ctx.createAnalyser();
    this.micAnalyser.fftSize = 512;
    this.micAnalyser.smoothingTimeConstant = 0.55;
    this.micData = new Uint8Array(this.micAnalyser.frequencyBinCount);
    this.micSource.connect(this.micAnalyser);
    this.micEnabled = true;
    return stream;
  }

  disableMic() {
    this.micEnabled = false;
    this.micLevel = 0;
    try { this.micSource?.disconnect?.(); } catch {}
    if (this.micStream) {
      this.micStream.getTracks().forEach((t) => t.stop());
      this.micStream = null;
    }
    this.micSource = null;
    this.micAnalyser = null;
    this.micData = null;
  }

  setMicMuted(muted) {
    if (!this.micStream) return;
    this.micStream.getAudioTracks().forEach((t) => { t.enabled = !muted; });
  }

  sampleMicLevel() {
    if (!this.micEnabled || !this.micAnalyser || !this.micData) {
      this.micLevel = 0;
      return 0;
    }
    const track = this.micStream?.getAudioTracks?.()[0];
    if (track && !track.enabled) {
      this.micLevel = 0;
      return 0;
    }
    this.micAnalyser.getByteTimeDomainData(this.micData);
    let sum = 0;
    for (let i = 0; i < this.micData.length; i++) {
      const v = (this.micData[i] - 128) / 128;
      sum += v * v;
    }
    const rms = Math.sqrt(sum / this.micData.length);
    this.micLevel = Math.min(1, rms * 4.5);
    return this.micLevel;
  }

  // Tone/noise helpers fiéis à primeira versão
  tone(freq, dur, gainVal, type = 'sine', endFreq = 0) {
    if (!this.ctx || !this.unlocked) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq > 0) osc.frequency.exponentialRampToValueAtTime(endFreq, now + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gainVal, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + dur + 0.05);
  }

  noiseBurst(dur, freq, gainVal, type = 'lowpass', endFreq = 0) {
    if (!this.ctx || !this.unlocked) return;
    const now = this.ctx.currentTime;
    const len = Math.max(1, Math.ceil(this.ctx.sampleRate * dur));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, now);
    if (endFreq > 0) f.frequency.exponentialRampToValueAtTime(endFreq, now + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gainVal, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(f);
    f.connect(g);
    g.connect(this.sfxGain);
    src.start(now);
  }

  updateAtmosphere(dt, fear, stamina, isSprinting, playerPos, { isHiding = false, enableTensionAudio = true } = {}) {
    if (!this.ctx || !this.unlocked) return;
    this.fearLevel += (fear - this.fearLevel) * Math.min(1, dt * 3.2);
    this.setIntensity(this.fearLevel);
    const hideBoost = (isHiding && enableTensionAudio && this.fearLevel > 0.16) ? Math.min(1, this.fearLevel * 1.35) : 0;
    this.hiddenIntensity += (hideBoost - this.hiddenIntensity) * Math.min(1, dt * 4);

    // Batida cardíaca dinâmica (original + sample real)
    const heartDrive = Math.max(this.fearLevel, this.hiddenIntensity);
    if (heartDrive > 0.16 && enableTensionAudio) {
      const interval = Math.max(0.45, 1.25 - heartDrive * 0.78);
      this.heartbeatTimer += dt;
      if (this.heartbeatTimer >= interval) {
        this.heartbeatTimer = 0;
        this.playHeartbeat(Math.min(1, 0.28 + heartDrive * 0.72));
      }
    }

    if ((this.hiddenIntensity > 0.18 && enableTensionAudio) || isSprinting || stamina < 0.32 || this.fearLevel > 0.55) {
      this.breathTimer += dt;
      const rate = this.hiddenIntensity > 0.4 ? 1.05 : isSprinting ? 1.15 : 1.75;
      if (this.breathTimer >= rate) {
        this.breathTimer = 0;
        const muffled = this.hiddenIntensity > 0.18;
        this.playBreath(muffled ? 0.22 + this.hiddenIntensity * 0.28 : (isSprinting ? 0.24 : 0.16), muffled ? 620 : 0);
      }
    }

    if (this.currentStage === 3 || this.currentStage === 4 || this.currentStage === 6) {
      this.dripTimer -= dt;
      if (this.dripTimer <= 0) {
        this.dripTimer = 3.2 + Math.random() * 4.5;
        const pos = {
          x: (playerPos?.x || 0) + (Math.random() - 0.5) * 18,
          y: 0.6 + Math.random() * 1.8,
          z: (playerPos?.z || 0) + (Math.random() - 0.5) * 18
        };
        this.playBuffer('drips', { gain: 0.22, rate: 0.9 + Math.random() * 0.22, pos, refDist: 2.5, maxDist: 22 });
      }
    }

    if (this.currentStage >= 1) {
      this.distantTimer -= dt;
      if (this.distantTimer <= 0) {
        this.distantTimer = 14 + Math.random() * 20;
        const angle = Math.random() * Math.PI * 2;
        const dist = 12 + Math.random() * 18;
        const pos = {
          x: (playerPos?.x || 0) + Math.cos(angle) * dist,
          y: 1.4,
          z: (playerPos?.z || 0) + Math.sin(angle) * dist
        };
        this.playBuffer(Math.random() < 0.6 ? 'creak_reverb' : 'door_heavy', {
          gain: 0.22,
          rate: 0.8 + Math.random() * 0.3,
          pos,
          refDist: 4,
          maxDist: 36,
          lowpass: 1400
        });
      }
    }
  }

  // Assovio original com offsets e ganhos EXATOS da primeira versão (OO e RO)
  playWhistle(pos = null, variant = null) {
    this.init();
    const idx = variant == null ? this.nextWhistleIdx : ((Math.floor(variant) % 3) + 3) % 3;
    if (variant == null) this.nextWhistleIdx = (idx + 1) % 3;
    const key = WHISTLE_KEYS[idx];
    this.playBuffer(key, {
      gain: 0.9 * (pos ? 0.95 : 0.85) * (WHISTLE_GAINS[idx] ?? 1),
      rate: 1.0,
      pos,
      refDist: 4,
      maxDist: 38,
      offset: WHISTLE_OFFSETS[idx] ?? 0
    });
    return idx;
  }

  playIntroImpact() {
    this.init();
    this.playBuffer('impact_heavy', { gain: 0.52, rate: 0.85 });
    this.tone(880, 0.8, 0.08, 'triangle', 840);
    this.tone(932, 0.8, 0.06, 'triangle', 900);
  }

  playGlitchBurst() {
    this.playBuffer('static_radio', { gain: 0.22, rate: 1.15 });
  }

  playUI(type = 'hover') {
    this.init();
    if (!this.ctx) return;
    if (type === 'click') this.playBuffer('switch_click', { gain: 0.26, rate: 1.15 });
    else if (type === 'confirm') this.tone(660, 0.18, 0.1, 'triangle', 990);
    else if (type === 'error') this.playBuffer('door_lock', { gain: 0.3, rate: 0.85 });
    else if (type === 'beep') this.playBuffer('switch_click', { gain: 0.22, rate: 1.45 });
    else this.playBuffer('switch_click', { gain: 0.09, rate: 1.6 });
  }

  playFootstep(surface = 'carpet', volume = 0.32, crouch = false) {
    if (!this.ctx || !this.unlocked) return;
    const mult = crouch ? 0.38 : 1.0;
    let key;
    let rate = 0.92 + Math.random() * 0.16;
    if (surface === 'water') {
      key = 'water_splash';
      rate = 0.95 + Math.random() * 0.18;
    } else if (surface === 'metal') {
      key = pick(['step_metal_walk_1', 'step_metal_walk_2', 'step_metal_1']);
    } else if (surface === 'concrete') {
      key = pick(['step_concrete_1', 'step_concrete_2', 'step_concrete_3']);
    } else {
      key = volume > 0.34 ? pick(['step_run_1', 'step_run_2']) : pick(['step_carpet_1', 'step_carpet_2', 'step_soft_1', 'step_soft_2']);
    }
    this.playBuffer(key, { gain: Math.min(0.68, volume * mult * 1.15), rate });
  }

  playCreatureStep(pos, heavy = true) {
    if (!this.ctx || !this.unlocked) return;
    const key = heavy ? pick(['step_metal_land', 'step_land', 'impact_heavy']) : pick(['step_concrete_1', 'step_concrete_2']);
    this.playBuffer(key, {
      gain: heavy ? 0.42 : 0.28,
      rate: heavy ? 0.72 + Math.random() * 0.15 : 0.92 + Math.random() * 0.18,
      pos,
      refDist: 3,
      maxDist: 28,
      lowpass: heavy ? 700 : 1200
    });
  }

  // Voz do monstro 100% original do backup (barulho-monstro-kevillyn 1 & 2, mastigando, sangue, comendo, engasgo)
  playCreatureVocal(pos, type = 'stalker') {
    if (!this.ctx || !this.unlocked) return;
    if (type === 'chase') {
      this.playOrigSample(this.monsterNoiseSample(true), 1.0, { pos, force: true });
    } else if (type === 'whisper') {
      this.playOrigSample(this.monsterNoiseSample(false), 0.36, { pos });
    } else if (type === 'eat') {
      this.playOrigSample('monster_chew', 0.95, { pos, voice: false });
      this.playOrigSample('monster_blood', 0.85, { pos, voice: false, delayMs: 420 });
      this.playOrigSample('monster_eat', 0.8, { pos, voice: false, delayMs: 700 });
    } else {
      this.playOrigSample(this.monsterNoiseSample(false), 0.72, { pos });
    }
  }

  // Batimento cardíaco original da v1 (58Hz -> 38Hz + 52Hz -> 36Hz) reforçado com sample
  playHeartbeat(intensity = 0.5) {
    const t = Math.max(0, Math.min(1, intensity));
    this.tone(58, 0.15, 0.16 + 0.34 * t, 'sine', 38);
    this.noiseBurst(0.07, 240, 0.05 + 0.09 * t);
    setTimeout(() => {
      this.tone(52, 0.13, 0.12 + 0.26 * t, 'sine', 36);
      this.noiseBurst(0.06, 210, 0.04 + 0.07 * t);
    }, 165 - t * 45);
  }

  playBreath(volume = 0.22, lowpass = 0) {
    const key = this.playerGender === 'female' ? 'breath_female' : 'breath_male';
    this.playBuffer(key, { gain: Math.min(0.65, volume), rate: 0.94 + Math.random() * 0.14, lowpass });
  }

  playWaterDrip(pos) {
    this.playBuffer('drips', { gain: 0.22, rate: 0.95 + Math.random() * 0.2, pos, refDist: 2, maxDist: 22 });
  }

  playDistantKnock(pos) {
    this.playBuffer('impact_heavy', { gain: 0.25, rate: 0.7 + Math.random() * 0.2, pos, refDist: 4, maxDist: 34, lowpass: 800 });
  }

  playDoorCreak(locked = false) {
    if (locked) {
      this.noiseBurst(0.08, 2400, 0.16, 'highpass');
      setTimeout(() => this.tone(220, 0.18, 0.16, 'square', 140), 90);
      this.playBuffer('door_lock', { gain: 0.38, rate: 0.95 });
    } else {
      this.tone(180, 0.7, 0.12, 'square', 90);
      this.playBuffer(pick(['door_open', 'door_heavy']), { gain: 0.44, rate: 0.92 + Math.random() * 0.12 });
    }
  }

  playDoorClose() {
    this.playBuffer('door_close', { gain: 0.4, rate: 0.95 });
  }

  playPickup() {
    this.tone(660, 0.18, 0.11);
    setTimeout(() => this.tone(990, 0.25, 0.11), 90);
    this.playBuffer('pickup_item', { gain: 0.4, rate: 1.0 + Math.random() * 0.08 });
  }

  playFlashlightClick(on = true) {
    this.playBuffer('switch_click', { gain: 0.36, rate: on ? 1.15 : 0.85 });
  }

  playFlashBurst() {
    this.playBuffer('impact_heavy', { gain: 0.52, rate: 1.45 });
    this.playBuffer('static_radio', { gain: 0.28, rate: 1.3 });
  }

  // Sequência EXATA attackGrab() da primeira versão:
  // Rugido alternado (prioridade absoluta) -> +120ms Grito original (Millon/Kevillyn) -> +650ms mastigando -> +950ms sangue
  playAttackGrab(gender = this.playerGender) {
    const isFemale = gender === 'female';
    this.playOrigSample(this.monsterNoiseSample(true), 1.0, { force: true });
    this.playOrigSample(isFemale ? 'scream_female' : 'scream_male', 1.0, { voice: false, delayMs: 120 });
    this.playOrigSample('monster_chew', 1.0, { voice: false, delayMs: 650 });
    this.playOrigSample('monster_blood', 0.95, { voice: false, delayMs: 950 });
  }

  // Sequência EXATA swallow() da primeira versão
  playSwallow() {
    this.playOrigSample('monster_chew', 0.95, { voice: false });
    this.playOrigSample('monster_blood', 0.9, { voice: false, delayMs: 420 });
    this.playOrigSample('monster_eat', 0.8, { voice: false, delayMs: 700 });
    this.playOrigSample('monster_choke', 0.5, { voice: false, delayMs: 950 });
  }

  playJumpscare() {
    this.playAttackGrab(this.playerGender);
    this.playBuffer('impact_heavy', { gain: 0.55, rate: 0.9 });
  }

  playVictory() {
    [392, 523, 659, 784].forEach((freq, idx) => setTimeout(() => this.tone(freq, 0.55, 0.14, 'triangle'), idx * 140));
  }

  playAlarm() {
    this.playBuffer('door_heavy', { gain: 0.55, rate: 0.9 });
    this.playBuffer('static_radio', { gain: 0.22, rate: 0.85 });
  }
}
