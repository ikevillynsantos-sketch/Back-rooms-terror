import * as THREE from 'three';
import { RoomEnvironment } from './RoomEnvironment.js';
import { GLTFLoader } from './GLTFLoader.js';
import {
  DEFAULT_AVATAR, AVATAR_OPTIONS, ACHIEVEMENTS, SURVIVAL_TIPS, detectDeviceLanguage, t
} from './config.js';
import { storage } from './storage.js';
import { HorrorAudio } from './audio.js';
import { TextureFactory } from './textures.js';
import { PostFX } from './postfx.js';
import { HumanAvatar, preloadAvatarModel } from './avatar.js';
import { HorrorEntity, preloadEntityModel } from './entities.js';
import { buildLevel, buildLobbyLevel, updateLobbyPadVisual, STAGE_INFO } from './levels.js';
import { createIntroLogoScene } from './logo3d.js';
import { MultiplayerClient, getRenderWebSocketUrl, getVerifiedSameOriginWebSocketUrl } from './multiplayer.js';
import { STORY_PROLOGUE, PROLOGUE_CAPTIONS, PROLOGUE_STREET_CAPTIONS, CHAPTER_CARDS, STORY_EPILOGUE, getPartnerReaction } from './story.js';
import { submitSharedScore, refreshLeaderboard, getSavedPlayerName, savePlayerName } from './leaderboard.js';

const $ = (id) => document.getElementById(id);
const PROLOGUE_SEEN_KEY = 'backrooms_prologue_seen_v5';

const UI_SVGS = {
  check: '<svg class="ui-svg ui-svg-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 5 5L20 7"/></svg>',
  circle: '<svg class="ui-svg ui-svg-sm" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/></svg>',
  key: '<svg class="ui-svg" viewBox="0 0 24 24" aria-hidden="true"><circle cx="7.5" cy="15.5" r="4.5"/><path d="m10.8 12.2 9.2-9.2M17 6l3 3M14 9l2 2"/></svg>',
  code: '<svg class="ui-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h16M4 15h16M10 3 8 21M16 3l-2 18"/></svg>',
  doc: '<svg class="ui-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6M8 13h8M8 17h6"/></svg>',
  flashlight: '<svg class="ui-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6c0 2-2 2-2 4v10a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2V10c0-2-2-2-2-4V2h12Z"/><path d="M6 6h12M12 12v1"/></svg>',
  lock: '<svg class="ui-svg ui-svg-sm" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>',
  trophy: '<svg class="ui-svg ui-svg-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9H4a2 2 0 0 1-2-2V5h4M18 9h2a2 2 0 0 0 2-2V5h-4M6 3h12v6a6 6 0 0 1-12 0ZM12 15v4M8 21h8"/></svg>',
  volOn: '<svg class="ui-svg" viewBox="0 0 24 24" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>',
  volOff: '<svg class="ui-svg" viewBox="0 0 24 24" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>'
};

class BackroomsTerrorGame {
  constructor() {
    this.canvas = $('game-canvas');
    this.settings = storage.getSettings();
    this.platform = this.detectPlatform();
    this.applyPlatformClass();
    this.dynamicScale = this.isMobileViewport() ? 0.82 : 1;
    this.frameTimeAvgMs = 0;
    this.frameTimeSamples = 0;
    this.lastFrameTimestamp = 0;
    this.lastDynamicCheck = 0;
    this.lastDynamicChange = 0;
    this.slowFrameDuration = 0;
    this.fastFrameDuration = 0;
    this.avatarCfg = { ...storage.getAvatar() };
    this.audio = new HorrorAudio();
    this.audio.setVolumes({
      master: this.settings.masterVolume,
      sfx: this.settings.sfxVolume,
      music: this.settings.musicVolume
    });

    this.mp = new MultiplayerClient();
    this.mpQueryServerUrl = (new URLSearchParams(location.search).get('server') || '').trim();
    this.mpAutoServerUrl = getRenderWebSocketUrl(location);
    this.mpInitialServerUrl = this.mpQueryServerUrl || (this.settings.mpServerUrl || '').trim() || this.mpAutoServerUrl;
    this.mp.setServerUrl(this.mpInitialServerUrl);

    this.mode = 'loading'; // loading | intro | menu | customizer | play | paused | exit
    this.clock = new THREE.Clock();
    this.elapsed = 0;

    // Player runtime state
    this.player = {
      pos: new THREE.Vector3(6, 0, 6),
      velY: 0,
      yaw: 0,
      pitch: 0,
      onGround: true,
      crouch: false,
      sprinting: false,
      eyeHeight: 1.65,
      hp: 100,
      stamina: 100,
      sanity: 100,
      battery: 100,
      lives: 5,
      maxLives: 5,
      flashlightOn: true,
      burstCooldown: 0,
      damageTaken: 0,
      stepTimer: 0,
      headBob: 0,
      scareTimer: 0,
      inventory: []
    };

    // Audio / Stealth / Story runtime state
    this.micActive = false;
    this.pttHeld = false;
    this.whistleCooldown = 0;
    this.isHidingLow = false;
    this.hideTension = 0;
    this.prologueIdx = 0;
    this.prologueDoneCb = null;
    this.epilogueIdx = 0;
    this.pendingChapterCb = null;
    this.activeInvTab = 'items';
    this.lastMicNoiseSent = 0;
    this.micNoiseAlertCd = 0;

    this.keys = new Set();
    this.touchMove = { x: 0, y: 0 };
    this.touchSprint = false;
    this.touchCrouch = false;
    this.pointerLocked = false;
    this.draggingLook = false;
    this.lastPointer = { x: 0, y: 0 };

    // Studio customizer orbit
    this.custDrag = false;
    this.custPointers = new Map();
    this.custPinchDist = 0;
    this.custYaw = 0.25;
    this.custPitch = 0.12;
    this.custDist = 3.2;
    this.custTab = 'body';
    this.joyTouchId = null;
    this.lookTouchId = null;
    this.fpFlashlight = null;
    this.fpFlashLensMat = null;
    this.fpFlashBeamMat = null;
    this.prologueMuted = false;
    this.prologueScene = null;
    this.prologueCamera = null;
    this.prologueTime = 0;
    this.prologueDuration = 17.25;
    this.prologueReady = false;
    this.prologueBuilding = false;
    this.prologuePart = 2;
    this.streetPrologueScene = null;
    this.streetPrologueCamera = null;
    this.streetPrologueBuilding = false;
    this.streetPrologueDuration = 25.1;
    this.prologueAudioNodes = [];
    this.prologueVoiceNode = null;
    this.prologueLastVoiceKey = '';
    this.prologueVoiceSeq = 0;
    this.prologueDoorClosed = false;
    this.prologueFlickerClick = false;
    this.prologueRoarPlayed = false;
    this.prologueStaticPlayed = false;
    this.prologueStepTimer = 0;
    this.prologueFear = 0.14;
    this.prologueDamageFlash = 0;
    this.prologueSeq = 0;
    this._returnToPause = false;
    this.grabEat = null;
    this.lifeLostBannerTimer = 0;
    this.outOfLivesTimer = 0;
    this.attackPulse = 0;
    this.orbit360 = false;
    this.orbitYaw = 0;
    this.orbitPitch = 0.14;
    this.orbitDrag = false;

    // Gameplay world references
    this.level = null;
    this.entities = [];
    this.remoteAvatars = new Map();
    this.playerAvatar = null;
    this.flashlight = null;
    this.flashlightTarget = null;
    this.activeTarget = null;
    this.activeKeypadDoor = null;
    this.keypadEntry = '';
    this.stageTime = 0;
    this.fearLevel = 0;
    this.damageFlash = 0;
    this.inMultiplayer = false;
    this.inLobby = false;
    this.lobbyPadOccupiedId = null;
    this.currentPadId = null;
    this.padSuppressUntil = 0;
    this.padIsHost = false;
    this.padSelectedMode = null;
    this.pendingLobbyJoin = false;
    this.subtitleTimer = 0;

    this.initRenderer();
    this.initScenes();
    this.bindUI();
    this.bindInputs();
    this.bindMultiplayer();
    this.applySettingsToDOM();
    this.applyLanguage();

    // Auto-detect invite link (?room=CODE)
    const params = new URLSearchParams(location.search);
    if (params.get('room')) {
      $('mp-join-code').value = params.get('room').toUpperCase();
    }
    this.detectSameOriginMultiplayerServer();

    this.rafId = requestAnimationFrame(() => this.loop());
    this.startBootLoading();
  }

  initRenderer() {
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: this.settings.quality !== 'low',
      powerPreference: 'high-performance'
    });
    this.renderer.shadowMap.enabled = this.settings.quality === 'high' || this.settings.quality === 'ultra';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = Number(this.settings.toneMappingExposure) || 1.08;
    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.envMap = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      pmrem.dispose();
    } catch {
      this.envMap = null;
    }
    this.resize();

    this.tx = new TextureFactory(this.renderer);
    this.introSceneObj = createIntroLogoScene(this.tx);
    this.postfx = new PostFX(this.renderer, this.introSceneObj.scene, this.introSceneObj.camera, window.innerWidth, window.innerHeight);
    this.postfx.setQuality(this.settings.quality);
    this.applyVisualOptions();

    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    const scale = Number(this.settings.resolutionScale) || 1.0;
    const qualityMax = { low: 1, medium: 1.25, high: 1.5, ultra: 2 }[this.settings.quality] || 1.5;
    const maxDpr = Math.max(0.5, Math.min(2, (window.devicePixelRatio || 1) * scale, qualityMax));
    const dynamicMode = this.settings.dynamicResolution || 'off';
    const dynamicFactor = dynamicMode === 'off' ? 1 : Math.max(0.55, Math.min(1, this.dynamicScale));
    const dpr = Math.max(0.5, maxDpr * dynamicFactor);
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    if (this.introSceneObj) {
      this.introSceneObj.camera.aspect = w / h;
      this.introSceneObj.camera.updateProjectionMatrix();
    }
    if (this.menuCamera) {
      this.menuCamera.aspect = w / h;
      this.menuCamera.updateProjectionMatrix();
    }
    if (this.custCamera) {
      this.custCamera.aspect = w / h;
      this.custCamera.updateProjectionMatrix();
    }
    if (this.gameCamera) {
      this.gameCamera.aspect = w / h;
      this.gameCamera.updateProjectionMatrix();
    }
    if (this.prologueCamera) {
      this.prologueCamera.aspect = w / h;
      this.prologueCamera.updateProjectionMatrix();
    }
    if (this.postfx) this.postfx.resize(w, h);
  }

  isMobileViewport() {
    return this.platform?.isMobile || (navigator.maxTouchPoints || 0) > 0 || window.innerWidth <= 820;
  }

  detectPlatform() {
    const ua = navigator.userAgent || '';
    const standalone = (window.matchMedia && (
      window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: fullscreen)').matches
    )) || Boolean(window.navigator.standalone);
    const hasNativeBridge = Boolean(window.Capacitor?.isNativePlatform?.() || window.Cordova || window.AndroidBridge || window.webkit?.messageHandlers);
    const isAndroidWV = /; wv\)|Version\/[\d.]+.*Chrome\//.test(ua) && /Android/i.test(ua);
    const isApp = Boolean(standalone || hasNativeBridge || isAndroidWV);
    const coarse = Boolean(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    const uaMobile = /Android|iPhone|iPad|iPod|Mobile|BlackBerry|IEMobile|Opera Mini/i.test(ua);
    const isMobileBrowser = !isApp && Boolean(coarse || uaMobile || (navigator.maxTouchPoints || 0) > 1 || window.innerWidth <= 820);
    const kind = isApp ? 'app' : isMobileBrowser ? 'mobile' : 'desktop';
    return { kind, isApp, isMobile: isApp || isMobileBrowser, isDesktop: !isApp && !isMobileBrowser };
  }

  applyPlatformClass() {
    document.body.classList.remove('platform-desktop', 'platform-mobile', 'platform-app');
    document.body.classList.add(`platform-${this.platform.kind}`);
    const badge = $('platform-badge');
    if (badge) {
      const lang = this.settings.language || detectDeviceLanguage();
      const key = this.platform.isApp ? 'platformApp' : this.platform.isMobile ? 'platformMobile' : 'platformDesktop';
      badge.textContent = t(lang, key);
    }
  }

  applyVisualOptions() {
    this.postfx.setVisualOptions({
      sharpen: this.settings.sharpen,
      bloom: this.settings.bloom,
      contrast: this.settings.visualContrast,
      grain: this.settings.grain,
      vignette: this.settings.vignette
    });
  }

  updateDynamicResolution(frameMs, timestamp) {
    const mode = this.settings.dynamicResolution || 'off';
    if (mode === 'off' || !Number.isFinite(frameMs) || frameMs <= 0 || frameMs > 250 ||
        !['play', 'menu', 'customizer'].includes(this.mode)) {
      if (frameMs > 250 || mode === 'off') {
        this.slowFrameDuration = 0;
        this.fastFrameDuration = 0;
      }
      return;
    }

    this.frameTimeSamples++;
    this.frameTimeAvgMs = this.frameTimeSamples === 1
      ? frameMs
      : this.frameTimeAvgMs + (frameMs - this.frameTimeAvgMs) * 0.08;
    if (!this.lastDynamicCheck) this.lastDynamicCheck = timestamp;
    if (timestamp - this.lastDynamicCheck < 700) return;

    const targetFps = mode === '30' ? 30 : mode === '60' ? 60 : (this.isMobileViewport() ? 30 : 60);
    const targetMs = 1000 / targetFps;
    const interval = Math.min(1.5, (timestamp - this.lastDynamicCheck) / 1000);
    this.lastDynamicCheck = timestamp;
    if (this.frameTimeAvgMs > targetMs * 1.08) {
      this.slowFrameDuration += interval;
      this.fastFrameDuration = 0;
    } else if (this.frameTimeAvgMs < targetMs * 0.78) {
      this.fastFrameDuration += interval;
      this.slowFrameDuration = 0;
    } else {
      this.slowFrameDuration = 0;
      this.fastFrameDuration = 0;
    }

    if (timestamp - this.lastDynamicChange < 1300) return;
    let nextScale = this.dynamicScale;
    if (this.slowFrameDuration >= 1.4) {
      nextScale = Math.max(0.55, this.dynamicScale - 0.05);
    } else if (this.fastFrameDuration >= 2.8) {
      nextScale = Math.min(1, this.dynamicScale + 0.05);
    }
    if (Math.abs(nextScale - this.dynamicScale) >= 0.049) {
      this.dynamicScale = nextScale;
      this.lastDynamicChange = timestamp;
      this.slowFrameDuration = 0;
      this.fastFrameDuration = 0;
      this.resize();
    }
  }

  initScenes() {
    // ----- MAIN MENU 3D SCENE (Live atmospheric Backrooms corridor with Entidade 001 silhouette!) -----
    this.menuScene = new THREE.Scene();
    this.menuScene.background = new THREE.Color('#1d190c');
    this.menuScene.fog = new THREE.FogExp2('#1d190c', 0.068);
    this.menuCamera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.1, 60);

    const wallMat = this.tx.getYellowWallpaper();
    const floorMat = this.tx.getDampCarpet();
    const ceilMat = this.tx.getDropCeiling();
    floorMat.map.repeat.set(4, 14);
    ceilMat.map.repeat.set(4, 14);

    const floor = new THREE.Mesh(new THREE.PlaneGeometry(12, 42), floorMat);
    floor.rotation.x = -Math.PI * 0.5;
    floor.position.set(0, 0, -14);
    this.menuScene.add(floor);

    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(12, 42), ceilMat);
    ceil.rotation.x = Math.PI * 0.5;
    ceil.position.set(0, 3.4, -14);
    this.menuScene.add(ceil);

    for (const sx of [-3.4, 3.4]) {
      const w = new THREE.Mesh(new THREE.BoxGeometry(0.4, 3.4, 42), wallMat);
      w.position.set(sx, 1.7, -14);
      this.menuScene.add(w);
    }
    // Cross pillars creating classic depth
    for (const pz of [-6, -16, -26]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.4, 3.4, 1.4), wallMat);
      pillar.position.set(pz === -16 ? 1.8 : -1.8, 1.7, pz);
      this.menuScene.add(pillar);
    }
    const endWall = new THREE.Mesh(new THREE.BoxGeometry(12, 3.4, 0.5), wallMat);
    endWall.position.set(0, 1.7, -34);
    this.menuScene.add(endWall);

    this.menuScene.add(new THREE.HemisphereLight('#b59f58', '#1f1b0d', 0.42));
    this.menuLights = [];
    for (const lz of [-2, -10, -18, -26]) {
      const bulb = new THREE.Mesh(
        new THREE.BoxGeometry(1.6, 0.08, 0.48),
        new THREE.MeshBasicMaterial({ color: '#fff2b8' })
      );
      bulb.position.set(0, 3.36, lz);
      this.menuScene.add(bulb);
      const pt = new THREE.PointLight('#ffe9a6', 9, 15, 1.6);
      pt.position.set(0, 2.8, lz);
      this.menuScene.add(pt);
      this.menuLights.push({ pt, bulb, phase: lz * 1.7 });
    }

    // Distant menacing silhouette of Entidade 001 watching down the hall
    this.menuEntity = new HorrorEntity('001', { x: 0.25, z: -21 });
    this.menuScene.add(this.menuEntity.root);

    // Floating dust
    const dGeo = new THREE.BufferGeometry();
    const dPos = new Float32Array(180 * 3);
    for (let i = 0; i < 180; i++) {
      dPos[i * 3] = (Math.random() - 0.5) * 6;
      dPos[i * 3 + 1] = 0.2 + Math.random() * 3.0;
      dPos[i * 3 + 2] = 2 - Math.random() * 28;
    }
    dGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
    this.menuDust = new THREE.Points(dGeo, new THREE.PointsMaterial({
      size: 0.085, map: this.tx.getParticleTexture(), color: '#fef08a', transparent: true, opacity: 0.48, depthWrite: false, blending: THREE.AdditiveBlending
    }));
    this.menuScene.add(this.menuDust);

    // ----- AVATAR CUSTOMIZER 3D STUDIO -----
    this.custScene = new THREE.Scene();
    this.custScene.background = new THREE.Color('#0c0708');
    this.custScene.fog = new THREE.FogExp2('#0c0708', 0.08);
    this.custCamera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 30);

    const studioFloor = new THREE.Mesh(
      new THREE.CylinderGeometry(2.4, 2.7, 0.14, 36),
      new THREE.MeshStandardMaterial({ color: '#1b1415', roughness: 0.42, metalness: 0.55 })
    );
    studioFloor.position.y = -0.07;
    studioFloor.receiveShadow = true;
    this.custScene.add(studioFloor);

    const ringGlow = new THREE.Mesh(
      new THREE.TorusGeometry(1.35, 0.025, 10, 48),
      new THREE.MeshBasicMaterial({ color: '#b91c1c' })
    );
    ringGlow.rotation.x = Math.PI * 0.5;
    ringGlow.position.y = 0.01;
    this.custScene.add(ringGlow);

    this.custScene.add(new THREE.HemisphereLight('#f5e8e8', '#1f1012', 0.85));
    const keyL = new THREE.DirectionalLight('#fff2e0', 1.85);
    keyL.position.set(2.5, 4, 3);
    keyL.castShadow = true;
    this.custScene.add(keyL);
    const rimL = new THREE.DirectionalLight('#ef4444', 1.15);
    rimL.position.set(-2.5, 2.2, -2.5);
    this.custScene.add(rimL);

    this.custAvatar = new HumanAvatar(this.avatarCfg, this.tx.getFabricBump(), this.tx);
    this.custScene.add(this.custAvatar.root);

    // ----- GAMEPLAY CAMERA -----
    this.gameCamera = new THREE.PerspectiveCamera(this.settings.fov || 74, window.innerWidth / window.innerHeight, 0.08, 70);
    this.buildFirstPersonFlashlight();
  }

  buildFirstPersonFlashlight() {
    const g = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({ color: '#1b1f26', roughness: 0.36, metalness: 0.78 });
    const gripMat = new THREE.MeshStandardMaterial({ color: '#101215', roughness: 0.85, metalness: 0.15 });
    const ringMat = new THREE.MeshStandardMaterial({ color: '#b89445', roughness: 0.3, metalness: 0.85 });
    this.fpFlashLensMat = new THREE.MeshStandardMaterial({
      color: '#fff9e6', emissive: '#fde68a', emissiveIntensity: 3.2, roughness: 0.1, metalness: 0.1
    });

    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.023, 0.22, 16), bodyMat);
    body.rotation.x = Math.PI * 0.5;
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.0285, 0.0275, 0.095, 16), gripMat);
    grip.rotation.x = Math.PI * 0.5;
    grip.position.z = 0.03;
    const head = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.028, 0.075, 18), bodyMat);
    head.rotation.x = -Math.PI * 0.5;
    head.position.z = -0.13;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.043, 0.0045, 8, 22), ringMat);
    ring.position.z = -0.166;
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.039, 18), this.fpFlashLensMat);
    lens.position.z = -0.167;
    lens.rotation.y = Math.PI;
    const powerBtn = new THREE.Mesh(
      new THREE.BoxGeometry(0.012, 0.009, 0.02),
      new THREE.MeshStandardMaterial({ color: '#ef4444', emissive: '#991b1b', emissiveIntensity: 0.8, roughness: 0.4 })
    );
    powerBtn.position.set(0, 0.029, -0.04);

    this.fpFlashBeamMat = new THREE.MeshBasicMaterial({
      color: '#fff2cc', transparent: true, opacity: 0.0,
      depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide
    });
    const beam = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.95, 18, 1, true), this.fpFlashBeamMat);
    beam.rotation.x = Math.PI * 0.5;
    beam.position.z = -0.62;
    beam.visible = false;

    const localFill = new THREE.PointLight('#ffdca8', 0.22, 0.75, 2);
    localFill.position.set(-0.06, 0.1, 0.08);

    g.add(body, grip, head, ring, lens, powerBtn, beam, localFill);
    g.position.set(0.27, -0.21, -0.44);
    g.rotation.set(0.03, 0.04, 0);
    g.visible = false;
    this.fpFlashlight = g;
    this.gameCamera.add(g);
  }

  // ---------- SCREEN FLOW ----------
  showScreen(id) {
    document.querySelectorAll('.screen').forEach(el => el.classList.remove('active'));
    const target = $(id);
    if (target) target.classList.add('active');
  }

  openModal(id) {
    $(id)?.classList.add('open');
    this.audio.playUI('click');
  }

  closeModal(id) {
    $(id)?.classList.remove('open');
    if (id === 'modal-settings' && this._returnToPause) {
      this._returnToPause = false;
      if (this.mode === 'paused') $('modal-pause')?.classList.add('open');
    }
  }

  closeAllModals() {
    document.querySelectorAll('.modal').forEach(m => m.classList.remove('open'));
  }

  clearLoadingTimers() {
    if (this._loadingTimers) {
      for (const id of this._loadingTimers) clearTimeout(id);
    }
    this._loadingTimers = [];
  }

  getLoadingCopy() {
    const lang = (this.settings.language || detectDeviceLanguage() || 'pt-BR').toLowerCase();
    if (lang.startsWith('en')) {
      return {
        tipPrefix: 'TIP',
        bootSteps: [
          [16, 'LOADING 3D TEXTURES...'],
          [42, 'LOADING MODELS...'],
          [70, 'PREPARING ORIGINAL AUDIO...'],
          [92, 'TUNING SECTOR ZERO...'],
          [100, 'READY.']
        ],
        menuSteps: [
          [18, 'PREPARING HALLWAYS...'],
          [42, 'TURNING ON LIGHTS...'],
          [68, 'TUNING RADIO...'],
          [88, 'LISTENING FOR STEPS...'],
          [100, 'ENTERING THE BACKROOMS...']
        ]
      };
    }
    if (lang.startsWith('es')) {
      return {
        tipPrefix: 'CONSEJO',
        bootSteps: [
          [16, 'CARGANDO TEXTURAS 3D...'],
          [42, 'CARGANDO MODELOS...'],
          [70, 'PREPARANDO AUDIO ORIGINAL...'],
          [92, 'SINTONIZANDO SECTOR CERO...'],
          [100, 'LISTO.']
        ],
        menuSteps: [
          [18, 'PREPARANDO PASILLOS...'],
          [42, 'ENCENDIENDO LUCES...'],
          [68, 'SINTONIZANDO RADIO...'],
          [88, 'ESCUCHANDO PASOS...'],
          [100, 'ENTRANDO A LOS BACKROOMS...']
        ]
      };
    }
    return {
      tipPrefix: 'DICA',
      bootSteps: [
        [16, 'CARREGANDO TEXTURAS 3D...'],
        [42, 'CARREGANDO MODELOS...'],
        [70, 'PREPARANDO ÁUDIO ORIGINAL...'],
        [92, 'SINTONIZANDO O SETOR ZERO...'],
        [100, 'PRONTO.']
      ],
      menuSteps: [
        [18, 'PREPARANDO OS CORREDORES...'],
        [42, 'ACENDENDO AS LÂMPADAS...'],
        [68, 'SINTONIZANDO O RÁDIO...'],
        [88, 'OUVINDO PASSOS AO LONGE...'],
        [100, 'ENTRANDO NOS BACKROOMS...']
      ]
    };
  }

  startBootLoading() {
    this.clearLoadingTimers();
    this.mode = 'loading';
    this.showScreen('screen-loading');
    const copy = this.getLoadingCopy();
    const tip = SURVIVAL_TIPS[Math.floor(Math.random() * SURVIVAL_TIPS.length)];
    $('loading-tip').textContent = `${copy.tipPrefix}: ${tip}`;
    $('loading-bar-fill').style.width = '10%';
    $('loading-label').textContent = copy.bootSteps[0][1];

    // Pré-aquece os 11 MP3s originais e os GLBs dos personagens no cache HTTP do navegador
    const warmUrls = [
      './personagem-masculino.glb',
      './personagem-feminina.glb',
      './monster_roar_1.mp3',
      './monster_roar_2.mp3',
      './scream_male.mp3',
      './scream_female.mp3',
      './monster_eat.mp3',
      './monster_chew.mp3',
      './monster_choke.mp3',
      './monster_blood.mp3',
      './whistle_1.mp3',
      './whistle_2.mp3',
      './whistle_3.mp3'
    ];
    let done = 0;
    const total = warmUrls.length;
    const updateRealProgress = (pctFloor, lbl) => {
      if (this.mode !== 'loading') return;
      const realPct = Math.round((done / total) * 100);
      const shown = Math.max(pctFloor, Math.min(100, realPct));
      $('loading-bar-fill').style.width = `${shown}%`;
      if (lbl) $('loading-label').textContent = lbl;
    };
    Promise.allSettled(warmUrls.map((u) => fetch(u, { cache: 'force-cache' }).then(() => { done++; }).catch(() => { done++; }))).then(() => {
      done = total;
    });

    let idx = 0;
    const tick = () => {
      if (this.mode !== 'loading') return;
      if (idx >= copy.bootSteps.length) {
        this.enterIntro();
        return;
      }
      const [pct, lbl] = copy.bootSteps[idx++];
      updateRealProgress(pct, lbl);
      this._loadingTimers.push(setTimeout(tick, idx === copy.bootSteps.length ? 260 : 320));
    };
    this._loadingTimers.push(setTimeout(tick, 220));
  }

  enterIntro() {
    this.clearLoadingTimers();
    this.mode = 'intro';
    this.showScreen('screen-intro');
    if (this.introSceneObj) {
      this.postfx.setSceneCamera(this.introSceneObj.scene, this.introSceneObj.camera);
    }
    this.postfx.setStageMood(0);
  }

  startLoadingToMenu() {
    this.clearLoadingTimers();
    this.audio.init();
    this.audio.playIntroImpact();
    this.postfx.triggerGlitch(0.95);
    this.mode = 'loading';
    this.showScreen('screen-loading');

    const copy = this.getLoadingCopy();
    const tip = SURVIVAL_TIPS[Math.floor(Math.random() * SURVIVAL_TIPS.length)];
    $('loading-tip').textContent = `${copy.tipPrefix}: ${tip}`;
    const steps = copy.menuSteps;
    let idx = 0;
    const tick = () => {
      if (this.mode !== 'loading') return;
      if (idx >= steps.length) {
        this.enterMenu();
        return;
      }
      const [pct, lbl] = steps[idx++];
      $('loading-bar-fill').style.width = `${pct}%`;
      $('loading-label').textContent = lbl;
      this._loadingTimers.push(setTimeout(tick, 320));
    };
    this._loadingTimers.push(setTimeout(tick, 220));
  }

  enterMenu() {
    this.clearLoadingTimers();
    if (this.inLobby) {
      this.mp.leaveLobby();
      this.inLobby = false;
      this.lobbyPadOccupiedId = null;
      this.currentPadId = null;
      if (this.level?.dispose) this.level.dispose();
      this.remoteAvatars.forEach(a => a.dispose());
      this.remoteAvatars.clear();
      this.level = null;
    }
    this.mode = 'menu';
    this.closeAllModals();
    this.showScreen('screen-menu');
    $('hud').classList.add('hidden');
    $('touch-controls').classList.add('hidden');
    const atkEl = $('attack-pulse-fx');
    if (atkEl) { atkEl.style.opacity = '0'; atkEl.style.transform = 'scale(1)'; }
    this.attackPulse = 0;
    this.orbit360 = false;
    this.orbitYaw = 0;
    this.orbitPitch = 0.14;
    this.orbitDrag = false;
    $('btn-hud-orbit')?.classList.remove('orbit-on');
    if (document.pointerLockElement) document.exitPointerLock?.();
    this.postfx.setSceneCamera(this.menuScene, this.menuCamera);
    this.postfx.setStageMood(0);
    this.postfx.triggerGlitch(0.45);
    this.audio.startAmbience(0);
    this.updateMenuSummary();
    this.inMultiplayer = false;
  }

  enterLobby(payload = null) {
    this.audio.init();
    this.closeAllModals();
    this.showScreen('');
    $('hud').classList.remove('hidden');
    this.inMultiplayer = false;
    this.inLobby = true;
    this.mode = 'play';
    this.lobbyPadOccupiedId = null;
    this.currentPadId = null;
    this.padIsHost = false;
    this.padSelectedMode = null;
    this.padSuppressUntil = performance.now() + 900;

    this.entities.forEach(e => e.dispose());
    this.entities = [];
    this.remoteAvatars.forEach(a => a.dispose());
    this.remoteAvatars.clear();
    if (this.playerAvatar) {
      this.playerAvatar.dispose();
      this.playerAvatar = null;
    }
    if (this.level?.dispose) this.level.dispose();

    const serverPads = payload?.pads || this.mp.lobbyPads;
    this.level = buildLobbyLevel(this.tx, serverPads.length ? serverPads : null);
    if (this.envMap && this.level.scene) this.level.scene.environment = this.envMap;
    if (this.audio.ctx) this.mp.setAudioContext(this.audio.ctx);
    this.syncLobbyPadVisuals(serverPads);
    this.stageTime = 0;
    this.fearLevel = 0;
    this.damageFlash = 0;

    const sp = payload?.spawn || this.level.spawn;
    this.player.pos.set(sp.x, 0, sp.z);
    this.player.velY = 0;
    this.player.yaw = 0; // face north toward the 4 glowing pads & sign
    this.player.pitch = 0;
    this.player.crouch = false;
    this.player.hp = 100;
    this.player.stamina = 100;
    this.player.sanity = 100;
    this.player.battery = 100;
    this.player.flashlightOn = true;
    this.player.damageTaken = 0;
    this.player.inventory = [
      { id: 'flashlight', kind: 'tool', name: 'Lanterna Tática', desc: 'Use [F] para ligar/desligar.' }
    ];

    this.playerAvatar = new HumanAvatar(storage.getAvatar(), this.tx.getFabricBump(), this.tx);
    this.playerAvatar.root.visible = this.settings.cameraMode === 'third';
    this.level.scene.add(this.playerAvatar.root);

    this.flashlight = new THREE.SpotLight('#fff5d6', 18, 22, Math.PI * 0.28, 0.65, 1.35);
    this.flashlight.castShadow = false;
    this.flashlightTarget = new THREE.Object3D();
    this.level.scene.add(this.flashlight);
    this.level.scene.add(this.flashlightTarget);
    this.flashlight.target = this.flashlightTarget;

    for (const [pid, rp] of this.mp.lobbyPlayers.entries()) {
      if (pid === this.mp.playerId) continue;
      this.ensureRemoteAvatar(pid, rp);
    }

    this.postfx.setSceneCamera(this.level.scene, this.gameCamera);
    this.postfx.setStageMood(1);
    this.level.scene.add(this.gameCamera);
    this.audio.startAmbience(0);
    this.audio.ensureAmbienceRunning();
    this.syncFlashlightUI();
    $('hud-stage-title').textContent = 'LOBBY COOPERATIVO';
    const objWrap = $('hud-objectives');
    objWrap.replaceChildren();
    const o = document.createElement('div');
    o.className = 'hud-obj';
    o.textContent = 'Caminhe até um quadradinho luminoso para criar (Solo/Multiplayer) ou entrar em uma sala.';
    objWrap.appendChild(o);
    this.updateQuickInvHUD();
    this.updateTouchVisibility();
    this.toast('Você entrou no lobby compartilhado!');
    this.showSubtitle('Pise em um quadradinho livre para escolher Solo ou Multiplayer (1–4 jogadores).');
    if (!this.isTouchActive()) $('hud-pointer-hint').classList.remove('hidden');
  }

  syncLobbyPadVisuals(pads) {
    if (!this.level?.isLobby || !Array.isArray(this.level.lobbyPads)) return;
    const byId = new Map((pads || []).map(p => [p.id, p]));
    for (const padObj of this.level.lobbyPads) {
      const state = byId.get(padObj.id);
      if (state) updateLobbyPadVisual(padObj, state);
    }
  }

  renderPadModal(pad, isHost) {
    if (!pad) return;
    this.currentPadId = pad.id;
    this.padIsHost = Boolean(isHost);
    $('pad-modal-title').textContent = pad.label || pad.id.toUpperCase();
    const dot = $('pad-modal-dot');
    const stText = $('pad-modal-status-text');
    const hostControls = $('pad-host-controls');
    const guestInfo = $('pad-guest-info');
    const multiOpts = $('pad-multi-options');

    if (isHost) {
      hostControls.classList.remove('hidden');
      guestInfo.classList.add('hidden');
      if (pad.status === 'waiting' && pad.mode === 'multiplayer') {
        dot.className = 'dot dot-on';
        stText.textContent = `Sala aberta: ${pad.count}/${pad.maxPlayers} jogador(es).`;
        multiOpts.classList.remove('hidden');
        $('pad-max-players').value = String(pad.maxPlayers);
        $('pad-stage-select').value = String(pad.stageNum || 1);
        $('pad-autostart').checked = Boolean(pad.autoStart);
      } else {
        dot.className = 'dot dot-wait';
        stText.textContent = 'Você é o líder deste quadradinho! Escolha o modo:';
        if (this.padSelectedMode === 'multiplayer') multiOpts.classList.remove('hidden');
        else multiOpts.classList.add('hidden');
      }
    } else {
      hostControls.classList.add('hidden');
      guestInfo.classList.remove('hidden');
      dot.className = pad.status === 'waiting' ? 'dot dot-on' : 'dot dot-wait';
      stText.textContent = pad.status === 'waiting'
        ? `Aguardando início (${pad.count}/${pad.maxPlayers}) — Estágio ${pad.stageNum}.`
        : 'Aguardando o líder configurar a sala...';
    }

    const list = $('pad-players-list');
    list.replaceChildren();
    const players = Array.isArray(pad.players) ? pad.players : [];
    for (const p of players) {
      const row = document.createElement('div');
      row.className = 'room-item';
      const span = document.createElement('span');
      const tags = [];
      if (p.id === pad.hostId) tags.push('Líder');
      if (p.id === this.mp.playerId) tags.push('Você');
      span.textContent = `${p.name || 'Explorador'}${tags.length ? ` (${tags.join(' • ')})` : ''}`;
      row.appendChild(span);
      list.appendChild(row);
    }

    if (document.pointerLockElement) document.exitPointerLock?.();
    $('modal-pad-config')?.classList.add('open');
    $('modal-pad-config')?.setAttribute('aria-hidden', 'false');
  }

  closePadModal() {
    $('modal-pad-config')?.classList.remove('open');
    $('modal-pad-config')?.setAttribute('aria-hidden', 'true');
    this.currentPadId = null;
    this.padIsHost = false;
    this.padSelectedMode = null;
  }

  updateMenuSummary() {
    const p = storage.data.progress;
    $('menu-stats-summary').textContent = `JOGAR: modo solo • MULTIPLAYER: lobby com salas • Estágios desbloqueados: ${p.unlockedStage}/9 • Conquistas: ${Object.keys(storage.data.achievements).length}/${ACHIEVEMENTS.length}`;
  }

  enterCustomizer() {
    this.mode = 'customizer';
    this.closeAllModals();
    this.showScreen('screen-customizer');
    this.avatarCfg = { ...storage.getAvatar() };
    this.custAvatar.setConfig(this.avatarCfg);
    this.postfx.setSceneCamera(this.custScene, this.custCamera);
    this.postfx.setStageMood(0);
    this.renderCustomizerTab(this.custTab);
  }

  // ---------- GAMEPLAY START / LOAD ----------
  startStage(stageNum, { checkpoint = null, seed = null, multiplayer = false } = {}) {
    this.audio.init();
    this.closeAllModals();
    this.closePadModal();
    this.showScreen('');
    $('hud').classList.remove('hidden');
    this.inMultiplayer = multiplayer;
    this.inLobby = false;
    this.lobbyPadOccupiedId = null;
    this.mode = 'play';

    // Clean old level resources
    this.entities.forEach(e => e.dispose());
    this.entities = [];
    this.remoteAvatars.forEach(a => a.dispose());
    this.remoteAvatars.clear();
    if (this.playerAvatar) {
      this.playerAvatar.dispose();
      this.playerAvatar = null;
    }
    if (this.level?.isLobby && this.level.dispose) this.level.dispose();

    const useSeed = seed ?? checkpoint?.seed ?? Math.floor(Math.random() * 99999);
    const difficulty = this.settings.difficulty || 'medium';
    this.level = buildLevel(stageNum, this.tx, useSeed, difficulty);
    if (this.envMap && this.level.scene) {
      this.level.scene.environment = this.envMap;
      if ('environmentIntensity' in this.level.scene) {
        this.level.scene.environmentIntensity = difficulty === 'easy' ? 0.68 : difficulty === 'insane' ? 0.02 : 0.09;
      }
    }
    this.audio.setPlayerGender(storage.getAvatar().gender || 'male');
    this.isHidingLow = false;
    this.hideTension = 0;
    this.stageTime = checkpoint?.stageTime || 0;
    this.fearLevel = 0;
    this.damageFlash = 0;

    // Reset or restore player
    this.player.pos.set(
      checkpoint?.x ?? this.level.spawn.x,
      0,
      checkpoint?.z ?? this.level.spawn.z
    );
    this.player.velY = 0;
    this.player.yaw = checkpoint?.yaw ?? Math.PI;
    this.player.pitch = 0;
    this.player.crouch = false;
    this.player.hp = checkpoint?.hp ?? 100;
    this.player.stamina = 100;
    this.player.sanity = checkpoint?.sanity ?? 100;
    this.player.battery = checkpoint?.battery ?? 100;
    this.player.lives = this.player.maxLives || 5;
    this.grabEat = null;
    this.lifeLostBannerTimer = 0;
    this.outOfLivesTimer = 0;
    $('life-lost-banner')?.classList.add('hidden');
    this.player.flashlightOn = true;
    this.player.burstCooldown = 0;
    this.player.damageTaken = 0;
    this.player.inventory = checkpoint?.inventory ? [...checkpoint.inventory] : [
      { id: 'flashlight', kind: 'tool', name: 'Lanterna Tática', desc: 'Use [F] para ligar/desligar ou [Q] para disparar um pulso de luz cegante.' }
    ];

    if (checkpoint?.collectedIds) {
      for (const pk of this.level.pickups) {
        if (checkpoint.collectedIds.includes(pk.id)) {
          pk.collected = true;
          pk.mesh.visible = false;
          if (pk.kind === 'code' && pk.codeIndex >= 1 && pk.codeIndex <= 5) {
            this.level.collectedCodeDigits[pk.codeIndex - 1] = String(pk.digit);
          }
        }
      }
    }
    if (checkpoint) {
      this.level.powerOn = checkpoint.powerOn ?? this.level.powerOn;
      const openDoorIds = new Set(checkpoint.openDoorIds || []);
      const unlockedDoorIds = new Set(checkpoint.unlockedDoorIds || []);
      for (const door of this.level.doors) {
        door.open = openDoorIds.has(door.id);
        if (unlockedDoorIds.has(door.id)) door.locked = false;
        door.targetAngle = door.open ? Math.PI * 0.56 : 0;
        if (door.open) this.level.grid[door.gz][door.gx] = 0;
      }
      const activeSwitchIds = new Set(checkpoint.activeSwitchIds || []);
      for (const sw of this.level.interactables) {
        if (!activeSwitchIds.has(sw.id)) continue;
        sw.activated = true;
        sw.ledMat.color.set('#10b981');
        sw.ledMat.emissive.set('#10b981');
        sw.pt.color.set('#10b981');
        sw.lever.rotation.x = -0.55;
        if (sw.breakerToggles) sw.breakerToggles.forEach(b => { b.rotation.x = -0.52; });
      }
    }

    // Attach 3D rigged player avatar (shown in third-person mode!)
    this.playerAvatar = new HumanAvatar(storage.getAvatar(), this.tx.getFabricBump(), this.tx);
    this.playerAvatar.root.visible = this.settings.cameraMode === 'third';
    this.level.scene.add(this.playerAvatar.root);

    // Sync audio context for proximity voice
    if (this.audio.ctx) this.mp.setAudioContext(this.audio.ctx);
    if (this.settings.micEnabled && !this.micActive) this.enablePlayerMic(true);

    // Attach dynamic volumetric flashlight to player camera
    this.flashlight = new THREE.SpotLight('#fff2cc', 15, 19, Math.PI * 0.20, 0.58, 1.75);
    this.flashlight.castShadow = this.settings.quality === 'high' || this.settings.quality === 'ultra';
    this.flashlightTarget = new THREE.Object3D();
    this.level.scene.add(this.flashlight);
    this.level.scene.add(this.flashlightTarget);
    this.flashlight.target = this.flashlightTarget;

    // Spawn creatures
    for (const spec of this.level.entitySpecs) {
      const ent = new HorrorEntity(spec.type, spec.spawn, spec.patrol);
      this.entities.push(ent);
      this.level.scene.add(ent.root);
    }

    // Spawn existing remote multiplayer players
    if (multiplayer) {
      for (const [pid, rp] of this.mp.players.entries()) {
        if (pid === this.mp.playerId) continue;
        this.ensureRemoteAvatar(pid, rp);
      }
    }

    this.postfx.setSceneCamera(this.level.scene, this.gameCamera);
    this.postfx.setStageMood(stageNum);
    this.postfx.triggerGlitch(0.65);
    this.level.scene.add(this.gameCamera);
    this.audio.startAmbience(stageNum);
    this.audio.ensureAmbienceRunning();
    this.updateObjectivesHUD();
    this.updateQuickInvHUD();
    this.updateLivesHUD();
    this.syncFlashlightUI();
    this.updateTouchVisibility();

    storage.bumpStat('runsStarted', 1);
    $('hud-stage-title').textContent = this.level.info.title;
    this.toast(`Entrou em ${this.level.info.sub}`);
    const introLine = getPartnerReaction(storage.getAvatar().gender, 'stageStart');
    this.showSubtitle(introLine || 'Zumbido distante de lâmpadas...');

    if (!this.isTouchActive()) {
      $('hud-pointer-hint').classList.remove('hidden');
    }
  }

  ensureRemoteAvatar(pid, info) {
    if (this.remoteAvatars.has(pid)) return this.remoteAvatars.get(pid);
    const av = new HumanAvatar(info.avatar || DEFAULT_AVATAR, this.tx.getFabricBump(), this.tx);
    const sx = info?.pos?.x ?? (this.level.spawn.x + 1.2);
    const sy = info?.pos?.y ?? 0;
    const sz = info?.pos?.z ?? this.level.spawn.z;
    av.root.position.set(sx, sy, sz);
    if (Number.isFinite(info?.yaw)) av.root.rotation.y = info.yaw;
    this.level.scene.add(av.root);
    this.remoteAvatars.set(pid, av);
    return av;
  }

  isTouchActive() {
    if (this.settings.touchControls === 'on') return true;
    if (this.settings.touchControls === 'off') return false;
    return Boolean(this.platform?.isMobile || ('ontouchstart' in window) || navigator.maxTouchPoints > 0 || window.innerWidth <= 820);
  }

  updateTouchVisibility() {
    const el = $('touch-controls');
    if (!el) return;
    const active = this.mode === 'play' && this.isTouchActive();
    el.classList.toggle('hidden', !active);
    el.classList.toggle('force-show', active && this.settings.touchControls === 'on');
  }

  // ---------- GAMEPLAY UPDATE ----------
  updateGameplay(dt) {
    if (!this.level) return;
    this.stageTime += dt;
    this.player.burstCooldown = Math.max(0, this.player.burstCooldown - dt);
    this.whistleCooldown = Math.max(0, this.whistleCooldown - dt);
    this.micNoiseAlertCd = Math.max(0, this.micNoiseAlertCd - dt);
    this.damageFlash = Math.max(0, this.damageFlash - dt * 2.2);
    this.player.scareTimer = Math.max(0, this.player.scareTimer - dt);

    if (this.lifeLostBannerTimer > 0) {
      this.lifeLostBannerTimer -= dt;
      if (this.lifeLostBannerTimer <= 0 && this.outOfLivesTimer <= 0) {
        $('life-lost-banner')?.classList.add('hidden');
      }
    }
    if (this.outOfLivesTimer > 0) {
      this.outOfLivesTimer -= dt;
      if (this.outOfLivesTimer <= 0) {
        $('life-lost-banner')?.classList.add('hidden');
        this.enterLobby();
      }
      return;
    }
    if (this.grabEat) {
      this.updateGrabEat(dt);
      return;
    }

    // Input movement vector
    let mx = 0, mz = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) mz -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) mz += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) mx -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) mx += 1;
    if (Math.abs(this.touchMove.x) > 0.08 || Math.abs(this.touchMove.y) > 0.08) {
      mx = this.touchMove.x;
      mz = this.touchMove.y;
    }

    const moving = Math.hypot(mx, mz) > 0.08;
    if (moving) {
      const len = Math.hypot(mx, mz);
      mx /= len; mz /= len;
    }

    const wantSprint = (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchSprint) && moving && !this.player.crouch;
    this.player.sprinting = wantSprint && this.player.stamina > 5;

    if (this.player.sprinting) {
      this.player.stamina = Math.max(0, this.player.stamina - dt * 18);
    } else {
      this.player.stamina = Math.min(100, this.player.stamina + dt * (moving ? 9 : 18));
    }

    const waterSlow = this.level.waterMesh ? 0.86 : 1.0;
    const speed = (this.player.crouch ? 2.2 : this.player.sprinting ? 8.4 : 3.85) * waterSlow;

    // Transform local movement by player yaw
    const sinY = Math.sin(this.player.yaw);
    const cosY = Math.cos(this.player.yaw);
    const vx = (mx * cosY + mz * sinY) * speed;
    const vz = (-mx * sinY + mz * cosY) * speed;

    this.moveWithCollision(vx * dt, vz * dt);
    if (moving) storage.data.stats.distanceWalked += Math.hypot(vx, vz) * dt;

    // Jump & gravity
    if (!this.player.onGround) {
      this.player.velY -= 17 * dt;
      this.player.pos.y += this.player.velY * dt;
      if (this.player.pos.y <= 0) {
        this.player.pos.y = 0;
        this.player.velY = 0;
        this.player.onGround = true;
      }
    }

    // Flashlight battery drain
    if (this.player.flashlightOn && this.player.battery > 0) {
      this.player.battery = Math.max(0, this.player.battery - dt * 0.52);
      if (this.player.battery <= 0) {
        this.player.flashlightOn = false;
        this.audio.playFlashlightClick(false);
        this.toast('Bateria da lanterna esgotada! Procure pilhas.');
      }
    }

    // Footstep sound
    const playerNoise = moving ? (this.player.crouch ? 0.12 : this.player.sprinting ? 1.0 : 0.48) * (this.level.stageNum === 2 ? 1.3 : 1.0) : 0;
    if (moving && this.player.onGround) {
      this.player.stepTimer -= dt * (this.player.sprinting ? 2.25 : this.player.crouch ? 0.65 : 1.0);
      if (this.player.stepTimer <= 0) {
        this.player.stepTimer = 0.46;
        this.audio.playFootstep(this.level.info.surface, this.player.sprinting ? 0.28 : 0.19, this.player.crouch);
        if (this.level.info.surface === 'water' && this.level.waterRipples?.length) {
          const cursor = this.level.waterRippleCursor || 0;
          this.level.waterRippleCursor = (cursor + 1) % this.level.waterRipples.length;
          const ripple = this.level.waterRipples[cursor];
          const side = -(this.level.waterRippleSide || 1);
          this.level.waterRippleSide = side;
          ripple.x = this.player.pos.x + Math.cos(this.player.yaw) * 0.16 * side;
          ripple.z = this.player.pos.z - Math.sin(this.player.yaw) * 0.16 * side;
          ripple.age = 0;
          ripple.strength = this.player.sprinting ? 1.22 : this.player.crouch ? 0.62 : 1;
        }
      }
    }

    // Update doors animation
    for (const d of this.level.doors) {
      d.openAngle += (d.targetAngle - d.openAngle) * Math.min(1, dt * 5);
      d.pivot.rotation.y = d.openAngle;
      if (d.isExit && d.escapeSurface) {
        const escapeActive = !d.locked && d.open;
        d.escapeSurface.visible = escapeActive;
        if (d.escapeLight) {
          const targetIntensity = escapeActive ? 8.5 : 0;
          d.escapeLight.intensity += (targetIntensity - d.escapeLight.intensity) * Math.min(1, dt * 4.5);
        }
      }
    }

    // Animate interactive chests opening smoothly (pickups stay physically resting, NO floating/spinning)
    for (const ch of (this.level.chests || [])) {
      ch.angle += (ch.targetAngle - ch.angle) * Math.min(1, dt * 6);
      if (ch.lidPivot) ch.lidPivot.rotation.x = ch.angle;
      if (ch.innerLight) {
        const targetL = ch.open ? 1.55 : 0;
        ch.innerLight.intensity += (targetL - ch.innerLight.intensity) * Math.min(1, dt * 6);
      }
    }
    for (const sw of (this.level.interactables || [])) {
      if (sw.type === 'power' && sw.doorPivot) {
        const targetDoor = sw.doorOpen ? -1.65 : 0;
        sw.doorPivot.rotation.y += (targetDoor - sw.doorPivot.rotation.y) * Math.min(1, dt * 5);
      }
    }

    // Stage 2 animated water ripples
    if (this.level.waterNormal) {
      this.level.waterNormal.offset.x += dt * 0.035;
      this.level.waterNormal.offset.y += dt * 0.022;
    }
    for (const ripple of (this.level.waterRipples || [])) {
      ripple.age += dt;
      for (let i = 0; i < ripple.rings.length; i++) {
        const ring = ripple.rings[i];
        const life = ripple.age - i * 0.16;
        if (life < 0 || life >= 0.82) {
          ring.visible = false;
          continue;
        }
        const phase = life / 0.82;
        ring.position.set(ripple.x, 0.127 + Math.sin(life * 10 + i) * 0.003, ripple.z);
        ring.scale.setScalar(0.08 + phase * 0.46);
        ring.material.opacity = 0.29 * (1 - phase) * ripple.strength;
        ring.visible = true;
      }
    }

    // Stage 3 floor traps cycle
    for (const tr of this.level.traps) {
      tr.timer += dt;
      tr.active = (Math.sin(tr.timer * 1.25) > 0.35);
      tr.light.intensity = tr.active ? 5.5 + Math.sin(this.elapsed * 24) * 1.5 : 0.45;
      if (tr.active && Math.hypot(this.player.pos.x - tr.pos.x, this.player.pos.z - tr.pos.z) < tr.radius) {
        this.applyDamage(18 * dt, 'Armadilha térmica/elétrica!');
        for (const e of this.entities) e.alertAt(this.player.pos);
      }
    }

    // Flickering fluorescents
    for (const l of this.level.lights) {
      if (l.flicker) {
        const f = (Math.sin(this.elapsed * 14 + l.phase) * Math.sin(this.elapsed * 3.7 + l.phase)) > 0.65 ? 0.18 : 1.0;
        l.light.intensity = l.baseIntensity * f;
        l.mat.emissiveIntensity = 1.65 * f;
      }
    }

    // Floating dust drift
    if (this.level.dust) {
      const arr = this.level.dust.geometry.attributes.position.array;
      for (let i = 1; i < arr.length; i += 3) {
        arr[i] += Math.sin(this.elapsed + i) * 0.002;
        if (arr[i] > this.level.wallHeight) arr[i] = 0.25;
      }
      this.level.dust.geometry.attributes.position.needsUpdate = true;
    }

    // Camera positioning (1st vs 3rd person + head-bob + breathing + scare tremor)
    // Stand-up blocked under low wall opening
    if (!this.player.crouch && this.isUnderLowCeiling(this.player.pos.x, this.player.pos.z)) {
      this.player.crouch = true;
    }
    this.isHidingLow = this.player.crouch && this.isUnderLowCeiling(this.player.pos.x, this.player.pos.z);
    const targetEyeH = this.player.crouch ? 1.02 : 1.65;
    if (typeof this.player.eyeHeight !== 'number') this.player.eyeHeight = targetEyeH;
    this.player.eyeHeight += (targetEyeH - this.player.eyeHeight) * Math.min(1, dt * 10);
    const eyeH = this.player.eyeHeight;
    if (moving && this.player.onGround) {
      this.player.headBob += dt * (this.player.sprinting ? 13 : this.player.crouch ? 5.5 : 8.5);
    }
    const shakeAmp = this.settings.reduceShake ? 0 : (this.fearLevel * 0.022 + this.player.scareTimer * 0.09);
    const bobY = moving ? Math.sin(this.player.headBob) * (this.player.sprinting ? 0.075 : 0.04) : Math.sin(this.elapsed * 1.9) * 0.012;
    const shakeX = (Math.random() - 0.5) * shakeAmp;
    const shakeY = (Math.random() - 0.5) * shakeAmp;

    const headWorld = new THREE.Vector3(this.player.pos.x, this.player.pos.y + eyeH + bobY, this.player.pos.z);
    const forward = new THREE.Vector3(-Math.sin(this.player.yaw) * Math.cos(this.player.pitch), Math.sin(this.player.pitch), -Math.cos(this.player.yaw) * Math.cos(this.player.pitch)).normalize();

    if (this.settings.cameraMode === 'third') {
      if (!this.orbit360 && !this.orbitDrag) {
        this.orbitYaw *= Math.max(0, 1 - dt * 6);
        if (Math.abs(this.orbitYaw) < 0.002) this.orbitYaw = 0;
      }
      const camYaw = this.player.yaw + this.orbitYaw;
      const camPitch = this.orbit360 ? this.orbitPitch : THREE.MathUtils.clamp(this.player.pitch * 0.55, -0.35, 0.65);
      const orbitDist = this.orbit360 ? 2.45 : 2.85;
      const orbitFwd = new THREE.Vector3(-Math.sin(camYaw) * Math.cos(camPitch), -Math.sin(camPitch), -Math.cos(camYaw) * Math.cos(camPitch)).normalize();
      const back = orbitFwd.clone().multiplyScalar(-orbitDist);
      const camPos = headWorld.clone().add(new THREE.Vector3(back.x, this.orbit360 ? back.y + 0.12 : 0.48, back.z));
      // Keep third-person camera out of walls
      const steps = 6;
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const tx = headWorld.x + back.x * t;
        const tz = headWorld.z + back.z * t;
        if (this.isSolid(tx, tz)) {
          camPos.x = headWorld.x + back.x * ((i - 1) / steps);
          camPos.z = headWorld.z + back.z * ((i - 1) / steps);
          break;
        }
      }
      camPos.y = Math.max(0.35, Math.min((this.level?.wallHeight || 3.5) - 0.25, camPos.y));
      this.gameCamera.position.copy(camPos).add(new THREE.Vector3(shakeX, shakeY, 0));
      const lookTarget = (this.orbit360 || this.orbitDrag)
        ? headWorld.clone().add(new THREE.Vector3(0, -0.22, 0))
        : headWorld.clone().addScaledVector(forward, 6);
      this.gameCamera.lookAt(lookTarget);
      if (this.playerAvatar) {
        this.playerAvatar.root.visible = true;
        this.playerAvatar.root.position.set(this.player.pos.x, this.player.pos.y, this.player.pos.z);
        this.playerAvatar.root.rotation.y = this.player.yaw + Math.PI;
        const animState = this.player.hp <= 0 ? 'die'
          : !this.player.onGround ? 'jump'
          : this.player.scareTimer > 0 ? 'scared'
          : this.player.crouch ? 'crouch'
          : this.player.sprinting ? 'sprint'
          : moving ? 'walk' : 'idle';
        this.playerAvatar.setFlashlightVisible(true);
        this.playerAvatar.setFlashlightOn(this.player.flashlightOn && this.player.battery > 0);
        this.playerAvatar.update(dt, animState, moving ? speed : 0, 0, this.player.pitch);
      }
      if (this.fpFlashlight) this.fpFlashlight.visible = false;
    } else {
      this.gameCamera.position.copy(headWorld).add(new THREE.Vector3(shakeX, shakeY, 0));
      this.gameCamera.rotation.order = 'YXZ';
      this.gameCamera.rotation.y = this.player.yaw;
      this.gameCamera.rotation.x = this.player.pitch;
      this.gameCamera.rotation.z = shakeX * 0.4;
      if (this.playerAvatar) this.playerAvatar.root.visible = false;
      if (this.fpFlashlight) {
        this.fpFlashlight.visible = true;
        const swayX = moving ? Math.cos(this.player.headBob * 0.5) * 0.012 : Math.sin(this.elapsed * 1.4) * 0.002;
        const swayY = moving ? Math.sin(this.player.headBob) * 0.01 : Math.cos(this.elapsed * 1.8) * 0.003;
        this.fpFlashlight.position.set(0.28 + swayX, -0.23 + swayY, -0.45);
        const isOn = this.player.flashlightOn && this.player.battery > 0;
        const flicker = isOn && this.player.battery < 18 && Math.random() > 0.88 ? 0.25 : 1.0;
        if (this.fpFlashLensMat) this.fpFlashLensMat.emissiveIntensity = isOn ? 3.2 * flicker : 0.0;
        if (this.fpFlashBeamMat) this.fpFlashBeamMat.opacity = 0.0;
      }
    }

    // Dynamic FOV sprint surge
    const proximityPulse = this.fearLevel > 0.45 ? Math.pow(Math.max(0, Math.sin(this.elapsed * (6.2 + this.fearLevel * 4.5))), 2) * (this.fearLevel - 0.4) * 9 : 0;
    const targetFov = (this.settings.fov || 74) + (this.player.sprinting ? 8 : 0) + this.fearLevel * 4 + proximityPulse + this.damageFlash * 7;
    this.gameCamera.fov += (targetFov - this.gameCamera.fov) * Math.min(1, dt * 8);
    this.gameCamera.updateProjectionMatrix();

    // Update flashlight beam
    if (this.flashlight) {
      this.flashlight.visible = this.player.flashlightOn && this.player.battery > 0;
      const flicker = this.player.battery < 18 && Math.random() > 0.88 ? 0.3 : 1.0;
      const isThird = this.settings.cameraMode === 'third';
      const thirdOff = isThird ? 0.92 : 0.25;
      const beamInt = isThird ? 16 : 28;
      this.flashlight.intensity = beamInt * flicker * (0.6 + (this.player.battery / 100) * 0.4);
      this.flashlight.position.copy(headWorld).addScaledVector(forward, thirdOff);
      this.flashlight.position.y -= isThird ? 0.14 : 0;
      this.flashlightTarget.position.copy(headWorld).addScaledVector(forward, 10);
    }

    // Update spatial audio listener
    this.audio.updateListener(headWorld, forward, new THREE.Vector3(0, 1, 0));

    // Update entities AI (host or solo simulates AI; non-host in MP interpolates server sync)
    if (this.inLobby) {
      const animState = this.player.crouch ? 'crouch' : this.player.sprinting ? 'sprint' : moving ? 'walk' : 'idle';
      this.mp.sendLobbyState(this.player.pos, this.player.yaw + Math.PI, animState, moving ? speed : 0, this.player.flashlightOn);
      for (const [pid, av] of this.remoteAvatars.entries()) {
        const info = this.mp.lobbyPlayers.get(pid);
        if (!info || !info.pos) continue;
        av.root.position.lerp(new THREE.Vector3(info.pos.x, info.pos.y || 0, info.pos.z), Math.min(1, dt * 10));
        av.root.rotation.y = info.yaw || 0;
        av.setFlashlightVisible(info.flashlightOn !== false);
        av.update(dt, info.state || 'idle', info.speed || 0, 0, 0);
      }
      const nowMs = performance.now();
      if (Array.isArray(this.level.lobbyPads)) {
        if (this.lobbyPadOccupiedId) {
          const cur = this.level.lobbyPads.find(p => p.id === this.lobbyPadOccupiedId);
          if (cur && Math.hypot(this.player.pos.x - cur.x, this.player.pos.z - cur.z) > cur.radius + 0.35) {
            this.lobbyPadOccupiedId = null;
            this.closePadModal();
            this.mp.leavePad();
          }
        } else if (nowMs >= this.padSuppressUntil) {
          for (const pad of this.level.lobbyPads) {
            if (Math.hypot(this.player.pos.x - pad.x, this.player.pos.z - pad.z) < pad.radius - 0.15) {
              this.lobbyPadOccupiedId = pad.id;
              this.mp.enterPad(pad.id);
              break;
            }
          }
        }
      }
      $('bar-hp').style.width = '100%';
      $('bar-stamina').style.width = `${this.player.stamina}%`;
      $('bar-sanity').style.width = '100%';
      $('bar-bat').style.width = `${this.player.battery}%`;
      if (this.subtitleTimer > 0) {
        this.subtitleTimer -= dt;
        if (this.subtitleTimer <= 0) $('hud-subtitle').classList.add('hidden');
      }
      return;
    }

    let maxFear = 0;
    if (!this.inMultiplayer || this.mp.isHost) {
      for (const ent of this.entities) {
        const f = ent.update(
          dt, this.level, this.player.pos, forward,
          this.player.flashlightOn, playerNoise, this.audio,
          (attacker) => this.handleCreatureAttack(attacker),
          this.isHidingLow,
          this.player.crouch
        );
        if (f > maxFear) maxFear = f;
      }
      if (this.inMultiplayer && this.mp.isHost) this.mp.sendEntities(this.entities);
    } else {
      for (const ent of this.entities) {
        ent.animate(dt, ent.state === 'observe' ? 0 : 2.8);
        const d = Math.hypot(this.player.pos.x - ent.root.position.x, this.player.pos.z - ent.root.position.z);
        maxFear = Math.max(maxFear, Math.max(0, 1 - d / 18));
      }
    }

    this.fearLevel += (maxFear - this.fearLevel) * Math.min(1, dt * 3.5);
    this.player.sanity = Math.max(0, Math.min(100, this.player.sanity + (this.fearLevel > 0.45 ? -dt * 4.5 : dt * 1.4)));
    const minEntDist = this.entities.reduce((m, e) => Math.min(m, Math.hypot(this.player.pos.x - e.root.position.x, this.player.pos.z - e.root.position.z)), 999);
    const hidingDanger = this.isHidingLow && minEntDist < 14;
    const targetHideTension = hidingDanger ? Math.max(0.25, Math.min(1, 1 - minEntDist / 14)) : 0;
    this.hideTension += (targetHideTension - this.hideTension) * Math.min(1, dt * 4);
    const hideFxEl = $('hide-tension-fx');
    if (hideFxEl) {
      const fearDrive = this.fearLevel > 0.16 ? Math.min(1, (this.fearLevel - 0.12) * 1.15) : 0;
      const fxStrength = Math.max(this.hideTension, fearDrive * 0.78);
      const pulseSpeed = 4.2 + fxStrength * 5.2;
      const beat = Math.pow(Math.max(0, Math.sin(this.elapsed * pulseSpeed)), 2);
      hideFxEl.style.opacity = (this.settings.hideTensionFx !== false && fxStrength > 0.05)
        ? String(Math.min(0.88, fxStrength * 0.56 + beat * 0.22 * fxStrength).toFixed(3))
        : '0';
    }
    const hideBadge = $('hud-hide-badge');
    if (hideBadge) hideBadge.classList.toggle('hidden', !this.isHidingLow);
    const fearAtk = this.fearLevel > 0.42 ? Math.min(1, (this.fearLevel - 0.42) * 1.45) : 0;
    const atkTarget = Math.max(fearAtk * 0.72, this.damageFlash);
    this.attackPulse += (atkTarget - this.attackPulse) * Math.min(1, dt * 6);
    const atkEl = $('attack-pulse-fx');
    if (atkEl) {
      const pSpeed = 5.4 + this.attackPulse * 5.2;
      const p1 = Math.pow(Math.max(0, Math.sin(this.elapsed * pSpeed)), 2);
      const p2 = Math.pow(Math.max(0, Math.sin(this.elapsed * pSpeed - 0.55)), 2) * 0.6;
      const beat = Math.min(1, p1 + p2);
      const op = this.attackPulse > 0.04 ? Math.min(0.92, this.attackPulse * (0.55 + beat * 0.45)) : 0;
      atkEl.style.opacity = op.toFixed(3);
      atkEl.style.transform = `scale(${(1 + beat * 0.045 * this.attackPulse).toFixed(4)})`;
    }
    this.audio.updateAtmosphere(dt, this.fearLevel, this.player.stamina / 100, this.player.sprinting, this.player.pos, {
      isHiding: hidingDanger,
      enableTensionAudio: this.settings.hideTensionFx !== false
    });

    // Real microphone sampling + Listener AI hearing + WebRTC voice mute/spatial
    let micLvl = 0;
    if (this.micActive) {
      const talkAllowed = !this.settings.pushToTalk || this.pttHeld || this.keys.has('KeyT');
      this.audio.setMicMuted(!talkAllowed);
      micLvl = talkAllowed ? this.audio.sampleMicLevel() : 0;
      if (micLvl > 0.24 && this.micNoiseAlertCd <= 0) {
        this.micNoiseAlertCd = 0.5;
        for (const e of this.entities) e.hearNoise?.(this.player.pos, Math.min(1, micLvl * 1.4), 'mic');
        if (this.inMultiplayer && performance.now() - this.lastMicNoiseSent > 250) {
          this.lastMicNoiseSent = performance.now();
          this.mp.sendMicNoise(micLvl, this.player.pos);
        }
      }
    }
    const micBar = $('bar-mic');
    if (micBar) {
      const pct = this.micActive ? Math.min(100, Math.max(0, Math.round(micLvl * 180))) : 0;
      micBar.style.width = `${pct}%`;
      micBar.style.backgroundSize = pct > 0 ? `${(10000 / pct).toFixed(1)}% 100%` : '100% 100%';
    }
    if (this.inMultiplayer || this.inLobby) {
      const rPos = new Map();
      for (const [pid, av] of this.remoteAvatars.entries()) rPos.set(pid, av.root.position);
      this.mp.updateVoiceSpatial(this.player.pos, rPos);
    }

    // Sync multiplayer local player state
    if (this.inMultiplayer) {
      const animState = this.player.crouch ? 'crouch' : this.player.sprinting ? 'sprint' : moving ? 'walk' : 'idle';
      this.mp.sendPlayerState(this.player.pos, this.player.yaw + Math.PI, animState, moving ? speed : 0, this.player.flashlightOn);
      // Animate remote avatars
      for (const [pid, av] of this.remoteAvatars.entries()) {
        const info = this.mp.players.get(pid);
        if (!info || !info.pos) continue;
        av.root.position.lerp(new THREE.Vector3(info.pos.x, info.pos.y || 0, info.pos.z), Math.min(1, dt * 10));
        av.root.rotation.y = info.yaw || 0;
        av.setFlashlightVisible(info.flashlightOn !== false);
        av.update(dt, info.state || 'idle', info.speed || 0, 0, 0);
      }
    }

    // Check interaction target
    this.updateInteractPrompt();

    // Complete only after crossing the open exit doorway into its opaque escape light.
    const exitDoor = this.level.doors.find(d => d.isExit);
    if (exitDoor && !exitDoor.locked && exitDoor.open &&
        this.player.pos.z > exitDoor.pos.z + 0.62 &&
        Math.abs(this.player.pos.x - exitDoor.pos.x) < 1.24) {
      this.completeStage();
    }

    // Update HUD bars & timer
    $('bar-hp').style.width = `${this.player.hp}%`;
    $('bar-stamina').style.width = `${this.player.stamina}%`;
    $('bar-sanity').style.width = `${this.player.sanity}%`;
    $('bar-bat').style.width = `${this.player.battery}%`;
    const mins = String(Math.floor(this.stageTime / 60)).padStart(2, '0');
    const secs = String(Math.floor(this.stageTime % 60)).padStart(2, '0');
    $('hud-timer').textContent = `${mins}:${secs}`;

    if (this.subtitleTimer > 0) {
      this.subtitleTimer -= dt;
      if (this.subtitleTimer <= 0) $('hud-subtitle').classList.add('hidden');
    }
  }

  isUnderLowCeiling(x, z, radius = 0.34) {
    if (!this.level?.lowGrid) return false;
    const cs = this.level.cellSize;
    for (const [ox, oz] of [[-radius, -radius], [radius, -radius], [-radius, radius], [radius, radius]]) {
      const gx = Math.floor((x + ox) / cs);
      const gz = Math.floor((z + oz) / cs);
      if (gx >= 0 && gz >= 0 && gx < this.level.cols && gz < this.level.rows && this.level.lowGrid[gz][gx] === 1) {
        return true;
      }
    }
    return false;
  }

  isSolid(x, z, radius = 0.42, allowLow = null) {
    if (!this.level) return false;
    const cs = this.level.cellSize;
    const canDuck = allowLow !== null ? allowLow : this.player.crouch;
    for (const [ox, oz] of [[-radius, -radius], [radius, -radius], [-radius, radius], [radius, radius]]) {
      const gx = Math.floor((x + ox) / cs);
      const gz = Math.floor((z + oz) / cs);
      if (gx < 0 || gz < 0 || gx >= this.level.cols || gz >= this.level.rows) return true;
      if (this.level.grid[gz][gx] === 1) return true;
      if (this.level.lowGrid && this.level.lowGrid[gz][gx] === 1 && !canDuck) return true;
    }
    if (Array.isArray(this.level.doors)) {
      for (const door of this.level.doors) {
        if (!door || door.open) continue;
        const doorZ = door.pivot ? door.pivot.position.z : door.pos.z;
        const halfW = door.isExit ? 1.12 : 0.75;
        const halfD = 0.14;
        if (Math.abs(x - door.pos.x) < halfW + radius && Math.abs(z - doorZ) < halfD + radius) {
          return true;
        }
      }
    }
    for (const obstacle of (this.level.obstacles || [])) {
      const dx = x - obstacle.x;
      const dz = z - obstacle.z;
      const c = Math.cos(obstacle.yaw || 0);
      const s = Math.sin(obstacle.yaw || 0);
      const localX = dx * c - dz * s;
      const localZ = dx * s + dz * c;
      const closestX = THREE.MathUtils.clamp(localX, -obstacle.halfWidth, obstacle.halfWidth);
      const closestZ = THREE.MathUtils.clamp(localZ, -obstacle.halfDepth, obstacle.halfDepth);
      const gapX = localX - closestX;
      const gapZ = localZ - closestZ;
      if (gapX * gapX + gapZ * gapZ < radius * radius) return true;
    }
    return false;
  }

  moveWithCollision(dx, dz) {
    if (!this.isSolid(this.player.pos.x + dx, this.player.pos.z)) this.player.pos.x += dx;
    if (!this.isSolid(this.player.pos.x, this.player.pos.z + dz)) this.player.pos.z += dz;
  }

  handleCreatureAttack(ent) {
    if (this.grabEat || this.outOfLivesTimer > 0 || this.inLobby) return;
    this.startGrabEat(ent);
  }

  updateLivesHUD() {
    const el = $('hud-lives');
    if (!el) return;
    const max = this.player.maxLives || 5;
    const cur = Math.max(0, Math.min(max, this.player.lives ?? max));
    let html = '';
    for (let i = 0; i < max; i++) {
      const cls = i < cur ? 'heart-svg full' : 'heart-svg empty';
      html += `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>`;
    }
    el.innerHTML = html;
    el.setAttribute('aria-label', `${cur}/${max} vidas`);
  }

  startGrabEat(ent) {
    if (!ent) return;
    this.grabEat = { ent, timer: 0, duration: 2.65, stage: 0 };
    this.player.scareTimer = 2.65;
    this.damageFlash = 1.0;
    this.postfx?.triggerGlitch(1.0);
    ent.setGrabEat?.(true);
    if (this.playerAvatar) this.playerAvatar.root.visible = false;
    if (this.fpFlashlight) this.fpFlashlight.visible = false;
    const avCfg = storage.getAvatar();
    const gender = avCfg.model === 'female' || avCfg.gender === 'female' ? 'female' : 'male';
    this.audio.setPlayerGender(gender);
    // Prioridade absoluta aos sons originais do backup (rugido -> grito -> mastigando -> sangue)
    this.audio.playAttackGrab?.(gender);
  }

  updateGrabEat(dt) {
    const g = this.grabEat;
    if (!g) return;
    g.timer += dt;
    const ent = g.ent;
    ent.animateGrabEat?.(dt);

    if (g.stage < 1 && g.timer >= 1.15) {
      g.stage = 1;
      this.audio.playSwallow?.();
    } else if (g.stage < 2 && g.timer >= 1.88) {
      g.stage = 2;
      this.audio.playOrigSample?.('monster_choke', 0.75, { voice: false });
    }

    const mPos = ent.root.position;
    const dirX = Math.sin(ent.root.rotation.y);
    const dirZ = Math.cos(ent.root.rotation.y);
    const pulse = Math.sin(g.timer * 24) * 0.08;
    const shakeX = (Math.random() - 0.5) * 0.14;
    const shakeY = (Math.random() - 0.5) * 0.14;
    const beatRaw = Math.pow(Math.max(0, Math.sin(g.timer * 10.5)), 2);
    const beatEcho = Math.pow(Math.max(0, Math.sin(g.timer * 10.5 - 0.55)), 2) * 0.65;
    const beat = Math.min(1, beatRaw + beatEcho);
    const surge = beat * 0.22;
    this.gameCamera.position.set(
      mPos.x + dirX * (2.25 + pulse - surge) + shakeX,
      1.68 + Math.sin(g.timer * 14) * 0.05 + shakeY,
      mPos.z + dirZ * (2.25 + pulse - surge)
    );
    this.gameCamera.lookAt(mPos.x, 1.56, mPos.z);
    this.gameCamera.fov = 56 + beat * 11 + Math.sin(g.timer * 18) * 2.5;
    this.gameCamera.updateProjectionMatrix();
    if (this.flashlight) {
      this.flashlight.visible = true;
      this.flashlight.intensity = 2.6;
      this.flashlight.position.copy(this.gameCamera.position);
      this.flashlightTarget.position.set(mPos.x, 1.56, mPos.z);
    }
    this.damageFlash = 0.48 + beat * 0.28;
    this.attackPulse = 0.85 + beat * 0.15;
    this.fearLevel = 1.0;
    const atkEl = $('attack-pulse-fx');
    if (atkEl) {
      atkEl.style.opacity = Math.min(0.84, 0.50 + beat * 0.32).toFixed(3);
      atkEl.style.transform = `scale(${(1 + beat * 0.065).toFixed(4)})`;
    }

    if (g.timer >= g.duration) {
      ent.setGrabEat?.(false);
      this.grabEat = null;
      this.player.lives = Math.max(0, (this.player.lives ?? 5) - 1);
      this.updateLivesHUD();
      storage.bumpStat('deaths', 1);
      const lang = this.settings.language || 'pt-BR';
      const banner = $('life-lost-banner');
      const titleEl = $('life-lost-title');
      const subEl = $('life-lost-sub');
      if (this.player.lives > 0) {
        this.player.pos.set(this.level.spawn.x, 0, this.level.spawn.z);
        this.player.velY = 0;
        this.player.hp = 100;
        this.player.stamina = 100;
        this.player.sanity = Math.max(60, this.player.sanity);
        this.player.battery = Math.max(45, this.player.battery);
        this.player.scareTimer = 0;
        this.damageFlash = 0.5;
        for (const e of this.entities) {
          const d = Math.hypot(e.root.position.x - this.level.spawn.x, e.root.position.z - this.level.spawn.z);
          if (d < 10.5 && e.patrol?.length) {
            const far = e.patrol.reduce((a, b) => (
              Math.hypot(b.x - this.level.spawn.x, b.z - this.level.spawn.z) >
              Math.hypot(a.x - this.level.spawn.x, a.z - this.level.spawn.z) ? b : a
            ), e.patrol[0]);
            e.root.position.set(far.x, 0, far.z);
            e.state = 'patrol';
            e.surface = 'floor';
          }
        }
        if (titleEl) titleEl.textContent = t(lang, 'lifeLostTitle');
        if (subEl) subEl.textContent = `${this.player.lives}/${this.player.maxLives || 5} vidas restantes — progresso mantido`;
        banner?.classList.remove('hidden');
        this.lifeLostBannerTimer = 2.4;
      } else {
        if (titleEl) titleEl.textContent = t(lang, 'outOfLivesTitle');
        if (subEl) subEl.textContent = t(lang, 'outOfLivesSub');
        banner?.classList.remove('hidden');
        this.outOfLivesTimer = 3.4;
      }
    }
  }

  applyDamage(amount, reason = '') {
    this.player.hp = Math.max(0, this.player.hp - amount);
    this.player.damageTaken += amount;
    this.damageFlash = Math.min(1, this.damageFlash + 0.45);
    if (reason && amount > 8) this.toast(reason);
    if (this.player.hp <= 0) {
      this.mode = 'paused';
      if (document.pointerLockElement) document.exitPointerLock?.();
      storage.bumpStat('deaths', 1);
      $('end-title').textContent = t(this.settings.language, 'youDied');
      $('end-subtitle').textContent = reason || 'As sombras consumiram sua sanidade.';
      $('end-stats').textContent = `Estágio: ${this.level.stageNum}\nTempo: ${Math.round(this.stageTime)}s\nItens coletados: ${this.player.inventory.length}`;
      $('btn-end-primary').textContent = t(this.settings.language, 'retry');
      $('btn-end-primary').onclick = () => this.startStage(this.level.stageNum, { multiplayer: this.inMultiplayer });
      this.openModal('modal-end');
    }
  }

  completeStage() {
    this.mode = 'paused';
    if (document.pointerLockElement) document.exitPointerLock?.();
    this.audio.playVictory();
    const stageNum = this.level.stageNum;
    const elapsedSeconds = Math.max(0.1, Number(this.stageTime.toFixed(2)));
    const achs = storage.completeStage(stageNum, this.stageTime, this.player.damageTaken);
    const isFinal = stageNum === 8;
    const playerName = $('mp-name')?.value?.trim() || getSavedPlayerName() || 'Millon';
    const curDiff = this.level.difficulty || this.settings.difficulty || 'medium';
    submitSharedScore({ name: playerName, stageNum, timeSeconds: elapsedSeconds, difficulty: curDiff === 'medium' ? 'normal' : curDiff })
      .then((res) => {
        if (res.ok && res.accepted) {
          this.toast('Recorde salvo no placar!');
          refreshLeaderboard();
        }
      })
      .catch(() => {});

    if (isFinal) {
      this.startEpilogue(() => {
        $('end-title').textContent = t(this.settings.language, 'victory');
        $('end-subtitle').textContent = 'Kevillyn & Millon escaparam do Setor Zero!';
        $('end-stats').textContent = `Tempo: ${Math.floor(this.stageTime / 60)}m ${Math.floor(this.stageTime % 60)}s\nDano sofrido: ${Math.round(this.player.damageTaken)}\nNovas conquistas: ${achs.length}`;
        $('btn-end-primary').textContent = 'JOGAR SETOR INFINITO';
        $('btn-end-primary').onclick = () => this.startStage(9);
        this.openModal('modal-end');
      });
      return;
    }

    $('end-title').textContent = t(this.settings.language, 'stageComplete');
    $('end-subtitle').textContent = this.level.info.title;
    $('end-stats').textContent = `Tempo: ${Math.floor(this.stageTime / 60)}m ${Math.floor(this.stageTime % 60)}s\nDano sofrido: ${Math.round(this.player.damageTaken)}\nNovas conquistas: ${achs.length}`;
    const nextStage = stageNum < 9 ? stageNum + 1 : 9;
    $('btn-end-primary').textContent = stageNum === 9 ? 'DESCER NOVAMENTE' : t(this.settings.language, 'nextStage');
    $('btn-end-primary').onclick = () => this.enterStageWithStory(nextStage);
    this.openModal('modal-end');
  }

  // ---------- INTERACTION ----------
  updateInteractPrompt() {
    this.activeTarget = null;
    const p = this.player.pos;
    let bestD = 3.0;

    for (const pk of this.level.pickups) {
      if (pk.collected || !pk.mesh.visible) continue;
      const d = Math.hypot(p.x - pk.pos.x, p.z - pk.pos.z);
      if (d < bestD) { bestD = d; this.activeTarget = { type: 'pickup', obj: pk, label: `[E] Pegar ${pk.name}` }; }
    }
    for (const sw of this.level.interactables) {
      if (sw.activated) continue;
      const d = Math.hypot(p.x - sw.pos.x, p.z - sw.pos.z);
      if (d < 3.1 && d < bestD) {
        bestD = d;
        if (sw.type === 'chest') {
          this.activeTarget = { type: 'chest', obj: sw, label: `[E] Abrir ${sw.label}` };
        } else {
          this.activeTarget = { type: 'switch', obj: sw, label: `[E] Ativar ${sw.label}` };
        }
      }
    }
    for (const dr of this.level.doors) {
      const d = Math.hypot(p.x - dr.pos.x, p.z - dr.pos.z);
      if (d < 3.2 && d < bestD) {
        bestD = d;
        const lbl = dr.locked ? `[E] Destrancar ${dr.label}` : `[E] ${dr.open ? 'Fechar' : 'Abrir'} ${dr.label}`;
        this.activeTarget = { type: 'door', obj: dr, label: lbl };
      }
    }

    const el = $('hud-interact-prompt');
    if (this.activeTarget) {
      el.textContent = this.activeTarget.label;
      el.classList.remove('hidden');
    } else {
      el.classList.add('hidden');
    }
  }

  collectPickup(obj, { broadcast = true, openDocument = true } = {}) {
    if (!obj || obj.collected) return false;
    obj.collected = true;
    obj.mesh.visible = false;
    this.audio.playPickup();
    this.playerAvatar?.triggerAction('pickup');
    storage.bumpStat('itemsCollected', 1);

    if (obj.kind === 'battery') {
      this.player.battery = Math.min(100, this.player.battery + 55);
      this.toast('Pilha instalada: +55% de bateria!');
    } else if (obj.kind === 'medkit') {
      this.player.hp = Math.min(100, this.player.hp + 45);
      this.player.sanity = Math.min(100, this.player.sanity + 20);
      this.toast('Kit médico usado: +45 Saúde, +20 Sanidade.');
    } else {
      if (!this.player.inventory.some(item => item.id === obj.id)) {
        this.player.inventory.push({ id: obj.id, kind: obj.kind, name: obj.name, desc: obj.desc, docBody: obj.docBody });
      }
      storage.unlockItem(obj.id);
      this.toast(`Coletado: ${obj.name}`);
      if (obj.kind === 'key') {
        this.level.keysCollected = this.player.inventory.filter(i => i.kind === 'key').length;
        const react = getPartnerReaction(storage.getAvatar().gender, 'key');
        if (react) this.showSubtitle(react);
      } else if (obj.kind === 'code') {
        this.level.codesCollected = this.player.inventory.filter(i => i.kind === 'code').length;
        if (obj.codeIndex >= 1 && obj.codeIndex <= 5) {
          this.level.collectedCodeDigits[obj.codeIndex - 1] = String(obj.digit);
        }
        const react = getPartnerReaction(storage.getAvatar().gender, 'code');
        if (react) this.showSubtitle(react);
      } else if (obj.kind === 'doc') {
        storage.bumpStat('docsRead', 1);
        if (obj.doc) storage.saveDoc(obj.doc);
        if (openDocument) this.openInventory(obj.id, 'docs');
      }
    }

    if (broadcast && this.inMultiplayer) this.mp.sendWorldEvent('pickup', { id: obj.id });
    this.updateObjectivesHUD();
    this.updateQuickInvHUD();
    return true;
  }

  interact() {
    if (this.mode !== 'play' || !this.activeTarget) return;
    const { type, obj } = this.activeTarget;

    if (type === 'pickup') {
      this.collectPickup(obj);
    } else if (type === 'chest') {
      obj.activated = true;
      obj.open = true;
      obj.targetAngle = -Math.PI * 0.62;
      if (obj.innerLight) obj.innerLight.intensity = 1.6;
      this.audio.playDoorCreak(false);
      const inner = this.level.pickups.find(p => p.inChestId === obj.id);
      if (inner && !inner.collected) {
        inner.mesh.visible = true;
        this.toast(`Baú aberto! ${inner.name} encontrado.`);
      } else {
        this.toast('Baú aberto.');
      }
      if (this.inMultiplayer) this.mp.sendWorldEvent('chest', { id: obj.id });
    } else if (type === 'switch') {
      obj.activated = true;
      obj.doorOpen = true;
      obj.ledMat.color.set('#10b981');
      obj.ledMat.emissive.set('#10b981');
      obj.pt.color.set('#10b981');
      obj.lever.rotation.x = -0.55;
      if (obj.breakerToggles) obj.breakerToggles.forEach(b => { b.rotation.x = -0.52; });
      this.level.powerOn = true;
      this.audio.playAlarm();
      this.toast(`${obj.label} ativado! Energia restaurada.`);
      this.showSubtitle('Alarme distante ressoa pelos corredores...');
      // Stage 3 dramatic climax: alerts entities!
      for (const e of this.entities) e.alertAt(obj.pos);
      if (this.inMultiplayer) this.mp.sendWorldEvent('switch', { id: obj.id });
      this.updateObjectivesHUD();
    } else if (type === 'door') {
      this.tryToggleDoor(obj);
    }
  }

  tryToggleDoor(dr) {
    if (!dr.locked) {
      dr.open = !dr.open;
      dr.targetAngle = dr.open ? Math.PI * 0.56 : 0;
      this.level.grid[dr.gz][dr.gx] = dr.open ? 0 : 1;
      this.audio.playDoorCreak(false);
      this.playerAvatar?.triggerAction('openDoor');
      storage.bumpStat('doorsOpened', 1);
      if (this.inMultiplayer) this.mp.sendWorldEvent('door', { id: dr.id, open: dr.open, locked: false });
      return;
    }

    if (dr.requiresPower && !this.level.powerOn) {
      this.audio.playDoorCreak(true);
      this.toast('Sem energia! Ative o disjuntor/painel principal primeiro.');
      return;
    }

    if (dr.requiresKeys) {
      const kCount = this.player.inventory.filter(i => i.kind === 'key').length;
      if (kCount < dr.requiresKeys) {
        this.audio.playDoorCreak(true);
        this.toast(`Trancada! Chaves encontradas: ${kCount}/${dr.requiresKeys}.`);
        return;
      }
    }

    if (dr.requiresItem && !this.player.inventory.some(i => i.id === dr.requiresItem)) {
      this.audio.playDoorCreak(true);
      this.toast('Trancada! Falta um item necessário.');
      return;
    }

    if (dr.requiresCode) {
      const codeCount = this.player.inventory.filter(i => i.kind === 'code').length;
      if (codeCount < 5) {
        this.audio.playDoorCreak(true);
        this.toast(`Faltam fragmentos de código (${codeCount}/5).`);
        return;
      }
      this.activeKeypadDoor = dr;
      this.keypadEntry = '';
      $('keypad-display').textContent = '-----';
      if (document.pointerLockElement) document.exitPointerLock?.();
      this.openModal('modal-keypad');
      return;
    }

    // Unlock with item!
    dr.locked = false;
    dr.open = true;
    dr.targetAngle = Math.PI * 0.56;
    this.level.grid[dr.gz][dr.gx] = 0;
    this.audio.playDoorCreak(false);
    this.playerAvatar?.triggerAction('useKey');
    this.toast(`${dr.label} destrancada!`);
    if (this.inMultiplayer) this.mp.sendWorldEvent('door', { id: dr.id, open: true, locked: false });
  }

  triggerFlashBurst() {
    if (this.mode !== 'play') return;
    if (this.player.burstCooldown > 0 || this.player.battery < 14) {
      this.audio.playUI('error');
      return;
    }
    this.player.burstCooldown = 5.5;
    this.player.battery = Math.max(0, this.player.battery - 14);
    this.audio.playFlashBurst();
    this.postfx.triggerGlitch(0.4);
    if (this.flashlight) this.flashlight.intensity = 95;

    const fwd = new THREE.Vector3(-Math.sin(this.player.yaw), 0, -Math.cos(this.player.yaw));
    let hit = false;
    for (const ent of this.entities) {
      const to = ent.root.position.clone().sub(this.player.pos);
      const dist = Math.hypot(to.x, to.z);
      if (dist < 11) {
        to.y = 0; to.normalize();
        if (to.dot(fwd) > 0.55) {
          ent.stun(3.4);
          storage.bumpStat('entitiesStunned', 1);
          hit = true;
        }
      }
    }
    this.toast(hit ? 'Entidade atordoada pelo pulso de luz!' : 'Pulso de luz disparado.');
  }

  updateObjectivesHUD() {
    if (!this.level) return;
    const inv = this.player.inventory;
    const keyCount = inv.filter(i => i.kind === 'key').length;
    const codeCount = inv.filter(i => i.kind === 'code').length;
    const codeStr = (this.level.collectedCodeDigits || ['_','_','_','_','_']).join('');
    for (const o of this.level.objectives) {
      if (o.id === 'obj_keys') {
        o.text = `Chaves: ${keyCount}/5`;
        o.done = keyCount >= 5;
      }
      if (o.id === 'obj_codes') {
        o.text = `Códigos: ${codeCount}/5 (${codeStr})`;
        o.done = codeCount >= 5;
      }
      if (o.id === 'obj_power') o.done = this.level.powerOn;
      if (o.id === 'obj_exit') o.done = this.level.doors.some(d => d.isExit && !d.locked);
    }
    $('hud-objectives').innerHTML = this.level.objectives
      .map(o => `<div class="hud-obj ${o.done ? 'done' : ''}">${o.done ? UI_SVGS.check : UI_SVGS.circle}<span>${o.text}</span></div>`)
      .join('');
  }

  updateQuickInvHUD() {
    const iconFor = (k) => k === 'key' ? UI_SVGS.key : k === 'code' ? UI_SVGS.code : k === 'doc' ? UI_SVGS.doc : UI_SVGS.flashlight;
    const flashActive = this.player.flashlightOn && this.player.battery > 0;
    $('hud-quick-inv').innerHTML = this.player.inventory.slice(0, 6)
      .map(it => `<div class="q-slot${it.id === 'flashlight' && flashActive ? ' flash-on' : ''}" title="${it.name}">${iconFor(it.kind)}</div>`)
      .join('');
  }

  openInventory(selectId = null, tab = null) {
    if (document.pointerLockElement) document.exitPointerLock?.();
    this.activeInvTab = tab || this.activeInvTab || 'items';
    document.querySelectorAll('[data-inv-tab]').forEach(b => b.classList.toggle('active', b.dataset.invTab === this.activeInvTab));
    const list = $('inv-items-list');
    const detail = $('inv-detail');
    list.innerHTML = '';
    const source = this.activeInvTab === 'docs'
      ? storage.getDocs().map(d => ({ id: d.id, name: d.title, desc: d.stage ? `Estágio ${d.stage}` : '', docBody: d.body }))
      : this.player.inventory;
    if (!source.length) {
      detail.textContent = this.activeInvTab === 'docs' ? 'Nenhum arquivo coletado ainda.' : 'Inventário vazio.';
    }
    for (const it of source) {
      const btn = document.createElement('button');
      btn.className = 'inv-item' + (it.id === selectId ? ' active' : '');
      btn.textContent = it.name;
      btn.onclick = () => {
        list.querySelectorAll('.inv-item').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        detail.textContent = `${it.name}\n\n${it.desc || ''}${it.docBody ? '\n\n────────────\n' + it.docBody : ''}`;
      };
      list.appendChild(btn);
      if (it.id === selectId) btn.click();
    }
    this.openModal('modal-inv');
  }

  toast(msg) {
    const div = document.createElement('div');
    div.className = 'toast';
    div.textContent = msg;
    $('hud-toasts').appendChild(div);
    setTimeout(() => div.remove(), 3600);
  }

  showSubtitle(msg) {
    const el = $('hud-subtitle');
    if (el) { el.textContent = ''; el.classList.add('hidden'); }
    this.subtitleTimer = 0;
  }

  // ---------- CUSTOMIZER UI ----------
  renderCustomizerTab(tab) {
    this.custTab = tab;
    document.querySelectorAll('[data-ctab]').forEach(b => b.classList.toggle('active', b.dataset.ctab === tab));
    const box = $('cust-content');
    box.innerHTML = '';

    const addChips = (label, options, key) => {
      const g = document.createElement('div');
      g.className = 'cust-group';
      g.innerHTML = `<label>${label}</label><div class="chip-row"></div>`;
      const row = g.querySelector('.chip-row');
      options.forEach(opt => {
        const val = typeof opt === 'object' ? opt.id : opt;
        const txt = typeof opt === 'object' ? opt.label : opt;
        const c = document.createElement('button');
        c.className = 'chip' + (this.avatarCfg[key] === val ? ' active' : '');
        c.textContent = txt;
        c.onclick = () => {
          this.avatarCfg[key] = val;
          this.custAvatar.setConfig(this.avatarCfg);
          this.audio.playUI('click');
          this.renderCustomizerTab(tab);
        };
        row.appendChild(c);
      });
      box.appendChild(g);
    };

    const addSwatches = (label, colors, key) => {
      const g = document.createElement('div');
      g.className = 'cust-group';
      const curHex = (this.avatarCfg[key] || '#ffffff').toLowerCase();
      g.innerHTML = `<label>${label}</label><div class="swatch-row"></div><div class="color-picker-wrap"><input type="color" class="color-picker-input" value="${curHex}" aria-label="${label}"><span class="color-picker-hex">${curHex.toUpperCase()}</span></div>`;
      const row = g.querySelector('.swatch-row');
      const picker = g.querySelector('.color-picker-input');
      const hexTxt = g.querySelector('.color-picker-hex');
      picker.oninput = (ev) => {
        const hex = ev.target.value;
        this.avatarCfg[key] = hex;
        hexTxt.textContent = hex.toUpperCase();
        row.querySelectorAll('.swatch').forEach(b => b.classList.remove('active'));
        this.custAvatar.setConfig(this.avatarCfg);
      };
      colors.forEach(col => {
        const hex = typeof col === 'object' ? col.id : col;
        const s = document.createElement('button');
        s.className = 'swatch' + (this.avatarCfg[key] === hex ? ' active' : '');
        s.style.background = hex;
        s.title = col.label || hex;
        s.onclick = () => {
          this.avatarCfg[key] = hex;
          this.custAvatar.setConfig(this.avatarCfg);
          this.audio.playUI('click');
          this.renderCustomizerTab(tab);
        };
        row.appendChild(s);
      });
      box.appendChild(g);
    };

    if (tab === 'body') {
      const charGroup = document.createElement('div');
      charGroup.className = 'cust-group';
      charGroup.innerHTML = `<label>Personagem</label><div class="chip-row"></div>`;
      const charRow = charGroup.querySelector('.chip-row');
      const curChar = this.avatarCfg.model === 'female' || this.avatarCfg.gender === 'female' ? 'female' : 'male';
      [{ id: 'male', label: 'Millon' }, { id: 'female', label: 'Kevillyn' }].forEach(opt => {
        const c = document.createElement('button');
        c.className = 'chip' + (curChar === opt.id ? ' active' : '');
        c.textContent = opt.label;
        c.onclick = () => {
          this.avatarCfg.model = opt.id;
          this.avatarCfg.gender = opt.id;
          this.custAvatar.setConfig(this.avatarCfg);
          this.audio.playUI('click');
          this.renderCustomizerTab(tab);
        };
        charRow.appendChild(c);
      });
      box.appendChild(charGroup);
      addChips('Rosto', AVATAR_OPTIONS.facePresets, 'facePreset');
      addSwatches('Pele / Rosto', AVATAR_OPTIONS.skinTones, 'skinTone');
      addSwatches('Olhos', AVATAR_OPTIONS.eyeColors, 'eyeColor');
      addSwatches('Blusa / Camiseta', AVATAR_OPTIONS.clothingColors, 'shirtColor');
      addSwatches('Short / Calça', AVATAR_OPTIONS.clothingColors, 'pantsColor');
      addSwatches('Sapato / Tênis', AVATAR_OPTIONS.clothingColors, 'shoesColor');
    } else {
      addChips('Penteado', AVATAR_OPTIONS.hairStyles, 'hairStyle');
      addSwatches('Cor do Cabelo', AVATAR_OPTIONS.hairColors, 'hairColor');
    }
  }

  // ---------- BIND UI ----------
  bindUI() {
    $('btn-enter').onclick = () => { this.audio.ensureAmbienceRunning(); this.startStreetPrologue(() => this.startLoadingToMenu()); };
    $('btn-reenter').onclick = () => this.enterMenu();

    $('btn-play').onclick = () => {
      this.renderStageCards();
      this.openModal('modal-stages');
    };
    $('btn-mp').onclick = () => this.openModal('modal-mp');
    $('btn-customize').onclick = () => this.enterCustomizer();
    $('btn-settings').onclick = () => {
      this.applySettingsToDOM();
      this.openModal('modal-settings');
    };
    $('btn-credits').onclick = () => {
      this.renderInfoTabs();
      this.openModal('modal-credits');
    };
    $('btn-exit').onclick = () => {
      this.mode = 'exit';
      this.audio.stopAmbience();
      this.showScreen('screen-exit');
    };

    document.querySelectorAll('[data-close]').forEach(btn => {
      btn.onclick = () => this.closeModal(btn.dataset.close);
    });

    // Customizer controls
    document.querySelectorAll('[data-ctab]').forEach(b => {
      b.onclick = () => this.renderCustomizerTab(b.dataset.ctab);
    });
    $('btn-cust-back').onclick = () => this.enterMenu();
    $('btn-cust-save').onclick = () => {
      storage.saveAvatar(this.avatarCfg);
      this.audio.playUI('confirm');
      this.toast('Personagem salvo!');
      this.enterMenu();
    };
    $('btn-cust-random').onclick = () => {
      const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
      const keepAcc = this.avatarCfg.accessory || 'backpack';
      const chosenChar = pick(['male', 'female']);
      this.avatarCfg = {
        model: chosenChar,
        gender: chosenChar,
        facePreset: pick(AVATAR_OPTIONS.facePresets).id,
        skinTone: pick(AVATAR_OPTIONS.skinTones).id,
        hairStyle: pick(AVATAR_OPTIONS.hairStyles).id,
        hairColor: pick(AVATAR_OPTIONS.hairColors).id,
        eyeColor: pick(AVATAR_OPTIONS.eyeColors).id,
        shirtStyle: pick(AVATAR_OPTIONS.shirtStyles).id,
        shirtColor: pick(AVATAR_OPTIONS.clothingColors),
        jacketStyle: pick(AVATAR_OPTIONS.jacketStyles).id,
        jacketColor: pick(AVATAR_OPTIONS.clothingColors),
        pantsStyle: pick(AVATAR_OPTIONS.pantsStyles).id,
        pantsColor: pick(AVATAR_OPTIONS.clothingColors),
        shoesStyle: pick(AVATAR_OPTIONS.shoesStyles).id,
        shoesColor: pick(AVATAR_OPTIONS.clothingColors),
        accessory: keepAcc
      };
      this.custAvatar.setConfig(this.avatarCfg);
      this.renderCustomizerTab(this.custTab);
    };

    // Info tabs
    document.querySelectorAll('[data-info-tab]').forEach(b => {
      b.onclick = () => {
        document.querySelectorAll('[data-info-tab]').forEach(x => x.classList.toggle('active', x === b));
        $('info-credits-body').classList.toggle('hidden', b.dataset.infoTab !== 'credits');
        $('info-achievements-body').classList.toggle('hidden', b.dataset.infoTab !== 'achievements');
        $('info-stats-body').classList.toggle('hidden', b.dataset.infoTab !== 'stats');
      };
    });

    // Settings live listeners
    const bindRange = (id, labelId, fmt) => {
      $(id).oninput = (e) => { $(labelId).textContent = fmt(e.target.value); };
    };
    bindRange('set-sens', 'val-sens', v => Number(v).toFixed(1));
    bindRange('set-master', 'val-master', v => `${Math.round(v * 100)}%`);
    bindRange('set-sfx', 'val-sfx', v => `${Math.round(v * 100)}%`);
    bindRange('set-music', 'val-music', v => `${Math.round(v * 100)}%`);
    bindRange('set-fov', 'val-fov', v => `${v}°`);
    bindRange('set-sharpen', 'val-sharpen', v => Number(v).toFixed(2));
    bindRange('set-bloom', 'val-bloom', v => Number(v).toFixed(2));
    bindRange('set-visual-contrast', 'val-visual-contrast', v => Number(v).toFixed(2));
    bindRange('set-grain', 'val-grain', v => Number(v).toFixed(2));
    bindRange('set-vignette', 'val-vignette', v => Number(v).toFixed(2));
    bindRange('set-tone-exposure', 'val-tone-exposure', v => Number(v).toFixed(2));

    const setDifficulty = (diff) => {
      const clean = (diff === 'easy' || diff === 'insane') ? diff : 'medium';
      this.settings = storage.updateSettings({ difficulty: clean });
      if ($('stage-diff-select')) $('stage-diff-select').value = clean;
      if ($('set-difficulty')) $('set-difficulty').value = clean;
      this.syncDifficultyUI();
    };
    document.querySelectorAll('.diff-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        this.audio.playUI('click');
        setDifficulty(btn.dataset.diff);
      });
    });
    $('stage-diff-select')?.addEventListener('change', (e) => setDifficulty(e.target.value));

    $('btn-settings-save').onclick = () => {
      const previousDynamicMode = this.settings.dynamicResolution || 'off';
      const chosenLang = $('set-lang').value;
      const isAutoLang = chosenLang === 'auto';
      this.settings = storage.updateSettings({
        difficulty: $('set-difficulty')?.value || this.settings.difficulty || 'medium',
        quality: $('set-quality').value,
        resolutionScale: Number($('set-res').value),
        dynamicResolution: $('set-dyn-res').value,
        sharpen: Number($('set-sharpen').value),
        bloom: Number($('set-bloom').value),
        visualContrast: Number($('set-visual-contrast').value),
        grain: Number($('set-grain').value),
        vignette: Number($('set-vignette').value),
        toneMappingExposure: Number($('set-tone-exposure').value),
        language: isAutoLang ? detectDeviceLanguage() : chosenLang,
        languageManual: !isAutoLang,
        cameraMode: $('set-cam').value,
        touchControls: $('set-touch').value,
        sensitivity: Number($('set-sens').value),
        masterVolume: Number($('set-master').value),
        sfxVolume: Number($('set-sfx').value),
        musicVolume: Number($('set-music').value),
        fov: Number($('set-fov').value),
        invertY: $('set-invert').checked,
        reduceShake: $('set-shake').checked,
        highContrastHUD: $('set-contrast').checked,
        subtitles: $('set-subs').checked,
        micEnabled: $('set-mic') ? $('set-mic').checked : this.settings.micEnabled,
        pushToTalk: $('set-ptt') ? $('set-ptt').checked : this.settings.pushToTalk,
        hideTensionFx: $('set-hide-fx') ? $('set-hide-fx').checked : true
      });
      if (this.settings.micEnabled && !this.micActive) this.enablePlayerMic(true);
      if (!this.settings.micEnabled && this.micActive) this.disablePlayerMic();
      this.audio.setVolumes({ master: this.settings.masterVolume, sfx: this.settings.sfxVolume, music: this.settings.musicVolume });
      this.postfx.setQuality(this.settings.quality);
      this.applyVisualOptions();
      this.renderer.toneMappingExposure = this.settings.toneMappingExposure;
      this.renderer.shadowMap.enabled = this.settings.quality === 'high' || this.settings.quality === 'ultra';
      if (previousDynamicMode !== this.settings.dynamicResolution) {
        this.dynamicScale = this.isMobileViewport() ? 0.82 : 1;
        this.frameTimeAvgMs = 0;
        this.frameTimeSamples = 0;
        this.lastDynamicCheck = 0;
        this.slowFrameDuration = 0;
        this.fastFrameDuration = 0;
      }
      this.resize();
      this.applyLanguage();
      this.syncDifficultyUI();
      this.updateTouchVisibility();
      this.closeModal('modal-settings');
    };

    $('btn-reset-save').onclick = () => {
      storage.resetAll();
      this.settings = storage.getSettings();
      this.avatarCfg = { ...storage.getAvatar() };
      this.dynamicScale = this.isMobileViewport() ? 0.82 : 1;
      this.postfx.setQuality(this.settings.quality);
      this.applyVisualOptions();
      this.renderer.toneMappingExposure = this.settings.toneMappingExposure;
      this.resize();
      this.applySettingsToDOM();
      this.applyLanguage();
      this.toast('Salvamento apagado.');
    };

    // Pause / HUD buttons
    $('btn-hud-flash')?.addEventListener('click', () => { this.audio.ensureAmbienceRunning(); this.toggleFlashlight(); });
    $('btn-hud-cam').onclick = () => this.toggleCamera();
    $('btn-hud-orbit')?.addEventListener('click', () => this.toggleOrbit360());
    $('btn-hud-mic')?.addEventListener('click', () => { this.audio.ensureAmbienceRunning(); this.toggleMic(); });
    $('btn-hud-whistle')?.addEventListener('click', () => { this.audio.ensureAmbienceRunning(); this.triggerWhistle(); });
    $('btn-replay-prologue')?.addEventListener('click', () => this.startStreetPrologue(() => this.startPrologue(() => { this.showScreen('screen-menu'); this.mode = 'menu'; this.openModal('modal-stages'); })));
    $('btn-prologue-skip')?.addEventListener('click', () => this.finishPrologue());
    $('btn-prologue-audio')?.addEventListener('click', () => this.togglePrologueAudio());
    $('btn-chapter-skip')?.addEventListener('click', () => this.finishChapterCard());
    $('btn-epilogue-next')?.addEventListener('click', () => this.advanceEpilogue());
    document.querySelectorAll('[data-inv-tab]').forEach(b => {
      b.onclick = () => this.openInventory(null, b.dataset.invTab);
    });
    $('btn-hud-inv').onclick = () => this.openInventory();
    $('btn-hud-pause').onclick = () => this.togglePause();
    $('btn-pause-resume').onclick = () => this.togglePause(false);
    $('btn-pause-save').onclick = () => {
      storage.saveCheckpoint(this.level.stageNum, {
        x: this.player.pos.x, z: this.player.pos.z, yaw: this.player.yaw,
        hp: this.player.hp, sanity: this.player.sanity, battery: this.player.battery,
        stageTime: this.stageTime,
        seed: this.level.seed,
        powerOn: this.level.powerOn,
        openDoorIds: this.level.doors.filter(d => d.open).map(d => d.id),
        unlockedDoorIds: this.level.doors.filter(d => !d.locked).map(d => d.id),
        activeSwitchIds: this.level.interactables.filter(s => s.activated).map(s => s.id),
        inventory: this.player.inventory,
        collectedIds: this.level.pickups.filter(p => p.collected).map(p => p.id)
      });
      this.toast('Checkpoint salvo!');
    };
    $('btn-pause-settings').onclick = () => {
      this._returnToPause = true;
      this.closeModal('modal-pause');
      this.applySettingsToDOM();
      this.openModal('modal-settings');
    };
    $('btn-pause-restart').onclick = () => this.startStage(this.level.stageNum, { multiplayer: this.inMultiplayer });
    $('btn-pause-menu').onclick = () => this.enterMenu();
    $('btn-end-retry').onclick = () => this.startStage(this.level.stageNum, { multiplayer: this.inMultiplayer });
    $('btn-end-menu').onclick = () => this.enterMenu();

    // Keypad buttons
    document.querySelectorAll('[data-k]').forEach(btn => {
      btn.onclick = () => {
        const k = btn.dataset.k;
        this.audio.playUI('beep');
        if (k === 'C') {
          this.keypadEntry = '';
        } else if (k === 'OK') {
          if (this.keypadEntry === this.level.code) {
            this.audio.playUI('confirm');
            this.closeModal('modal-keypad');
            if (this.activeKeypadDoor) {
              this.activeKeypadDoor.locked = false;
              this.activeKeypadDoor.open = true;
              this.activeKeypadDoor.targetAngle = Math.PI * 0.56;
              this.level.grid[this.activeKeypadDoor.gz][this.activeKeypadDoor.gx] = 0;
              this.audio.playDoorCreak(false);
              this.toast('Código aceito! Porta destrancada!');
              if (this.inMultiplayer) this.mp.sendWorldEvent('door', { id: this.activeKeypadDoor.id, open: true, locked: false });
            }
          } else {
            this.audio.playUI('error');
            this.keypadEntry = '';
            this.toast('Código incorreto!');
          }
        } else if (this.keypadEntry.length < 5) {
          this.keypadEntry += k;
        }
        $('keypad-display').textContent = this.keypadEntry.padEnd(5, '-');
      };
    });

    // Touch buttons
    $('tbtn-interact').onclick = () => this.interact();
    $('tbtn-flash').onclick = () => { this.audio.ensureAmbienceRunning(); this.toggleFlashlight(); };
    $('tbtn-burst').onclick = () => this.triggerFlashBurst();
    $('tbtn-sprint').onclick = () => { this.touchSprint = !this.touchSprint; $('tbtn-sprint').classList.toggle('tbtn-red', this.touchSprint); };
    $('tbtn-crouch').onclick = () => { this.player.crouch = !this.player.crouch; $('tbtn-crouch').classList.toggle('tbtn-red', this.player.crouch); };
    $('tbtn-jump').onclick = () => this.tryJump();
    $('tbtn-whistle')?.addEventListener('click', () => { this.audio.ensureAmbienceRunning(); this.triggerWhistle(); });
    $('tbtn-mic')?.addEventListener('click', () => { this.audio.ensureAmbienceRunning(); this.toggleMic(); });
  }

  renderStageCards() {
    const prog = storage.data.progress;
    const lang = this.settings.language || 'pt-BR';
    const names = t(lang, 'stageNames');
    const ck = prog.checkpoint;
    if (ck) {
      $('checkpoint-banner').classList.remove('hidden');
      $('checkpoint-info').textContent = `${t(lang, 'stagePrefix')} ${ck.stageNum} • ${t(lang, 'health')} ${Math.round(ck.hp)}%`;
      $('btn-continue-save').onclick = () => this.startStage(ck.stageNum, { checkpoint: ck });
    } else {
      $('checkpoint-banner').classList.add('hidden');
    }
    this.syncDifficultyUI();

    $('stage-cards').innerHTML = '';
    for (const s of STAGE_INFO) {
      const unlocked = s.num <= prog.unlockedStage;
      const done = !!prog.completedStages[s.num];
      const best = prog.bestTimes[s.num] ? `${prog.bestTimes[s.num]}s` : '--';
      const pair = Array.isArray(names?.[s.num]) ? names[s.num] : null;
      const title = pair ? `${s.num} — ${pair[0]}` : s.title;
      const sub = pair ? pair[1] : s.sub;
      const card = document.createElement('div');
      card.className = 'stage-card' + (unlocked ? '' : ' locked');
      card.innerHTML = `
        <h3>${title}</h3>
        <p>${sub}</p>
        <div class="stage-meta">${done ? `${UI_SVGS.check}<span>${t(lang, 'done')}</span>` : unlocked ? `<span>${t(lang, 'unlocked')}</span>` : `${UI_SVGS.lock}<span>${t(lang, 'locked')}</span>`} • ${best}</div>
        <button class="btn-primary" ${unlocked ? '' : 'disabled'}>${unlocked ? t(lang, 'play') : t(lang, 'locked').toUpperCase()}</button>
      `;
      if (unlocked) card.querySelector('button').onclick = () => this.enterStageWithStory(s.num);
      $('stage-cards').appendChild(card);
    }
  }

  syncDifficultyUI() {
    const diff = this.settings.difficulty || 'medium';
    document.querySelectorAll('.diff-btn').forEach(b => b.classList.toggle('active', b.dataset.diff === diff));
    if ($('stage-diff-select')) $('stage-diff-select').value = diff;
    if ($('set-difficulty')) $('set-difficulty').value = diff;
    const descEl = $('stage-diff-desc');
    if (descEl) {
      const lang = this.settings.language || 'pt-BR';
      const map = {
        'pt-BR': {
          easy: 'Todas as lâmpadas ligadas — corredores claros e visíveis.',
          medium: 'Corredores escuros — cada lâmpada ilumina só o seu trecho.',
          insane: 'Escuridão total — exige lanterna para sobreviver.'
        },
        'en': {
          easy: 'All ceiling lights on — bright, clearly visible halls.',
          medium: 'Dark corridors — each lamp lights only its own spot.',
          insane: 'Near-total darkness — flashlight required to survive.'
        },
        'es': {
          easy: 'Todas las luces encendidas — pasillos claros y visibles.',
          medium: 'Pasillos oscuros — cada lámpara ilumina solo su tramo.',
          insane: 'Oscuridad total — necesitas la linterna para sobrevivir.'
        }
      };
      descEl.textContent = (map[lang] || map['pt-BR'])[diff] || '';
    }
  }

  renderInfoTabs() {
    $('info-achievements-body').innerHTML = ACHIEVEMENTS.map(a => {
      const u = !!storage.data.achievements[a.id];
      return `<div class="ach-card ${u ? 'unlocked' : ''}"><strong>${u ? UI_SVGS.trophy : UI_SVGS.lock}<span>${a.title}</span></strong><span>${a.desc}</span></div>`;
    }).join('');
    const st = storage.data.stats;
    $('info-stats-body').innerHTML = `<div class="credits-grid">
      <div><strong>Partidas Iniciadas</strong><span>${st.runsStarted}</span></div>
      <div><strong>Escapes</strong><span>${st.escapes}</span></div>
      <div><strong>Mortes</strong><span>${st.deaths}</span></div>
      <div><strong>Itens Coletados</strong><span>${st.itemsCollected}</span></div>
      <div><strong>Documentos Lidos</strong><span>${st.docsRead}</span></div>
      <div><strong>Entidades Atordoadas</strong><span>${st.entitiesStunned}</span></div>
      <div><strong>Portas Abertas</strong><span>${st.doorsOpened}</span></div>
      <div><strong>Distância Percorrida</strong><span>${Math.round(st.distanceWalked)} m</span></div>
    </div>`;
  }

  applySettingsToDOM() {
    const s = this.settings;
    if ($('set-difficulty')) $('set-difficulty').value = s.difficulty || 'medium';
    $('set-quality').value = s.quality;
    $('set-res').value = String(Number(s.resolutionScale || 1));
    $('set-dyn-res').value = s.dynamicResolution || 'off';
    $('set-lang').value = s.languageManual ? s.language : 'auto';
    $('set-cam').value = s.cameraMode;
    $('set-touch').value = s.touchControls;
    $('set-sens').value = s.sensitivity; $('val-sens').textContent = Number(s.sensitivity).toFixed(1);
    $('set-master').value = s.masterVolume; $('val-master').textContent = `${Math.round(s.masterVolume * 100)}%`;
    $('set-sfx').value = s.sfxVolume; $('val-sfx').textContent = `${Math.round(s.sfxVolume * 100)}%`;
    $('set-music').value = s.musicVolume; $('val-music').textContent = `${Math.round(s.musicVolume * 100)}%`;
    $('set-fov').value = s.fov; $('val-fov').textContent = `${s.fov}°`;
    $('set-sharpen').value = s.sharpen; $('val-sharpen').textContent = Number(s.sharpen).toFixed(2);
    $('set-bloom').value = s.bloom; $('val-bloom').textContent = Number(s.bloom).toFixed(2);
    $('set-visual-contrast').value = s.visualContrast; $('val-visual-contrast').textContent = Number(s.visualContrast).toFixed(2);
    $('set-grain').value = s.grain; $('val-grain').textContent = Number(s.grain).toFixed(2);
    $('set-vignette').value = s.vignette; $('val-vignette').textContent = Number(s.vignette).toFixed(2);
    $('set-tone-exposure').value = s.toneMappingExposure; $('val-tone-exposure').textContent = Number(s.toneMappingExposure).toFixed(2);
    $('set-invert').checked = !!s.invertY;
    $('set-shake').checked = !!s.reduceShake;
    $('set-contrast').checked = !!s.highContrastHUD;
    $('set-subs').checked = s.subtitles !== false;
    if ($('set-mic')) $('set-mic').checked = !!s.micEnabled;
    if ($('set-ptt')) $('set-ptt').checked = !!s.pushToTalk;
    if ($('set-hide-fx')) $('set-hide-fx').checked = s.hideTensionFx !== false;
    document.body.classList.toggle('high-contrast', !!s.highContrastHUD);
  }

  applyLanguage() {
    const l = this.settings.language;
    document.documentElement.lang = l;
    document.querySelectorAll('[data-i18n]').forEach(el => {
      const translated = t(l, el.dataset.i18n);
      if (typeof translated !== 'string') return;
      const value = el.querySelector('span');
      if (value && el.firstChild?.nodeType === Node.TEXT_NODE) el.firstChild.textContent = `${translated} `;
      else el.textContent = translated;
    });
    $('btn-play').textContent = t(l, 'play');
    $('btn-mp').textContent = t(l, 'multiplayer');
    $('btn-customize').textContent = t(l, 'customize');
    $('btn-settings').textContent = t(l, 'settings');
    $('btn-credits').textContent = t(l, 'credits');
    $('btn-exit').textContent = t(l, 'exit');
    const names = t(l, 'stageNames');
    if (names && typeof names === 'object') {
      for (const selId of ['mp-stage-select', 'pad-stage-select', 'leaderboard-stage-filter']) {
        const sel = $(selId);
        if (!sel) continue;
        Array.from(sel.options).forEach(opt => {
          const n = Number(opt.value);
          if (n >= 1 && n <= 9 && Array.isArray(names[n])) {
            opt.textContent = n === 9 ? names[n][0] : `${n} — ${names[n][0]}`;
          }
        });
      }
    }
    if ($('lbl-res')) $('lbl-res').textContent = l === 'en' ? 'Resolution Scale' : l === 'es' ? 'Escala de Resolución' : 'Escala de Resolução';
    if ($('lbl-set-mic')) $('lbl-set-mic').textContent = l === 'en' ? 'Microphone (voice & sound alert)' : l === 'es' ? 'Micrófono (voz y alerta de sonido)' : 'Microfone (voz e detecção de som)';
    if ($('btn-hud-flash')) $('btn-hud-flash').title = `${t(l, 'flashlight')} [F]`;
    if ($('btn-hud-mic')) $('btn-hud-mic').title = t(l, 'mic');
    if ($('btn-hud-whistle')) $('btn-hud-whistle').title = `${t(l, 'whistle')} [G]`;
    if ($('btn-hud-cam')) $('btn-hud-cam').title = `${t(l, 'camera')} [V]`;
    if ($('btn-hud-inv')) $('btn-hud-inv').title = `${t(l, 'inventory')} [Tab]`;
    if ($('btn-hud-pause')) $('btn-hud-pause').title = `${t(l, 'pause')} [Esc]`;
    if ($('prologue-audio-label')) $('prologue-audio-label').textContent = this.prologueMuted ? t(l, 'soundOn') : t(l, 'soundOff');
    this.applyPlatformClass();
    this.syncDifficultyUI();
  }

  // ---------- INPUTS ----------
  bindInputs() {
    window.addEventListener('keydown', (e) => {
      this.keys.add(e.code);
      if (this.mode === 'play') {
        if (e.code === 'KeyE') this.interact();
        if (e.code === 'KeyF') this.toggleFlashlight();
        if (e.code === 'KeyQ') this.triggerFlashBurst();
        if (e.code === 'KeyC' || e.code === 'ControlLeft') this.player.crouch = !this.player.crouch;
        if (e.code === 'Space') this.tryJump();
        if (e.code === 'KeyV') this.toggleCamera();
        if (e.code === 'KeyR') this.toggleOrbit360();
        if (e.code === 'KeyG') this.triggerWhistle();
        if (e.code === 'KeyT') this.pttHeld = true;
        if (e.code === 'Tab' || e.code === 'KeyI') { e.preventDefault(); this.openInventory(); }
        if (e.code === 'Escape' || e.code === 'KeyP') this.togglePause();
      } else if (this.mode === 'paused' && (e.code === 'Escape' || e.code === 'KeyP')) {
        if ($('modal-pause').classList.contains('open')) this.togglePause(false);
        else this.closeAllModals();
      } else if (this.mode === 'prologue' && (e.code === 'Escape' || e.code === 'Space' || e.code === 'Enter')) {
        e.preventDefault();
        this.finishPrologue();
      }
    });
    window.addEventListener('keyup', (e) => { this.keys.delete(e.code); if (e.code === 'KeyT') this.pttHeld = false; });

    // Pointer lock & drag-look fallback
    document.addEventListener('pointerlockchange', () => {
      this.pointerLocked = document.pointerLockElement === this.canvas;
      $('hud-pointer-hint').classList.toggle('hidden', this.pointerLocked || this.mode !== 'play' || this.isTouchActive());
    });

    // Unified pointer events on canvas: 360° customizer orbit (mouse + touch + pinch zoom) & desktop look
    this.canvas.addEventListener('pointerdown', (e) => {
      if (this.mode === 'customizer') {
        e.preventDefault();
        this.canvas.setPointerCapture?.(e.pointerId);
        this.custPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (this.custPointers.size === 2) {
          const [a, b] = Array.from(this.custPointers.values());
          this.custPinchDist = Math.hypot(a.x - b.x, a.y - b.y);
        }
        this.custDrag = true;
        this.lastPointer = { x: e.clientX, y: e.clientY };
      } else if (this.mode === 'play' && e.pointerType === 'mouse') {
        if (e.button === 2 && this.settings.cameraMode === 'third') {
          this.orbitDrag = true;
          this.lastPointer = { x: e.clientX, y: e.clientY };
        } else {
          this.draggingLook = true;
          this.lastPointer = { x: e.clientX, y: e.clientY };
          if (!this.orbit360 && !this.pointerLocked && this.canvas.requestPointerLock && !this.isTouchActive()) {
            try { this.canvas.requestPointerLock(); } catch {}
          }
        }
      }
    });
    this.canvas.addEventListener('contextmenu', (e) => {
      if (this.mode === 'play') e.preventDefault();
    });
    const endCustPointer = (e) => {
      this.custPointers.delete(e.pointerId);
      if (this.custPointers.size < 2) this.custPinchDist = 0;
      if (this.custPointers.size === 0) this.custDrag = false;
      else {
        const rem = Array.from(this.custPointers.values())[0];
        this.lastPointer = { x: rem.x, y: rem.y };
      }
      if (e.pointerType === 'mouse') {
        this.draggingLook = false;
        this.orbitDrag = false;
      }
    };
    this.canvas.addEventListener('pointerup', endCustPointer);
    this.canvas.addEventListener('pointercancel', endCustPointer);
    window.addEventListener('mouseup', () => {
      this.custDrag = false;
      this.draggingLook = false;
      this.orbitDrag = false;
    });
    this.canvas.addEventListener('pointermove', (e) => {
      if (this.mode !== 'customizer' || !this.custPointers.has(e.pointerId)) return;
      e.preventDefault();
      this.custPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.custPointers.size === 2) {
        const [a, b] = Array.from(this.custPointers.values());
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        if (this.custPinchDist > 0) {
          this.custDist = Math.max(1.75, Math.min(4.8, this.custDist - (dist - this.custPinchDist) * 0.008));
        }
        this.custPinchDist = dist;
        return;
      }
      const dx = e.clientX - this.lastPointer.x;
      const dy = e.clientY - this.lastPointer.y;
      this.custYaw -= dx * 0.011;
      this.custPitch = Math.max(-0.28, Math.min(0.68, this.custPitch + dy * 0.006));
      this.lastPointer = { x: e.clientX, y: e.clientY };
    });
    window.addEventListener('mousemove', (e) => {
      const sens = 0.0024 * (this.settings.sensitivity || 1);
      const inv = this.settings.invertY ? -1 : 1;
      if (this.mode === 'play' && (this.pointerLocked || this.draggingLook || this.orbitDrag)) {
        const dx = this.pointerLocked ? e.movementX : (e.clientX - this.lastPointer.x);
        const dy = this.pointerLocked ? e.movementY : (e.clientY - this.lastPointer.y);
        if (this.orbit360 || this.orbitDrag) {
          this.orbitYaw -= dx * sens * 1.45;
          this.orbitPitch = THREE.MathUtils.clamp(this.orbitPitch + dy * sens * inv, -0.35, 0.85);
        } else {
          this.player.yaw -= dx * sens;
          this.player.pitch = Math.max(-1.25, Math.min(1.25, this.player.pitch - dy * sens * inv));
        }
        this.lastPointer = { x: e.clientX, y: e.clientY };
      }
    });
    this.canvas.addEventListener('wheel', (e) => {
      if (this.mode === 'customizer') {
        this.custDist = Math.max(1.8, Math.min(4.6, this.custDist + e.deltaY * 0.0025));
      }
    }, { passive: true });

    // Mobile independent multi-touch joystick & camera look (tracked by touch.identifier)
    const joy = $('touch-joy-zone');
    const knob = $('touch-joy-knob');
    let joyOrigin = null;
    joy.addEventListener('touchstart', (e) => {
      if (this.joyTouchId !== null) return;
      const t0 = e.changedTouches[0];
      if (!t0) return;
      e.preventDefault();
      this.joyTouchId = t0.identifier;
      const r = joy.getBoundingClientRect();
      joyOrigin = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      this.updateJoy(t0, joyOrigin, knob);
    }, { passive: false });
    joy.addEventListener('touchmove', (e) => {
      if (this.joyTouchId === null || !joyOrigin) return;
      for (const tch of e.changedTouches) {
        if (tch.identifier === this.joyTouchId) {
          e.preventDefault();
          this.updateJoy(tch, joyOrigin, knob);
          break;
        }
      }
    }, { passive: false });
    const resetJoy = (e) => {
      for (const tch of e.changedTouches) {
        if (tch.identifier === this.joyTouchId) {
          this.joyTouchId = null;
          joyOrigin = null;
          this.touchMove = { x: 0, y: 0 };
          knob.style.transform = 'translate(0, 0)';
          break;
        }
      }
    };
    joy.addEventListener('touchend', resetJoy, { passive: true });
    joy.addEventListener('touchcancel', resetJoy, { passive: true });

    const lookZ = $('touch-look-zone');
    let lastTouch = null;
    lookZ.addEventListener('touchstart', (e) => {
      if (this.lookTouchId !== null) return;
      const t0 = e.changedTouches[0];
      if (!t0) return;
      e.preventDefault();
      this.lookTouchId = t0.identifier;
      lastTouch = { x: t0.clientX, y: t0.clientY };
    }, { passive: false });
    lookZ.addEventListener('touchmove', (e) => {
      if (this.lookTouchId === null || !lastTouch || this.mode !== 'play') return;
      for (const tch of e.changedTouches) {
        if (tch.identifier === this.lookTouchId) {
          e.preventDefault();
          const dx = tch.clientX - lastTouch.x;
          const dy = tch.clientY - lastTouch.y;
          lastTouch = { x: tch.clientX, y: tch.clientY };
          const s = 0.0052 * (this.settings.sensitivity || 1);
          const inv = this.settings.invertY ? -1 : 1;
          if (this.orbit360) this.orbitYaw -= dx * s;
          if (this.orbit360) {
            this.orbitYaw -= dx * s * 1.25;
            this.orbitPitch = THREE.MathUtils.clamp(this.orbitPitch + dy * s * inv, -0.35, 0.85);
          } else {
            this.player.yaw -= dx * s;
            this.player.pitch = Math.max(-1.2, Math.min(1.2, this.player.pitch - dy * s * inv));
          }
          break;
        }
      }
    }, { passive: false });
    const resetLook = (e) => {
      for (const tch of e.changedTouches) {
        if (tch.identifier === this.lookTouchId) {
          this.lookTouchId = null;
          lastTouch = null;
          break;
        }
      }
    };
    lookZ.addEventListener('touchend', resetLook, { passive: true });
    lookZ.addEventListener('touchcancel', resetLook, { passive: true });
  }

  updateJoy(touch, origin, knob) {
    const maxR = 40;
    let dx = touch.clientX - origin.x;
    let dy = touch.clientY - origin.y;
    const d = Math.hypot(dx, dy);
    if (d > maxR) { dx = (dx / d) * maxR; dy = (dy / d) * maxR; }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    this.touchMove = { x: dx / maxR, y: dy / maxR };
  }

  toggleFlashlight() {
    if (this.player.battery <= 0) { this.audio.playUI('error'); return; }
    this.player.flashlightOn = !this.player.flashlightOn;
    this.audio.playFlashlightClick(this.player.flashlightOn);
    this.syncFlashlightUI();
  }

  syncFlashlightUI() {
    const isOn = Boolean(this.player.flashlightOn && this.player.battery > 0);
    $('btn-hud-flash')?.classList.toggle('flash-on', isOn);
    $('tbtn-flash')?.classList.toggle('flash-on', isOn);
    this.updateQuickInvHUD();
  }

  toggleCamera() {
    this.settings.cameraMode = this.settings.cameraMode === 'first' ? 'third' : 'first';
    storage.updateSettings({ cameraMode: this.settings.cameraMode });
    if (this.settings.cameraMode !== 'third') {
      this.orbit360 = false;
      this.orbitYaw = 0;
      this.orbitPitch = 0.14;
      this.orbitDrag = false;
      $('btn-hud-orbit')?.classList.remove('orbit-on');
    }
    this.toast(this.settings.cameraMode === 'first' ? 'Câmera: Primeira Pessoa' : 'Câmera: Terceira Pessoa');
  }

  toggleOrbit360() {
    if (this.settings.cameraMode !== 'third') {
      this.settings.cameraMode = 'third';
      storage.updateSettings({ cameraMode: 'third' });
      this.orbit360 = true;
    } else {
      this.orbit360 = !this.orbit360;
    }
    if (!this.orbit360) {
      this.orbitYaw = 0;
      this.orbitPitch = 0.14;
    }
    $('btn-hud-orbit')?.classList.toggle('orbit-on', this.orbit360);
    if (this.orbit360 && document.pointerLockElement) document.exitPointerLock?.();
    this.toast(this.orbit360 ? 'Órbita 360° ativada — arraste para girar' : 'Órbita 360° desativada');
  }

  tryJump() {
    if (this.player.onGround) {
      this.player.onGround = false;
      this.player.velY = 6.2;
      this.player.crouch = false;
    }
  }

  togglePause(forceState) {
    const shouldPause = forceState !== undefined ? forceState : (this.mode === 'play');
    if (shouldPause) {
      this.mode = 'paused';
      if (document.pointerLockElement) document.exitPointerLock?.();
      this.openModal('modal-pause');
    } else {
      this.mode = 'play';
      this.closeAllModals();
    }
  }

  // ---------- STORY (KEVILLYN & MILLON) ----------
  enterStageWithStory(stageNum) {
    this.closeAllModals();
    const go = () => this.showChapterCard(stageNum, () => this.startStage(stageNum));
    if (stageNum === 1) {
      this.startPrologue(go);
    } else {
      go();
    }
  }

  startStreetPrologue(onDone) {
    this.clearLoadingTimers();
    this.closeAllModals();
    this.prologuePart = 1;
    this.prologueDuration = this.streetPrologueDuration || 25.1;
    this.prologueDoneCb = onDone || (() => this.enterMenu());
    const seq = ++this.prologueSeq;
    this.stopPrologueAudio();
    this.prologueTime = 0;
    this.prologueStaticPlayed = false;
    this.prologueCreakPlayed = false;
    this.prologueStepTimer = 0.22;
    this.prologueFear = 0.08;
    this.prologueDamageFlash = 0;
    this.prologueReady = false;
    this.mode = 'prologue';
    this.audio.stopAmbience();
    this.audio.init();

    const lang = this.settings.language || 'pt-BR';
    if ($('prologue-tag')) $('prologue-tag').textContent = lang === 'en' ? 'PART 1 • 03:11 AM' : lang === 'es' ? 'PARTE 1 • 03:11' : 'PARTE 1 • 03H11';
    if ($('prologue-title')) $('prologue-title').textContent = lang === 'en' ? 'THE SIGNAL ON THE STREET' : lang === 'es' ? 'LA SEÑAL EN LA CALLE' : 'O SINAL NA RUA';
    if ($('prologue-fade')) $('prologue-fade').style.opacity = '1';
    this.showScreen('screen-prologue');
    this.updatePrologueAudioBtn();
    this.updatePrologueHUD(0);

    this.ensureStreetPrologueScene().then(() => {
      if (seq !== this.prologueSeq || this.mode !== 'prologue' || this.prologuePart !== 1) return;
      if (this.streetKevillyn) {
        this.streetKevillyn.root.position.set(0.54, 0.14, 9.2);
        this.streetKevillyn.root.rotation.set(0, Math.PI, 0);
        this.streetKevillyn.setFlashlightVisible(true);
        this.streetKevillyn.setFlashlightOn(true);
        this.streetKevillyn.playClip('walk', 0);
      }
      if (this.streetMillon) {
        this.streetMillon.root.position.set(-0.56, 0.14, 9.55);
        this.streetMillon.root.rotation.set(0, Math.PI, 0);
        this.streetMillon.setFlashlightVisible(false);
        this.streetMillon.setRadioVisible(true);
        this.streetMillon.setRadioAlert(false, 0.55);
        this.streetMillon.playClip('walk', 0);
      }
      if (this.streetDoorL) this.streetDoorL.rotation.y = -0.52;
      if (this.streetDoorR) this.streetDoorR.rotation.y = 0.62;
      this.postfx.setSceneCamera(this.streetPrologueScene, this.streetPrologueCamera);
      this.postfx.setStageMood(0);
      this.prologueReady = true;
      this.startStreetPrologueAudioLoops();
    });
  }

  async ensureStreetPrologueScene() {
    if (this.streetPrologueScene) return;
    if (this.streetPrologueBuilding) {
      while (this.streetPrologueBuilding) {
        await new Promise((r) => setTimeout(r, 30));
      }
      return;
    }
    this.streetPrologueBuilding = true;
    try {
      await Promise.all([
        preloadAvatarModel('female'),
        preloadAvatarModel('male')
      ]);

      const scene = new THREE.Scene();
      scene.background = new THREE.Color('#101c36');
      scene.fog = new THREE.FogExp2('#13213e', 0.0135);
      scene.environmentIntensity = 0.52;
      const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 80);

      // Painted night sky dome (deep blue gradient + soft clouds + moon + stars)
      const skyCv = document.createElement('canvas');
      skyCv.width = 512; skyCv.height = 256;
      const sctx = skyCv.getContext('2d');
      const sg = sctx.createLinearGradient(0, 0, 0, 256);
      sg.addColorStop(0, '#071024');
      sg.addColorStop(0.45, '#122245');
      sg.addColorStop(0.78, '#1e325c');
      sg.addColorStop(1, '#26385a');
      sctx.fillStyle = sg;
      sctx.fillRect(0, 0, 512, 256);
      for (let i = 0; i < 120; i++) {
        const sx = (i * 73.1 + (i % 7) * 19) % 512;
        const sy = (i * 29.7) % 165;
        sctx.fillStyle = `rgba(225,238,255,${0.32 + (i % 5) * 0.13})`;
        sctx.fillRect(sx, sy, (i % 6 === 0) ? 2 : 1.2, (i % 6 === 0) ? 2 : 1.2);
      }
      // Soft wisps of night clouds
      for (let i = 0; i < 14; i++) {
        const cx = (i * 97) % 512, cy = 75 + (i % 5) * 22;
        const cg = sctx.createRadialGradient(cx, cy, 8, cx, cy, 68);
        cg.addColorStop(0, 'rgba(65,86,130,0.32)');
        cg.addColorStop(1, 'rgba(65,86,130,0)');
        sctx.fillStyle = cg;
        sctx.fillRect(cx - 72, cy - 26, 144, 52);
      }
      const skyTex = new THREE.CanvasTexture(skyCv);
      skyTex.colorSpace = THREE.SRGBColorSpace;
      const skyDome = new THREE.Mesh(
        new THREE.SphereGeometry(56, 24, 16),
        new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false })
      );
      scene.add(skyDome);
      // Glowing soft full moon above the street horizon
      const moonDisc = new THREE.Mesh(
        new THREE.SphereGeometry(1.55, 16, 12),
        new THREE.MeshBasicMaterial({ color: '#eef4ff', fog: false })
      );
      moonDisc.position.set(-10.5, 17.5, -36);
      scene.add(moonDisc);
      const haloCv = document.createElement('canvas');
      haloCv.width = 128; haloCv.height = 128;
      const hctx = haloCv.getContext('2d');
      const hg = hctx.createRadialGradient(64, 64, 14, 64, 64, 64);
      hg.addColorStop(0, 'rgba(210,228,255,0.52)');
      hg.addColorStop(0.45, 'rgba(148,185,245,0.18)');
      hg.addColorStop(1, 'rgba(120,160,235,0)');
      hctx.fillStyle = hg;
      hctx.fillRect(0, 0, 128, 128);
      const haloTex = new THREE.CanvasTexture(haloCv);
      haloTex.colorSpace = THREE.SRGBColorSpace;
      const moonHalo = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: haloTex, transparent: true, depthWrite: false, fog: false })
      );
      moonHalo.scale.set(9.2, 9.2, 1);
      moonHalo.position.set(-10.5, 17.5, -35.6);
      scene.add(moonHalo);

      // Wet asphalt road + sidewalks PBR
      const roadMat = this.tx.getConcreteFloor('#202630', 5, 16);
      roadMat.roughness = 0.44;
      roadMat.metalness = 0.16;
      const road = new THREE.Mesh(new THREE.PlaneGeometry(7.4, 48), roadMat);
      road.rotation.x = -Math.PI * 0.5;
      road.position.set(0, 0, -4);
      road.receiveShadow = true;
      scene.add(road);

      const stripeMat = new THREE.MeshStandardMaterial({ color: '#e5b842', roughness: 0.65, metalness: 0.05 });
      const whitePaint = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.72 });
      for (let z = 14; z >= -10; z -= 3.4) {
        const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 1.75), stripeMat);
        dash.rotation.x = -Math.PI * 0.5;
        dash.position.set(0, 0.012, z);
        scene.add(dash);
      }
      // Crosswalk near Setor Zero access
      for (let cx = -2.6; cx <= 2.61; cx += 0.86) {
        const bar = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 1.9), whitePaint);
        bar.rotation.x = -Math.PI * 0.5;
        bar.position.set(cx, 0.014, -5.2);
        scene.add(bar);
      }

      const sidewalkMat = this.tx.getConcreteFloor('#68707c', 3, 18);
      sidewalkMat.roughness = 0.74;
      const curbMat = this.tx.getConcreteFloor('#8b929d', 1, 18);
      for (const side of [-1, 1]) {
        const sw = new THREE.Mesh(new THREE.BoxGeometry(3.9, 0.14, 48), sidewalkMat);
        sw.position.set(side * 5.55, 0.07, -4);
        sw.receiveShadow = true;
        scene.add(sw);
        const curb = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.17, 48), curbMat);
        curb.position.set(side * 3.68, 0.085, -4);
        scene.add(curb);
        // Storm drains along curb
        for (const dz of [5.0, -3.2]) {
          const drain = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.02, 0.78), new THREE.MeshStandardMaterial({ color: '#1b2026', roughness: 0.55, metalness: 0.75 }));
          drain.position.set(side * 3.36, 0.015, dz);
          scene.add(drain);
        }
      }
      const walkway = new THREE.Mesh(new THREE.BoxGeometry(10.0, 0.14, 5.2), sidewalkMat);
      walkway.position.set(0, 0.07, -10.8);
      walkway.receiveShadow = true;
      scene.add(walkway);

      const metalMat = this.tx.getBrushedAluminumMaterial?.('#3a424d', 0.44, 0.78) || new THREE.MeshStandardMaterial({ color: '#3a424d', metalness: 0.78 });
      const darkSteel = this.tx.getDistressedMetal();
      const winFrameMat = new THREE.MeshStandardMaterial({ color: '#272c36', roughness: 0.62, metalness: 0.25 });
      const woodDoorMat = this.tx.getWoodMaterial('#613d26', 1, 1);

      // Load real CC0 3D street models (cars, motorcycle, houses/buildings, trees, street lamps)
      const streetLoader = new GLTFLoader();
      const loadStreetGLB = (file) => new Promise((resolve) => {
        streetLoader.load(`./${file}`, (gltf) => resolve(gltf.scene), undefined, () => resolve(null));
      });
      const [
        mSedanBlue, mSuvRed, mMotorcycle, mStreetLamp, mTreeElm,
        mTownhouse, mCafe, mShop, mHouseRed, mApt
      ] = await Promise.all([
        loadStreetGLB('car_sedan_blue.glb'),
        loadStreetGLB('car_suv_red.glb'),
        loadStreetGLB('motorcycle.glb'),
        loadStreetGLB('street_lamp.glb'),
        loadStreetGLB('tree_elm.glb'),
        loadStreetGLB('building_townhouse.glb'),
        loadStreetGLB('building_cafe.glb'),
        loadStreetGLB('building_shop.glb'),
        loadStreetGLB('building_house_red.glb'),
        loadStreetGLB('building_apt.glb')
      ]);

      const tuneStreetMaterials = (root, { envIntensity = 0.9, roughnessBias = 0, metalnessCap = 0.85, emissiveTint = null, emissiveInt = 0 } = {}) => {
        root.traverse((obj) => {
          if (!obj.isMesh) return;
          obj.castShadow = true;
          obj.receiveShadow = true;
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          const cloned = mats.map((m) => {
            if (!m) return m;
            const c = m.clone();
            if ('envMapIntensity' in c) c.envMapIntensity = envIntensity;
            if (typeof c.roughness === 'number') {
              c.roughness = THREE.MathUtils.clamp(c.roughness + roughnessBias, 0.08, 1.0);
            }
            if (typeof c.metalness === 'number') {
              c.metalness = Math.min(c.metalness, metalnessCap);
            }
            if (emissiveTint && 'emissive' in c) {
              c.emissive = new THREE.Color(emissiveTint);
              c.emissiveIntensity = emissiveInt;
            }
            return c;
          });
          obj.material = Array.isArray(obj.material) ? cloned : cloned[0];
        });
      };

      const placeStreetGLB = (template, {
        targetHeight = null,
        targetLength = null,
        groundY = 0,
        x = 0,
        z = 0,
        rotY = 0,
        alignFrontX = null, // align front face (+X if rotY > 0, -X if rotY < 0) to this X coordinate
        envIntensity = 0.85,
        roughnessBias = 0,
        metalnessCap = 0.85,
        emissiveTint = null,
        emissiveInt = 0
      } = {}) => {
        if (!template) return null;
        const clone = template.clone(true);
        tuneStreetMaterials(clone, { envIntensity, roughnessBias, metalnessCap, emissiveTint, emissiveInt });
        clone.rotation.set(0, rotY, 0);
        clone.updateMatrixWorld(true);
        let box = new THREE.Box3().setFromObject(clone);
        const sz = box.getSize(new THREE.Vector3());
        let s = 1;
        if (targetHeight && sz.y > 0.001) {
          s = targetHeight / sz.y;
        } else if (targetLength) {
          const maxHoriz = Math.max(sz.x, sz.z, 0.001);
          s = targetLength / maxHoriz;
        }
        clone.scale.setScalar(s);
        clone.updateMatrixWorld(true);
        box = new THREE.Box3().setFromObject(clone);
        const center = box.getCenter(new THREE.Vector3());
        let posX = x - center.x;
        if (alignFrontX !== null) {
          // For left side (x < 0, facing +X), max.x meets alignFrontX; for right side (facing -X), min.x meets alignFrontX
          posX = alignFrontX < 0 ? (alignFrontX - box.max.x) : (alignFrontX - box.min.x);
        }
        clone.position.set(posX, groundY - box.min.y, z - center.z);
        scene.add(clone);
        clone.updateMatrixWorld(true);
        return { obj: clone, box: new THREE.Box3().setFromObject(clone) };
      };

      // Real 3D houses & apartment/commercial buildings lining both sides of the street
      const buildingsL = [
        { model: mCafe,      z: 10.2, h: 6.4 },
        { model: mTownhouse, z: 4.9,  h: 7.4 },
        { model: mApt,       z: -0.7, h: 9.2 },
        { model: mShop,      z: -6.2, h: 6.8 },
        { model: mHouseRed,  z: -10.8, h: 5.5 }
      ];
      const buildingsR = [
        { model: mHouseRed,  z: 10.4, h: 5.4 },
        { model: mShop,      z: 4.8,  h: 6.6 },
        { model: mCafe,      z: -0.6, h: 6.5 },
        { model: mApt,       z: -6.1, h: 9.0 },
        { model: mTownhouse, z: -10.9, h: 7.2 }
      ];
      for (const spec of buildingsL) {
        placeStreetGLB(spec.model, {
          targetHeight: spec.h,
          groundY: 0.14,
          z: spec.z,
          rotY: Math.PI * 0.5,
          alignFrontX: -6.35,
          envIntensity: 0.72,
          roughnessBias: 0.04,
          metalnessCap: 0.35,
          emissiveTint: '#1f232c',
          emissiveInt: 0.08
        });
      }
      for (const spec of buildingsR) {
        placeStreetGLB(spec.model, {
          targetHeight: spec.h,
          groundY: 0.14,
          z: spec.z,
          rotY: -Math.PI * 0.5,
          alignFrontX: 6.35,
          envIntensity: 0.72,
          roughnessBias: 0.04,
          metalnessCap: 0.35,
          emissiveTint: '#1f232c',
          emissiveInt: 0.08
        });
      }

      // Real 3D street trees planted neatly along sidewalks with concrete soil curbs
      const planterMat = this.tx.getConcreteFloor('#6e737b', 1, 1);
      const soilMat = new THREE.MeshStandardMaterial({ color: '#3b2e22', roughness: 0.96 });
      for (const [tx, tz, th, rot] of [
        [-4.85, 8.4, 3.9, 0.4],
        [4.92,  2.8, 3.75, 1.9],
        [-4.85, -3.1, 3.85, 3.1],
        [4.92,  -7.8, 3.65, 4.5]
      ]) {
        const pot = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.18, 0.96), planterMat);
        pot.position.set(tx, 0.18, tz);
        const soil = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.19, 0.78), soilMat);
        soil.position.set(tx, 0.19, tz);
        scene.add(pot, soil);
        placeStreetGLB(mTreeElm, {
          targetHeight: th,
          groundY: 0.19,
          x: tx,
          z: tz,
          rotY: rot,
          envIntensity: 0.42,
          roughnessBias: 0.14,
          metalnessCap: 0.05
        });
      }

      // Real 3D parked vehicles (blue sedan + red SUV + matte-black naked street motorcycle)
      // Grounded flush on asphalt (y = 0) with realistic lengths and subtle headlight/taillight glow
      const sedanPlaced = placeStreetGLB(mSedanBlue, {
        targetLength: 4.35,
        groundY: 0.0,
        x: -2.42,
        z: 2.8,
        rotY: Math.PI, // parked facing forward (-Z) down the street
        envIntensity: 1.25,
        roughnessBias: -0.06,
        metalnessCap: 0.72
      });
      if (sedanPlaced) {
        const tailGlow = new THREE.PointLight('#ff3b30', 1.25, 3.2, 1.8);
        tailGlow.position.set(-2.42, 0.65, sedanPlaced.box.max.z + 0.12);
        scene.add(tailGlow);
      }

      const suvPlaced = placeStreetGLB(mSuvRed, {
        targetLength: 4.25,
        groundY: 0.0,
        x: 2.45,
        z: -1.8,
        rotY: 0, // parked facing back (+Z) toward camera so front fascia shines clearly
        envIntensity: 1.25,
        roughnessBias: -0.06,
        metalnessCap: 0.70
      });
      if (suvPlaced) {
        const headGlow = new THREE.PointLight('#fff1cc', 0.95, 3.2, 1.9);
        headGlow.position.set(2.45, 0.66, suvPlaced.box.max.z + 0.18);
        scene.add(headGlow);
      }

      placeStreetGLB(mMotorcycle, {
        targetLength: 2.08,
        groundY: 0.0,
        x: 2.86,
        z: 4.7,
        rotY: -0.58, // parked diagonally right beside curb, clear of the SUV behind it
        envIntensity: 1.15,
        roughnessBias: -0.04,
        metalnessCap: 0.80
      });

      // Urban furniture: park bench, red fire hydrant, trash bin, street sign
      const benchSeat = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.08, 1.6), woodDoorMat);
      benchSeat.position.set(4.55, 0.56, 7.6);
      const benchBack = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.44, 1.6), woodDoorMat);
      benchBack.position.set(4.78, 0.82, 7.6);
      scene.add(benchSeat, benchBack);
      for (const bz of [7.0, 8.2]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.44, 0.08), winFrameMat);
        leg.position.set(4.55, 0.34, bz);
        scene.add(leg);
      }
      const hydrantMat = new THREE.MeshStandardMaterial({ color: '#c82828', roughness: 0.42, metalness: 0.35 });
      const hydrant = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.58, 10), hydrantMat);
      hydrant.position.set(-4.05, 0.42, 4.4);
      const hyCap = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), hydrantMat);
      hyCap.position.set(-4.05, 0.72, 4.4);
      scene.add(hydrant, hyCap);
      const bin = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.19, 0.72, 10), new THREE.MeshStandardMaterial({ color: '#2b5d42', roughness: 0.65, metalness: 0.25 }));
      bin.position.set(4.15, 0.50, -3.2);
      scene.add(bin);

      // Subtle overhead power lines crossing between streetlamp poles
      const cableMat = new THREE.MeshBasicMaterial({ color: '#0c1322' });
      for (const [z1, z2] of [[6.2, 1.0], [1.0, -4.4], [-4.4, -9.4]]) {
        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(-3.55, 4.9, z1),
          new THREE.Vector3(0, 4.35, (z1 + z2) * 0.5),
          new THREE.Vector3(3.55, 4.9, z2)
        ]);
        scene.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.015, 4, false), cableMat));
      }

      const facadeZ = -12.6;
      const facadeWall = this.tx.getIndustrialWall(4, 3);
      const topFac = new THREE.Mesh(new THREE.BoxGeometry(15.2, 6.2, 1.2), facadeWall);
      topFac.position.set(0, 5.95, facadeZ);
      scene.add(topFac);
      for (const sx of [-4.6, 4.6]) {
        const sideFac = new THREE.Mesh(new THREE.BoxGeometry(6.4, 3.2, 1.2), facadeWall);
        sideFac.position.set(sx, 1.5, facadeZ);
        scene.add(sideFac);
      }
      const innerFloor = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 6.2), this.tx.getDampCarpet('#c9a96e', 1, 2));
      innerFloor.rotation.x = -Math.PI * 0.5;
      innerFloor.position.set(0, 0.05, facadeZ - 3.2);
      scene.add(innerFloor);
      const innerWall = new THREE.Mesh(new THREE.BoxGeometry(3.4, 3.1, 6.2), this.tx.getYellowWallpaper(2, 1, 'yellow'));
      innerWall.material.side = THREE.BackSide;
      innerWall.position.set(0, 1.55, facadeZ - 3.2);
      scene.add(innerWall);
      const innerGlow = new THREE.PointLight('#e6c260', 3.4, 8.2, 1.7);
      innerGlow.position.set(0, 2.35, facadeZ - 2.6);
      scene.add(innerGlow);

      const frameTop = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.18, 0.72), darkSteel);
      frameTop.position.set(0, 2.75, facadeZ + 0.35);
      scene.add(frameTop);
      const canopy = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.18, 1.75), metalMat);
      canopy.position.set(0, 3.22, facadeZ + 1.15);
      scene.add(canopy);
      const signTex = this.tx.getSignTexture('SETOR ZERO', ['ACESSO SUBSOLO', 'SETOR RESTRITO • 1998'], '#1f1612', '#f3d27a');
      const signMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.48, metalness: 0.18, emissive: '#261b08', emissiveIntensity: 0.18 });
      const signMesh = new THREE.Mesh(new THREE.BoxGeometry(2.85, 0.88, 0.08), signMat);
      signMesh.position.set(0, 3.92, facadeZ + 0.72);
      scene.add(signMesh);

      const redBeaconMat = new THREE.MeshStandardMaterial({ color: '#ef4444', emissive: '#ef4444', emissiveIntensity: 3.4, roughness: 0.2 });
      const redBeacon = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.18, 0.16), redBeaconMat);
      redBeacon.position.set(0, 2.98, facadeZ + 0.72);
      scene.add(redBeacon);
      const redPt = new THREE.PointLight('#ef4444', 7.5, 11.5, 1.6);
      redPt.position.set(0, 2.75, facadeZ + 1.65);
      scene.add(redPt);
      this.streetRedPt = redPt;
      this.streetRedMat = redBeaconMat;

      const makeStreetDoor = (side) => {
        const pivot = new THREE.Group();
        pivot.position.set(side * 1.24, 0.14, facadeZ + 0.48);
        const leafMat = this.tx.getBrushedAluminumMaterial?.('#1d2229', 0.52, 0.68) || darkSteel;
        const leaf = new THREE.Mesh(new THREE.BoxGeometry(1.18, 2.58, 0.10), leafMat);
        leaf.position.set(-side * 0.61, 1.29, 0);
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.06, 0.09), metalMat);
        bar.position.set(-side * 0.56, 1.06, 0.08);
        const grate = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.52, 0.115), new THREE.MeshStandardMaterial({ color: '#0a0e13', roughness: 0.3, metalness: 0.88 }));
        grate.position.set(-side * 0.58, 1.78, 0);
        pivot.add(leaf, bar, grate);
        scene.add(pivot);
        return pivot;
      };
      this.streetDoorL = makeStreetDoor(-1);
      this.streetDoorR = makeStreetDoor(1);
      this.streetDoorL.rotation.y = -0.52;
      this.streetDoorR.rotation.y = 0.62;

      const barrelMat = this.tx.getLeatherMaterial?.('#4b2922', 2, 1) || new THREE.MeshStandardMaterial({ color: '#4b2922', roughness: 0.65, metalness: 0.45 });
      const crateMat = this.tx.getWoodMaterial('#6e5336', 2, 1);
      for (const [bx, bz] of [[-2.85, -10.8], [-2.28, -10.3], [2.75, -9.8]]) {
        const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.30, 0.30, 0.92, 14), barrelMat);
        barrel.position.set(bx, 0.60, bz);
        barrel.castShadow = true;
        scene.add(barrel);
      }
      const crate = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.72, 0.78), crateMat);
      crate.position.set(2.95, 0.50, -10.9);
      crate.castShadow = true;
      scene.add(crate);

      this.streetLamps = [];
      const lampHaloCv = document.createElement('canvas');
      lampHaloCv.width = 64; lampHaloCv.height = 64;
      const lhCtx = lampHaloCv.getContext('2d');
      const lhGrad = lhCtx.createRadialGradient(32, 32, 2, 32, 32, 32);
      lhGrad.addColorStop(0, 'rgba(255,235,180,0.95)');
      lhGrad.addColorStop(0.35, 'rgba(255,196,105,0.42)');
      lhGrad.addColorStop(1, 'rgba(255,180,80,0)');
      lhCtx.fillStyle = lhGrad;
      lhCtx.fillRect(0, 0, 64, 64);
      const lampHaloTex = new THREE.CanvasTexture(lampHaloCv);
      lampHaloTex.colorSpace = THREE.SRGBColorSpace;
      const lampGlowMat = new THREE.MeshStandardMaterial({ color: '#ffe5a3', emissive: '#ffc966', emissiveIntensity: 3.2, roughness: 0.1 });
      for (const [lx, lz, side] of [[-3.55, 6.2, 1], [3.55, 1.0, -1], [-3.55, -4.4, 1], [3.55, -9.4, -1]]) {
        const lampPlaced = placeStreetGLB(mStreetLamp, {
          targetHeight: 5.55,
          groundY: 0.14,
          x: lx + side * 0.42,
          z: lz,
          rotY: side > 0 ? Math.PI * 0.5 : -Math.PI * 0.5,
          envIntensity: 0.95,
          roughnessBias: -0.05,
          metalnessCap: 0.78
        });
        const headX = lampPlaced
          ? (side > 0 ? lampPlaced.box.max.x - 0.36 : lampPlaced.box.min.x + 0.36)
          : lx + side * 1.25;
        const headY = lampPlaced ? lampPlaced.box.max.y - 0.22 : 5.15;
        const bulbMat = lampGlowMat.clone();
        const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.045, 0.16), bulbMat);
        bulb.position.set(headX, headY, lz);
        const halo = new THREE.Sprite(new THREE.SpriteMaterial({
          map: lampHaloTex,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending
        }));
        halo.scale.set(2.1, 2.1, 1);
        halo.position.set(headX, headY - 0.08, lz);
        const pt = new THREE.PointLight('#ffcb77', 19.5, 21.0, 1.38);
        pt.position.set(headX, headY - 0.22, lz);
        scene.add(bulb, halo, pt);
        this.streetLamps.push({ pt, mat: bulbMat, base: 19.5, phase: lz * 0.7 });
      }

      scene.add(new THREE.HemisphereLight('#92b5ec', '#40485a', 2.05));
      const moon = new THREE.DirectionalLight('#cde1ff', 1.85);
      moon.position.set(-7, 15, 11);
      scene.add(moon);

      const pCount = 260;
      const pPos = new Float32Array(pCount * 3);
      for (let i = 0; i < pCount; i++) {
        pPos[i * 3 + 0] = (Math.random() - 0.5) * 10;
        pPos[i * 3 + 1] = Math.random() * 6.2;
        pPos[i * 3 + 2] = -14 + Math.random() * 28;
      }
      const pGeo = new THREE.BufferGeometry();
      pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
      this.streetRain = new THREE.Points(pGeo, new THREE.PointsMaterial({
        size: 0.065,
        map: this.tx.getParticleTexture(),
        color: '#b8d0ef',
        transparent: true,
        opacity: 0.48,
        depthWrite: false
      }));
      scene.add(this.streetRain);

      this.streetKevillyn = new HumanAvatar({
        model: 'female',
        gender: 'female',
        skinTone: '#d8a686',
        hairColor: '#231713',
        eyeColor: '#3b2416',
        shirtColor: '#7f1d1d',
        pantsColor: '#1f2937',
        shoesColor: '#18181b',
        accessory: 'backpack'
      }, this.tx.getFabricBump(), this.tx);
      this.streetKevillyn.root.rotation.y = Math.PI;
      scene.add(this.streetKevillyn.root);

      this.streetMillon = new HumanAvatar({
        model: 'male',
        gender: 'male',
        skinTone: '#c69070',
        hairColor: '#1b1410',
        eyeColor: '#2b1e16',
        shirtColor: '#283644',
        pantsColor: '#1e242b',
        shoesColor: '#18181b',
        accessory: 'none'
      }, this.tx.getFabricBump(), this.tx);
      this.streetMillon.root.rotation.y = Math.PI;
      this.streetMillon.setFlashlightVisible(false);
      this.streetMillon.setRadioVisible(true);
      this.streetMillon.setRadioAlert(false, 0.55);
      scene.add(this.streetMillon.root);
      this.streetRadio = null;
      this.streetRadioLed = null;

      this.streetFlashLight = new THREE.SpotLight('#fff5d6', 14, 20, Math.PI * 0.24, 0.62, 1.5);
      this.streetFlashTarget = new THREE.Object3D();
      this.streetFlashTarget.position.set(0.15, 1.15, -13.0);
      scene.add(this.streetFlashLight, this.streetFlashTarget);
      this.streetFlashLight.target = this.streetFlashTarget;

      this.streetCamFill = new THREE.PointLight('#d8e6ff', 3.4, 12, 1.5);
      this.streetCamFill.position.set(0, 2.2, 6);
      scene.add(this.streetCamFill);

      this.streetPrologueScene = scene;
      this.streetPrologueCamera = camera;
    } finally {
      this.streetPrologueBuilding = false;
    }
  }

  startStreetPrologueAudioLoops() {
    this.stopPrologueAudio();
    if (this.prologueMuted) return;
    this.audio.loadBuffer('static_radio');
    this.audio.loadBuffer('step_concrete_1');
    this.audio.loadBuffer('step_concrete_2');
    this.audio.loadBuffer('creak_reverb');
    if ((this.settings.language || 'pt-BR') === 'pt-BR') {
      ['voice_p1_01', 'voice_p1_02', 'voice_p1_03', 'voice_p1_04'].forEach((k) => this.audio.loadBuffer(k));
    }
    Promise.all([
      this.audio.loadBuffer('hum_industrial'),
      this.audio.loadBuffer('drone_creepy')
    ]).then(() => {
      if (this.mode !== 'prologue' || this.prologuePart !== 1 || this.prologueMuted) return;
      const hum = this.audio.playBuffer('hum_industrial', { gain: 0.14, loop: true, bus: 'music', fadeIn: 0.6 });
      const drone = this.audio.playBuffer('drone_creepy', { gain: 0.18, loop: true, bus: 'music', fadeIn: 1.0 });
      if (hum) this.prologueAudioNodes.push(hum);
      if (drone) this.prologueAudioNodes.push(drone);
    });
  }

  updateStreetPrologue(dt) {
    this.prologueTime = Math.min(this.prologueDuration, this.prologueTime + dt);
    const tSec = this.prologueTime;
    const cam = this.streetPrologueCamera;
    if (!cam) return;
    const smooth = (a, b, x) => {
      const k = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1);
      return k * k * (3 - 2 * k);
    };

    const walkK = smooth(0, 12.8, tSec);
    const walking = tSec < 12.7;
    const kz = THREE.MathUtils.lerp(9.2, -11.1, walkK);
    const mz = THREE.MathUtils.lerp(9.55, -10.75, walkK);

    if (this.streetKevillyn) {
      this.streetKevillyn.root.position.set(0.54, 0.14, kz);
      const lookSide = Math.sin(tSec * 1.15) * 0.22 * (walking ? 1 : 0.2);
      this.streetKevillyn.root.rotation.y = Math.PI + lookSide * 0.45;
      this.streetKevillyn.update(dt, walking ? 'walk' : 'idle', walking ? 3.3 : 0, lookSide, 0);
      if (walking) this.streetKevillyn.currentAction?.setEffectiveTimeScale(1.62);
    }
    if (this.streetMillon) {
      this.streetMillon.root.position.set(-0.56, 0.14, mz);
      const lookSide = Math.sin(tSec * 1.1 + 1.4) * 0.22 * (walking ? 1 : 0.2);
      this.streetMillon.root.rotation.y = Math.PI - lookSide * 0.45;
      const spiking = tSec >= 13.33 && tSec <= 20.0;
      const raise = spiking ? 0.92 : 0.55;
      this.streetMillon.setRadioAlert(spiking, raise);
      this.streetMillon.update(dt, walking ? 'walk' : 'idle', walking ? 3.3 : 0, lookSide, 0);
      if (walking) this.streetMillon.currentAction?.setEffectiveTimeScale(1.62);
    }
    if (this.streetRedPt && this.streetRedMat) {
      const pulse = 0.72 + Math.sin(tSec * 5.2) * 0.28;
      this.streetRedPt.intensity = 7.2 * pulse;
      this.streetRedMat.emissiveIntensity = 3.2 * pulse;
    }
    if (this.streetFlashLight && this.streetFlashTarget) {
      this.streetFlashLight.position.set(0.68, 1.18, kz - 0.3);
      this.streetFlashTarget.position.set(Math.sin(tSec * 0.7) * 0.9, 1.12, -13.0);
    }
    if (this.streetCamFill) {
      this.streetCamFill.position.set(0.0, 2.25, kz + 2.6);
    }
    for (const l of this.streetLamps || []) {
      const flick = Math.sin(tSec * 11 + l.phase) * Math.sin(tSec * 4.3 + l.phase) > 0.84 ? 0.55 : 1.0;
      l.pt.intensity = l.base * flick;
      l.mat.emissiveIntensity = 3.0 * flick;
    }
    if (this.streetRain) {
      this.streetRain.position.y = -((tSec * 3.8) % 2.2);
    }

    if (walking) {
      this.prologueStepTimer -= dt;
      if (this.prologueStepTimer <= 0) {
        this.prologueStepTimer = 0.34;
        const key = Math.random() > 0.5 ? 'step_concrete_1' : 'step_concrete_2';
        this.playPrologueSfx(key, { gain: 0.28, rate: 0.9 + Math.random() * 0.16 });
      }
    }
    if (tSec >= 0.4 && !this.prologueStaticPlayed) {
      this.prologueStaticPlayed = true;
      this.playPrologueSfx('static_radio', { gain: 0.36, rate: 1.0 });
    }
    if (tSec >= 16.5 && !this.prologueCreakPlayed) {
      this.prologueCreakPlayed = true;
      this.playPrologueSfx('creak_reverb', { gain: 0.40, rate: 0.95 });
    }

    if (tSec < 7.8) {
      const p = smooth(0, 7.8, tSec);
      cam.position.set(1.85 - p * 0.35, 1.92 + Math.sin(tSec * 2.1) * 0.02, kz + 3.65 - p * 0.35);
      cam.lookAt(0.0, 1.65, -12.6);
      cam.fov = 52;
    } else if (tSec < 13.3) {
      const p = smooth(7.8, 13.3, tSec);
      cam.position.set(-1.45 + p * 0.45, 1.44 + Math.sin(tSec * 2.4) * 0.02, kz - 3.1);
      cam.lookAt(0.0, 1.38, kz + 0.3);
      cam.fov = 46;
    } else if (tSec < 19.6) {
      // Close-up framing Millon holding the glowing walkie-talkie in his RIGHT hand during "o LED disparou"
      const p = smooth(13.3, 19.6, tSec);
      cam.position.set(-1.12 + p * 0.18, 1.48 + Math.sin(tSec * 2.4) * 0.015, mz - 2.05);
      cam.lookAt(-0.52, 1.32, mz - 0.12);
      cam.fov = 46;
    } else {
      const p = smooth(19.6, 25.1, tSec);
      cam.position.set(-0.25 + p * 0.25, 1.46 - p * 0.08, mz + 3.05 - p * 1.35);
      cam.lookAt(0.0, 1.65, -12.8);
      cam.fov = THREE.MathUtils.lerp(52, 42, p);
    }
    cam.updateProjectionMatrix();

    const fadeEl = $('prologue-fade');
    if (fadeEl) {
      const fadeIn = 1 - smooth(0, 0.5, tSec);
      const fadeOut = smooth(this.prologueDuration - 0.75, this.prologueDuration, tSec);
      fadeEl.style.opacity = String(Math.max(fadeIn, fadeOut).toFixed(3));
    }

    this.updatePrologueHUD(tSec);
    if (this.prologueTime >= this.prologueDuration) {
      this.finishPrologue();
    }
  }

  startPrologue(onDone) {
    this.clearLoadingTimers();
    this.closeAllModals();
    this.prologuePart = 2;
    this.prologueDuration = 17.25;
    this.prologueDoneCb = onDone || (() => this.enterMenu());
    const seq = ++this.prologueSeq;
    this.stopPrologueAudio();
    this.prologueTime = 0;
    this.prologueDoorClosed = false;
    this.prologueFlickerClick = false;
    this.prologueRoarPlayed = false;
    this.prologueStaticPlayed = false;
    this.prologueStepTimer = 0.18;
    this.prologueFear = 0.14;
    this.prologueDamageFlash = 0;
    this.prologueReady = false;
    this.mode = 'prologue';
    this.audio.stopAmbience();
    this.audio.init();

    const lang = this.settings.language || 'pt-BR';
    const story = STORY_PROLOGUE[lang] || STORY_PROLOGUE['pt-BR'] || {};
    if ($('prologue-tag')) $('prologue-tag').textContent = story.tag || 'PRÓLOGO';
    if ($('prologue-title')) $('prologue-title').textContent = story.title || '';
    if ($('prologue-fade')) $('prologue-fade').style.opacity = '1';
    this.showScreen('screen-prologue');
    this.updatePrologueAudioBtn();
    this.updatePrologueHUD(0);

    this.ensurePrologueScene().then(() => {
      if (seq !== this.prologueSeq || this.mode !== 'prologue') return;
      if (this.prologueDoorGroup) this.prologueDoorGroup.visible = true;
      if (this.prologueHiddenWall) this.prologueHiddenWall.visible = false;
      if (this.prologueOutsideLight) this.prologueOutsideLight.intensity = 5.0;
      if (this.prologueDoorL) this.prologueDoorL.rotation.y = 0.68;
      if (this.prologueDoorR) this.prologueDoorR.rotation.y = -0.68;
      // Millon walks slightly ahead (-Z), Kevillyn slightly behind
      if (this.prologueMillon) {
        this.prologueMillon.root.position.set(-0.48, 0, 0.15);
        this.prologueMillon.root.rotation.set(0, Math.PI, 0);
        this.prologueMillon.setFlashlightVisible(false);
        this.prologueMillon.setRadioVisible(true);
        this.prologueMillon.setRadioAlert(false, 0.55);
        this.prologueMillon.playClip('walk', 0);
      }
      if (this.prologueKevillyn) {
        this.prologueKevillyn.root.position.set(0.46, 0, 1.35);
        this.prologueKevillyn.root.rotation.set(0, Math.PI, 0);
        this.prologueKevillyn.setFlashlightVisible(true);
        this.prologueKevillyn.setFlashlightOn(true);
        this.prologueKevillyn.playClip('walk', 0);
      }
      this.prologueDoorVanished = false;
      if (this.prologueEntity) {
        this.prologueEntity.root.visible = false;
        this.prologueEntity.root.position.set(0.08, 0, -12.6);
        this.prologueEntity.root.rotation.set(0, 0, 0);
      }
      this.postfx.setSceneCamera(this.prologueScene, this.prologueCamera);
      this.postfx.setStageMood(1);
      this.prologueReady = true;
      this.startPrologueAudioLoops();
    });
  }

  async ensurePrologueScene() {
    if (this.prologueScene) return;
    if (this.prologueBuilding) {
      while (this.prologueBuilding) {
        await new Promise((r) => setTimeout(r, 30));
      }
      return;
    }
    this.prologueBuilding = true;
    try {
      await Promise.all([
        preloadAvatarModel('female'),
        preloadAvatarModel('male'),
        preloadEntityModel('stalker')
      ]);

      const scene = new THREE.Scene();
      scene.background = new THREE.Color('#100c06');
      scene.fog = new THREE.FogExp2('#100c06', 0.044);
      scene.environmentIntensity = 0.22;
      const camera = new THREE.PerspectiveCamera(54, window.innerWidth / window.innerHeight, 0.1, 60);

      const wallMat = this.tx.getYellowWallpaper(10, 1, 'yellow');
      const pillarMat = this.tx.getYellowWallpaper(1, 1, 'warm');
      const floorMat = this.tx.getDampCarpet('#c9a96e', 3, 12);
      const ceilMat = this.tx.getDropCeiling(3, 12);
      const trimMat = new THREE.MeshStandardMaterial({ color: '#1d1610', roughness: 0.72, metalness: 0.18 });
      const metalMat = new THREE.MeshStandardMaterial({ color: '#2b3036', roughness: 0.42, metalness: 0.78 });
      const chromeMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.22, metalness: 0.92 });

      const floor = new THREE.Mesh(new THREE.PlaneGeometry(7.6, 36), floorMat);
      floor.rotation.x = -Math.PI * 0.5;
      floor.position.set(0, 0, -11);
      floor.receiveShadow = true;
      scene.add(floor);

      const ceil = new THREE.Mesh(new THREE.PlaneGeometry(7.6, 36), ceilMat);
      ceil.rotation.x = Math.PI * 0.5;
      ceil.position.set(0, 3.48, -11);
      scene.add(ceil);

      for (const sx of [-3.3, 3.3]) {
        const wall = new THREE.Mesh(new THREE.BoxGeometry(0.4, 3.5, 36), wallMat);
        wall.position.set(sx, 1.75, -11);
        wall.receiveShadow = true;
        scene.add(wall);

        const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.2, 36), trimMat);
        skirt.position.set(sx, 0.1, -11);
        scene.add(skirt);

        const crown = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.1, 36), trimMat);
        crown.position.set(sx, 3.44, -11);
        scene.add(crown);
      }

      for (const [px, pz] of [[-2.45, -5.2], [2.45, -10.8], [-2.45, -15.8]]) {
        const pil = new THREE.Mesh(new THREE.BoxGeometry(1.15, 3.5, 1.15), pillarMat);
        pil.position.set(px, 1.75, pz);
        pil.castShadow = true;
        pil.receiveShadow = true;
        scene.add(pil);
        const pSkirt = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.2, 1.22), trimMat);
        pSkirt.position.set(px, 0.1, pz);
        scene.add(pSkirt);
      }

      const backWall = new THREE.Mesh(new THREE.BoxGeometry(8, 3.5, 0.5), wallMat);
      backWall.position.set(0, 1.75, -26);
      scene.add(backWall);

      // Heavy double iron door behind Kevillyn & Millon (z = 4.2) — literally VANISHES into a solid yellow wall!
      const doorZ = 4.2;
      const topWall = new THREE.Mesh(new THREE.BoxGeometry(7.6, 1.0, 0.4), wallMat);
      topWall.position.set(0, 3.0, doorZ);
      scene.add(topWall);
      for (const sx of [-2.25, 2.25]) {
        const sideW = new THREE.Mesh(new THREE.BoxGeometry(2.3, 2.55, 0.4), wallMat);
        sideW.position.set(sx, 1.275, doorZ);
        scene.add(sideW);
      }

      this.prologueDoorGroup = new THREE.Group();
      const frameTop = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.14, 0.48), metalMat);
      frameTop.position.set(0, 2.52, doorZ);
      const frameL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.56, 0.48), metalMat);
      frameL.position.set(-1.14, 1.28, doorZ);
      const frameR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.56, 0.48), metalMat);
      frameR.position.set(1.14, 1.28, doorZ);
      const exitGlow = new THREE.Mesh(
        new THREE.BoxGeometry(0.68, 0.18, 0.08),
        new THREE.MeshBasicMaterial({ color: '#dc2626' })
      );
      exitGlow.position.set(0, 2.74, doorZ - 0.22);
      const exitPt = new THREE.PointLight('#ef4444', 3.4, 7.5, 1.8);
      exitPt.position.set(0, 2.6, doorZ - 0.65);
      this.prologueDoorGroup.add(frameTop, frameL, frameR, exitGlow, exitPt);

      const buildDoorLeaf = (side) => {
        const pivot = new THREE.Group();
        pivot.position.set(side * 1.08, 0, doorZ);
        const leaf = new THREE.Mesh(new THREE.BoxGeometry(1.06, 2.48, 0.09), this.tx.getDistressedMetal());
        leaf.position.set(-side * 0.53, 1.24, 0);
        leaf.castShadow = true;
        pivot.add(leaf);
        const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.72, 10), chromeMat);
        bar.rotation.z = Math.PI * 0.5;
        bar.position.set(-side * 0.53, 1.02, -0.09);
        pivot.add(bar);
        const win = new THREE.Mesh(
          new THREE.BoxGeometry(0.28, 0.54, 0.1),
          new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.25, metalness: 0.75 })
        );
        win.position.set(-side * 0.48, 1.72, 0);
        pivot.add(win);
        this.prologueDoorGroup.add(pivot);
        return pivot;
      };
      this.prologueDoorL = buildDoorLeaf(-1);
      this.prologueDoorR = buildDoorLeaf(1);
      this.prologueDoorL.rotation.y = 0.68;
      this.prologueDoorR.rotation.y = -0.68;
      scene.add(this.prologueDoorGroup);

      // Solid yellow textured wall that replaces the doorway completely when it vanishes!
      this.prologueHiddenWall = new THREE.Group();
      const sealWall = new THREE.Mesh(new THREE.BoxGeometry(7.2, 3.5, 0.42), wallMat);
      sealWall.position.set(0, 1.75, doorZ);
      sealWall.receiveShadow = true;
      const sealSkirt = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.2, 0.46), trimMat);
      sealSkirt.position.set(0, 0.1, doorZ);
      const sealCrown = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.1, 0.46), trimMat);
      sealCrown.position.set(0, 3.44, doorZ);
      this.prologueHiddenWall.add(sealWall, sealSkirt, sealCrown);
      this.prologueHiddenWall.visible = false;
      scene.add(this.prologueHiddenWall);

      this.prologueOutsideLight = new THREE.PointLight('#93c5fd', 5.0, 12, 1.6);
      this.prologueOutsideLight.position.set(0, 1.7, doorZ + 1.4);
      scene.add(this.prologueOutsideLight);

      scene.add(new THREE.HemisphereLight('#bfa463', '#1a140a', 0.3));
      scene.add(new THREE.HemisphereLight('#d4ba78', '#1c160b', 0.34));
      this.prologueLights = [];
      for (const lz of [1.2, -3.6, -8.8, -14.0, -19.5]) {
        const mat = new THREE.MeshStandardMaterial({
          color: '#fff9df',
          emissive: new THREE.Color('#ffe89a'),
          emissiveIntensity: 1.25,
          roughness: 0.25
        });
        const bulb = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.08, 0.44), mat);
        bulb.position.set(0, 3.43, lz);
        scene.add(bulb);
        const baseInt = lz === -14.0 ? 5.5 : 8.0;
        const pt = new THREE.PointLight('#ffe399', baseInt, 15, 1.55);
        pt.position.set(0, 2.95, lz);
        scene.add(pt);
        this.prologueLights.push({ pt, mat, base: baseInt, phase: lz * 1.37 });
      }

      // Fill light following behind camera so Kevillyn & Millon stay clearly readable
      this.prologueCamFill = new THREE.PointLight('#f0dca8', 4.2, 11, 1.55);
      this.prologueCamFill.position.set(0, 2.0, 3.0);
      scene.add(this.prologueCamFill);

      // Strong backlight behind monster to carve silhouette cleanly in Act 3
      this.prologueBacklight = new THREE.PointLight('#f59e0b', 0, 18, 1.3);
      this.prologueBacklight.position.set(0.08, 1.9, -15.2);
      scene.add(this.prologueBacklight);

      // Rim light slightly in front of monster to reveal its creepy textures
      this.prologueMonsterRim = new THREE.PointLight('#fca5a5', 0, 9, 1.6);
      this.prologueMonsterRim.position.set(-0.2, 2.4, -9.2);
      scene.add(this.prologueMonsterRim);

      const dGeo = new THREE.BufferGeometry();
      const dPos = new Float32Array(210 * 3);
      for (let i = 0; i < 210; i++) {
        dPos[i * 3] = (Math.random() - 0.5) * 6.0;
        dPos[i * 3 + 1] = 0.25 + Math.random() * 2.95;
        dPos[i * 3 + 2] = 3.5 - Math.random() * 26;
      }
      dGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
      this.prologueDust = new THREE.Points(dGeo, new THREE.PointsMaterial({
        size: 0.075,
        map: this.tx.getParticleTexture(),
        color: '#fef08a',
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      }));
      scene.add(this.prologueDust);

      this.prologueKevillyn = new HumanAvatar({
        model: 'female',
        gender: 'female',
        skinTone: '#d8a686',
        hairColor: '#231713',
        eyeColor: '#3b2416',
        shirtColor: '#7f1d1d',
        pantsColor: '#1f2937',
        shoesColor: '#18181b',
        accessory: 'backpack'
      }, this.tx.getFabricBump(), this.tx);
      this.prologueKevillyn.root.rotation.y = Math.PI;
      scene.add(this.prologueKevillyn.root);

      this.prologueMillon = new HumanAvatar({
        model: 'male',
        gender: 'male',
        skinTone: '#c69070',
        hairColor: '#1b1410',
        eyeColor: '#2b1e16',
        shirtColor: '#283644',
        pantsColor: '#1e242b',
        shoesColor: '#18181b',
        accessory: 'none'
      }, this.tx.getFabricBump(), this.tx);
      this.prologueMillon.root.rotation.y = Math.PI;
      this.prologueMillon.setFlashlightVisible(false);
      this.prologueMillon.setRadioVisible(true);
      this.prologueMillon.setRadioAlert(false, 0.55);
      scene.add(this.prologueMillon.root);
      this.prologueRadio = null;
      this.prologueRadioLed = null;

      this.prologueFlashLight = new THREE.SpotLight('#fff6d6', 24, 24, Math.PI * 0.22, 0.56, 1.45);
      this.prologueFlashLight.intensity = 32;
      this.prologueFlashLight.position.set(0.32, 1.18, -0.35);
      this.prologueFlashTarget = new THREE.Object3D();
      this.prologueFlashTarget.position.set(0.08, 1.05, -13.5);
      scene.add(this.prologueFlashLight);
      scene.add(this.prologueFlashTarget);
      this.prologueFlashLight.target = this.prologueFlashTarget;

      this.prologueEntity = new HorrorEntity('001', { x: 0.08, z: -12.6 });
      this.prologueEntity.root.visible = false;
      scene.add(this.prologueEntity.root);

      await new Promise((r) => setTimeout(r, 80));
      if (this.prologueKevillyn?.root) {
        this.prologueKevillyn.setFlashlightVisible(true);
        this.prologueKevillyn.setFlashlightOn(true);
        if (this.prologueKevillyn.handFlashBeamMat) this.prologueKevillyn.handFlashBeamMat.opacity = 0;
      }

      this.prologueScene = scene;
      this.prologueCamera = camera;
    } finally {
      this.prologueBuilding = false;
    }
  }

  playPrologueSfx(key, opts = {}) {
    if (this.prologueMuted || !this.audio?.ctx) return null;
    const node = this.audio.playBuffer(key, opts);
    if (node && opts.loop) this.prologueAudioNodes.push(node);
    return node;
  }

  startPrologueAudioLoops() {
    this.stopPrologueAudio();
    if (this.prologueMuted || !this.audio?.ctx) return;
    this.audio.loadBuffer('door_heavy');
    this.audio.loadBuffer('step_carpet_1');
    this.audio.loadBuffer('step_carpet_2');
    this.audio.loadBuffer('monster_roar_2');
    this.audio.loadBuffer('static_radio');
    this.audio.loadBuffer('switch_click');
    if ((this.settings.language || 'pt-BR') === 'pt-BR') {
      ['voice_p2_01', 'voice_p2_02', 'voice_p2_03', 'voice_p2_04', 'voice_p2_05'].forEach((k) => this.audio.loadBuffer(k));
    }
    Promise.all([
      this.audio.loadBuffer('hum_fluorescent'),
      this.audio.loadBuffer('drone_creepy')
    ]).then(() => {
      if (this.mode !== 'prologue' || this.prologueMuted) return;
      const hum = this.audio.playBuffer('hum_fluorescent', { gain: 0.16, loop: true, bus: 'music', fadeIn: 0.6 });
      const drone = this.audio.playBuffer('drone_creepy', { gain: 0.24, loop: true, bus: 'music', fadeIn: 1.0 });
      if (hum) this.prologueAudioNodes.push(hum);
      if (drone) this.prologueAudioNodes.push(drone);
    });
  }

  stopPrologueAudio() {
    this.prologueVoiceSeq = (this.prologueVoiceSeq || 0) + 1;
    this.prologueLastVoiceKey = '';
    if (this.prologueVoiceNode) {
      try { this.prologueVoiceNode.src?.stop?.(); } catch {}
      try { this.prologueVoiceNode.gain?.disconnect?.(); } catch {}
      this.prologueVoiceNode = null;
    }
    for (const n of this.prologueAudioNodes) {
      try { n.src?.stop?.(); } catch {}
      try { n.gain?.disconnect?.(); } catch {}
    }
    this.prologueAudioNodes = [];
  }

  playPrologueVoice(key) {
    if (!key || this.prologueMuted || !this.audio?.ctx || !this.audio.unlocked) return;
    if ((this.settings.language || 'pt-BR') !== 'pt-BR') return;
    if (this.prologueVoiceNode) {
      try { this.prologueVoiceNode.src?.stop?.(); } catch {}
      try { this.prologueVoiceNode.gain?.disconnect?.(); } catch {}
      this.prologueVoiceNode = null;
    }
    const seq = ++this.prologueVoiceSeq;
    this.audio.loadBuffer(key).then((buf) => {
      if (!buf || seq !== this.prologueVoiceSeq || this.prologueMuted || this.mode !== 'prologue' || !this.audio?.ctx) return;
      if ((this.settings.language || 'pt-BR') !== 'pt-BR') return;
      const src = this.audio.ctx.createBufferSource();
      src.buffer = buf;
      const g = this.audio.ctx.createGain();
      g.gain.setValueAtTime(1.0, this.audio.ctx.currentTime);
      src.connect(g);
      g.connect(this.audio.sfxGain);
      src.onended = () => {
        if (this.prologueVoiceNode?.src === src) this.prologueVoiceNode = null;
      };
      src.start();
      this.prologueVoiceNode = { src, gain: g };
    }).catch(() => {});
  }

  updatePrologue(dt) {
    if (!this.prologueReady) return;
    if (this.prologuePart === 1) {
      this.updateStreetPrologue(dt);
      return;
    }
    if (!this.prologueScene || !this.prologueCamera) return;
    this.prologueTime += dt;
    const tSec = Math.min(this.prologueDuration, this.prologueTime);
    const cam = this.prologueCamera;
    const smooth = (a, b, x) => {
      const k = Math.max(0, Math.min(1, (x - a) / (b - a)));
      return k * k * (3 - 2 * k);
    };

    // 1. Millon slightly ahead (-Z), Kevillyn slightly behind
    const walkK = smooth(0, 2.1, tSec);
    const walking = tSec < 2.05;
    const mz = THREE.MathUtils.lerp(0.15, -2.85, walkK);
    const kz = THREE.MathUtils.lerp(1.35, -1.25, walkK);

    // Choreography rotations (Math.PI = looking forward toward monster -Z; 0 = looking back toward vanished door +Z)
    const kevTurnBack = smooth(2.2, 2.75, tSec);
    const kevTurnFwd = smooth(6.4, 7.05, tSec);
    const kevYaw = Math.PI + (0 - Math.PI) * kevTurnBack * (1 - kevTurnFwd);

    const milTurnBack = smooth(4.35, 5.0, tSec);
    const milTurnFwd = smooth(7.6, 8.35, tSec);
    const milYaw = Math.PI + (0.14 - Math.PI) * milTurnBack * (1 - milTurnFwd);

    if (this.prologueKevillyn) {
      this.prologueKevillyn.root.position.set(0.46, 0, kz);
      this.prologueKevillyn.root.rotation.y = kevYaw;
      this.prologueKevillyn.update(dt, walking ? 'walk' : 'idle', walking ? 2.45 : 0, Math.sin(tSec * 1.4) * 0.12, 0);
    }
    if (this.prologueMillon) {
      this.prologueMillon.root.position.set(-0.48, 0, mz);
      this.prologueMillon.root.rotation.y = milYaw;
      this.prologueMillon.setRadioAlert(tSec > 5.78, 0.52);
      this.prologueMillon.update(dt, walking ? 'walk' : 'idle', walking ? 2.45 : 0, Math.sin(tSec * 1.2 + 1) * 0.1, 0);
    }
    if (tSec >= 0.45 && !this.prologueStaticPlayed) {
      this.prologueStaticPlayed = true;
      this.playPrologueSfx('static_radio', { gain: 0.24, rate: 0.95 });
    }

    const flBlink = (tSec > 2.05 && tSec < 2.55) ? (Math.sin(tSec * 52) > 0 ? 1 : 0.08) : 1.0;
    if (this.prologueFlashLight && this.prologueFlashTarget && this.prologueKevillyn) {
      const aimZ = (kevTurnBack > 0.5 && kevTurnFwd < 0.5) ? 4.4 : -14.2;
      const flZ = aimZ > 0 ? kz + 0.42 : kz - 0.35;
      const flX = aimZ > 0 ? 0.22 : 0.62;
      this.prologueFlashLight.position.set(flX, 1.15, flZ);
      this.prologueFlashTarget.position.set(Math.sin(tSec * 0.8) * 0.45 + 0.08, 1.28, aimZ);
      this.prologueFlashLight.intensity = (tSec >= 7.1 ? 18 : 13) * flBlink;
      this.prologueKevillyn.setFlashlightOn(flBlink > 0.5);
      if (this.prologueKevillyn.handFlashBeamMat) this.prologueKevillyn.handFlashBeamMat.opacity = 0;
    }

    if (walking) {
      this.prologueStepTimer -= dt;
      if (this.prologueStepTimer <= 0) {
        this.prologueStepTimer = 0.42;
        const key = Math.random() > 0.5 ? 'step_carpet_1' : 'step_carpet_2';
        this.playPrologueSfx(key, { gain: 0.32, rate: 0.92 + Math.random() * 0.14 });
      }
    }

    // 2. Iron door slams shut at t=1.8..2.2s, lights flicker, then DOOR VANISHES into a solid yellow wall at t=2.35s!
    const doorK = smooth(1.8, 2.2, tSec);
    if (this.prologueDoorL) this.prologueDoorL.rotation.y = 0.68 * (1 - doorK);
    if (this.prologueDoorR) this.prologueDoorR.rotation.y = -0.68 * (1 - doorK);
    if (this.prologueOutsideLight) this.prologueOutsideLight.intensity = 5.0 * (1 - doorK);
    if (tSec >= 2.12 && !this.prologueDoorClosed) {
      this.prologueDoorClosed = true;
      this.playPrologueSfx('door_heavy', { gain: 0.92, rate: 0.90 });
      this.postfx?.triggerGlitch(0.55);
    }
    if (tSec >= 2.25 && !this.prologueFlickerClick) {
      this.prologueFlickerClick = true;
      this.playPrologueSfx('switch_click', { gain: 0.45 });
    }
    if (tSec >= 2.35 && !this.prologueDoorVanished) {
      this.prologueDoorVanished = true;
      if (this.prologueDoorGroup) this.prologueDoorGroup.visible = false;
      if (this.prologueHiddenWall) this.prologueHiddenWall.visible = true;
    }

    const slamFlick = (tSec > 2.15 && tSec < 2.6) ? (Math.sin(tSec * 48) * Math.cos(tSec * 25) > 0.1 ? 0.12 : 1.0) : 1.0;
    const dreadDim = tSec > 7.4 ? 0.56 : 1.0;
    for (const l of this.prologueLights || []) {
      const baseFlick = Math.sin(tSec * 14 + l.phase) * Math.sin(tSec * 5.2 + l.phase) > 0.78 ? 0.25 : 1.0;
      const m = baseFlick * slamFlick * dreadDim;
      l.pt.intensity = l.base * m;
      l.mat.emissiveIntensity = 1.25 * m;
    }

    // 3. Monster revealed at the end of the corridor when Kevillyn says "Millon, olha."
    const revealK = smooth(5.8, 7.6, tSec);
    if (this.prologueEntity) {
      this.prologueEntity.root.visible = tSec >= 5.78;
      this.prologueEntity.root.position.set(0.08, 0, -12.6 + smooth(6.2, 17.1, tSec) * 2.8);
      this.prologueEntity.animate(dt, 0.52);
    }
    if (this.prologueBacklight) {
      const pulse = 0.82 + Math.sin(tSec * 9.0) * 0.18;
      this.prologueBacklight.intensity = revealK * 22 * pulse;
    }
    if (this.prologueMonsterRim) {
      this.prologueMonsterRim.intensity = revealK * 5.2;
    }
    if (this.prologueCamFill) {
      this.prologueCamFill.position.set(0.0, 2.05, kz + 3.2);
      this.prologueCamFill.intensity = tSec > 7.4 ? 2.6 : 4.4;
    }
    if (tSec >= 7.1 && !this.prologueRoarPlayed) {
      this.prologueRoarPlayed = true;
      this.playPrologueSfx('monster_roar_2', { gain: 0.42, rate: 0.85, lowpass: 1350 });
      this.postfx?.triggerGlitch(0.32);
    }

    if (this.prologueDust) {
      this.prologueDust.position.y = Math.sin(tSec * 0.45) * 0.1;
    }

    const shake = tSec > 2.1 && tSec < 2.75 ? Math.exp(-(tSec - 2.1) * 6.5) * 0.12 : 0;
    const sx = (Math.random() - 0.5) * shake;
    const sy = (Math.random() - 0.5) * shake;

    // Camera cuts matching exact dialogue beats
    if (tSec < 2.4) {
      // Entering through iron door (Millon ahead, Kevillyn behind, door visibly behind them before slam)
      const p = smooth(0, 2.4, tSec);
      cam.position.set(-0.35 + p * 0.55 + sx, 1.38 + sy, kz - 3.2);
      cam.lookAt(0.0, 1.35, 1.6);
      cam.fov = 52;
    } else if (tSec < 5.75) {
      // Looking back toward the SOLID YELLOW WALL where the iron door literally vanished!
      const p = smooth(2.4, 5.75, tSec);
      cam.position.set(0.25 - p * 0.4 + sx, 1.42 + sy, mz - 1.35);
      cam.lookAt(0.18, 1.42, 4.2);
      cam.fov = 56;
    } else if (tSec < 7.8) {
      // Kevillyn says "Millon, olha." -> camera swings forward past both toward monster!
      const p = smooth(5.75, 7.8, tSec);
      cam.position.set(THREE.MathUtils.lerp(-0.15, 0.0, p) + sx, 1.42 + sy, THREE.MathUtils.lerp(mz - 1.2, 0.65, p));
      cam.lookAt(0.06, 1.45, THREE.MathUtils.lerp(3.2, -12.6, p));
      cam.fov = THREE.MathUtils.lerp(56, 48, p);
    } else {
      // Final tense push toward monster with both heroes silhouetted
      const push = smooth(7.8, 17.1, tSec);
      cam.position.set(0.0 + sx, 1.44 - push * 0.06 + sy, 0.65 - push * 2.1);
      cam.lookAt(0.06, 1.48, -12.6);
      cam.fov = THREE.MathUtils.lerp(48, 40, push);
    }
    cam.updateProjectionMatrix();

    this.prologueFear = THREE.MathUtils.lerp(0.14, 0.65, revealK);
    this.prologueDamageFlash = tSec > 2.12 && tSec < 2.34 ? (1 - (tSec - 2.12) / 0.22) * 0.35 : 0;

    const fadeEl = $('prologue-fade');
    if (fadeEl) {
      const fadeIn = 1 - smooth(0, 0.42, tSec);
      const fadeOut = smooth(this.prologueDuration - 0.65, this.prologueDuration, tSec);
      fadeEl.style.opacity = String(Math.max(fadeIn, fadeOut).toFixed(3));
    }

    this.updatePrologueHUD(tSec);
    if (this.prologueTime >= this.prologueDuration) {
      this.finishPrologue();
    }
  }

  updatePrologueHUD(tSec = 0) {
    const lang = this.settings.language || 'pt-BR';
    const bank = this.prologuePart === 1 ? PROLOGUE_STREET_CAPTIONS : PROLOGUE_CAPTIONS;
    const caps = bank[lang] || bank['pt-BR'] || [];
    const dur = this.prologueDuration || 12;
    const hit = caps.find(c => tSec >= c.start && tSec < c.end) || caps[caps.length - 1];
    const capEl = $('prologue-caption');
    if (capEl) capEl.textContent = hit ? hit.text : '';
    const wantVoice = (lang === 'pt-BR' && !this.prologueMuted && hit?.voice) ? hit.voice : '';
    if (wantVoice && wantVoice !== this.prologueLastVoiceKey && this.prologueReady) {
      this.prologueLastVoiceKey = wantVoice;
      this.playPrologueVoice(wantVoice);
    }
    const fmt = (s) => `00:${String(Math.min(59, Math.floor(s))).padStart(2, '0')}`;
    const timerEl = $('prologue-timer');
    if (timerEl) timerEl.textContent = `${fmt(tSec)} / ${fmt(dur)}`;
    const fillEl = $('prologue-progress-fill');
    if (fillEl) fillEl.style.width = `${Math.min(100, Math.max(0, (tSec / dur) * 100)).toFixed(2)}%`;
  }

  togglePrologueAudio() {
    this.prologueMuted = !this.prologueMuted;
    if (this.prologueMuted) {
      this.stopPrologueAudio();
    } else if (this.mode === 'prologue' && this.prologueReady) {
      if (this.prologuePart === 1) this.startStreetPrologueAudioLoops();
      else this.startPrologueAudioLoops();
    }
    this.updatePrologueAudioBtn();
  }

  updatePrologueAudioBtn() {
    const btn = $('btn-prologue-audio');
    if (!btn) return;
    const lang = this.settings.language || 'pt-BR';
    btn.innerHTML = `${this.prologueMuted ? UI_SVGS.volOff : UI_SVGS.volOn}<span id="prologue-audio-label">${t(lang, this.prologueMuted ? 'soundOn' : 'soundOff')}</span>`;
  }

  finishPrologue() {
    this.prologueSeq++;
    this.prologueReady = false;
    this.stopPrologueAudio();
    if ($('prologue-fade')) $('prologue-fade').style.opacity = '0';
    try { localStorage.setItem(PROLOGUE_SEEN_KEY, '1'); } catch {}
    if (this.menuScene && this.menuCamera) {
      this.postfx.setSceneCamera(this.menuScene, this.menuCamera);
      this.postfx.setStageMood(0);
    }
    const cb = this.prologueDoneCb;
    this.prologueDoneCb = null;
    if (cb) cb();
  }

  showChapterCard(stageNum, onStart) {
    const lang = this.settings.language || 'pt-BR';
    const byStage = CHAPTER_CARDS[stageNum] || {};
    const card = byStage[lang] || byStage['pt-BR'] || { chapter: `${t(lang, 'stagePrefix').toUpperCase()} ${stageNum}`, title: STAGE_INFO[stageNum - 1]?.title || '', text: STAGE_INFO[stageNum - 1]?.sub || '' };
    this.pendingChapterCb = onStart;
    this.mode = 'paused';
    $('chapter-label').textContent = card.chapter || `${t(lang, 'stagePrefix').toUpperCase()} ${stageNum}`;
    $('chapter-title').textContent = card.title || '';
    $('chapter-text').textContent = card.text || '';
    this.showScreen('screen-chapter');
  }

  finishChapterCard() {
    const cb = this.pendingChapterCb;
    this.pendingChapterCb = null;
    if (cb) cb();
  }

  startEpilogue(onDone) {
    this.epilogueIdx = 0;
    this.epilogueDoneCb = onDone || (() => this.enterMenu());
    this.showScreen('screen-epilogue');
    this.renderEpilogueSlide();
  }

  renderEpilogueSlide() {
    const lang = this.settings.language || 'pt-BR';
    const ep = STORY_EPILOGUE[lang] || STORY_EPILOGUE['pt-BR'] || {};
    const slides = ep.slides || [];
    const slide = slides[this.epilogueIdx];
    if (!slide) {
      const cb = this.epilogueDoneCb;
      this.epilogueDoneCb = null;
      this.showScreen('');
      if (cb) cb();
      return;
    }
    $('epilogue-tag').textContent = ep.tag || 'EPÍLOGO';
    $('epilogue-title').textContent = ep.title || '';
    $('epilogue-speaker').textContent = slide.speaker || '';
    $('epilogue-text').textContent = slide.text || '';
  }

  advanceEpilogue() {
    this.epilogueIdx++;
    this.renderEpilogueSlide();
  }

  // ---------- MICROFONE & ASSOVIO ----------
  async enablePlayerMic(silent = false) {
    try {
      this.audio.init();
      const stream = await this.audio.enableMic();
      if (!stream) {
        if (!silent) this.toast('Permissão de microfone negada ou indisponível.');
        return false;
      }
      this.micActive = true;
      if (this.audio.ctx) this.mp.setAudioContext(this.audio.ctx);
      this.mp.attachLocalStream(stream);
      $('btn-hud-mic')?.classList.add('active');
      $('tbtn-mic')?.classList.add('active');
      if (!silent) this.toast('Microfone ativado — cuidado com o som!');
      return true;
    } catch {
      if (!silent) this.toast('Não foi possível ativar o microfone.');
      return false;
    }
  }

  disablePlayerMic() {
    this.micActive = false;
    this.audio.disableMic();
    this.mp.detachLocalStream();
    $('btn-hud-mic')?.classList.remove('active');
    $('tbtn-mic')?.classList.remove('active');
    const micBar = $('bar-mic');
    if (micBar) micBar.style.width = '0%';
  }

  toggleMic() {
    if (this.micActive) {
      this.disablePlayerMic();
      storage.updateSettings({ micEnabled: false });
      this.toast('Microfone desligado.');
    } else {
      this.enablePlayerMic(false).then(ok => {
        if (ok) storage.updateSettings({ micEnabled: true });
      });
    }
  }

  triggerWhistle() {
    if (this.mode !== 'play' || this.whistleCooldown > 0) return;
    this.whistleCooldown = 1.6;
    const variant = Math.floor(Math.random() * 3);
    this.audio.playWhistle(this.player.pos, variant);
    this.showSubtitle('Você assoviou pelos corredores...');
    for (const e of this.entities) e.hearNoise?.(this.player.pos, 1.0, 'whistle');
    if (this.inMultiplayer || this.inLobby) this.mp.sendWhistle(this.player.pos, variant);
  }

  // ---------- MULTIPLAYER WIRING ----------
  async detectSameOriginMultiplayerServer() {
    const url = this.mpQueryServerUrl || this.mpAutoServerUrl || await getVerifiedSameOriginWebSocketUrl(location);
    if (!url) {
      $('mp-status-dot').className = 'dot dot-off';
      $('mp-status-text').textContent = 'Salas online indisponíveis agora. Você pode jogar solo em JOGAR.';
      return;
    }
    this.mpAutoServerUrl = url;
    this.mpInitialServerUrl = url;
    this.mp.setServerUrl(url);
    $('mp-status-dot').className = 'dot dot-wait';
    $('mp-status-text').textContent = 'Conectando ao lobby online...';
    this.mp.connect(url).catch(() => {
      $('mp-status-dot').className = 'dot dot-off';
      $('mp-status-text').textContent = 'Lobby offline no momento. Você pode jogar solo em JOGAR.';
    });
  }

  bindMultiplayer() {
    const dot = $('mp-status-dot');
    const txt = $('mp-status-text');

    this.mp.onEvent = (ev, data) => {
      if (ev === 'status') {
        dot.className = 'dot ' + (data.state === 'connected' ? 'dot-on' : data.state === 'connecting' || data.state === 'reconnecting' ? 'dot-wait' : 'dot-off');
        txt.textContent = data.state === 'connected'
          ? 'Lobby online pronto!'
          : data.state === 'connecting' || data.state === 'reconnecting'
            ? 'Conectando ao lobby...'
            : 'Lobby offline no momento.';
        if (data.state === 'connected' && this.pendingLobbyJoin) {
          this.pendingLobbyJoin = false;
          this.mp.joinLobby({ name: $('mp-name').value || 'Millon', avatar: storage.getAvatar() });
        }
      } else if (ev === 'rooms') {
        const list = $('mp-rooms-list');
        if (!data.length) {
          list.innerHTML = '<div class="muted">Nenhuma sala aberta agora. Crie uma nova ou entre no lobby!</div>';
          return;
        }
        list.innerHTML = '';
        data.forEach(r => {
          const row = document.createElement('div');
          row.className = 'room-item';
          row.innerHTML = `<span><strong>${r.code}</strong> • Estágio ${r.stageNum} (${r.count}/4)</span><button class="btn-mini">Entrar</button>`;
          row.querySelector('button').onclick = () => this.mp.joinRoom({
            roomCode: r.code, name: $('mp-name').value || 'Millon', avatar: storage.getAvatar()
          });
          list.appendChild(row);
        });
      } else if (ev === 'room_joined') {
        $('mp-rooms-list').classList.add('hidden');
        $('mp-lobby-view').classList.remove('hidden');
        $('mp-right-title').textContent = 'SALA ABERTA';
        $('mp-room-code').textContent = data.roomCode;
        this.renderMPPlayers();
      } else if (ev === 'player_joined' || ev === 'player_left') {
        this.renderMPPlayers();
        if (ev === 'player_joined' && this.mode === 'play') this.ensureRemoteAvatar(data.id, data);
        if (ev === 'player_left' && this.remoteAvatars.has(data.playerId)) {
          const av = this.remoteAvatars.get(data.playerId);
          this.level?.scene.remove(av.root);
          av.dispose();
          this.remoteAvatars.delete(data.playerId);
        }
      } else if (ev === 'game_start') {
        this.startStage(data.stageNum || 1, { seed: data.seed, multiplayer: data.mode !== 'solo' });
      } else if (ev === 'world_event' && this.level) {
        if (data.event === 'pickup') {
          const pk = this.level.pickups.find(p => p.id === data.data.id);
          if (pk && !pk.collected) this.collectPickup(pk, { broadcast: false, openDocument: false });
        } else if (data.event === 'chest') {
          const ch = this.level.interactables.find(s => s.id === data.data.id);
          if (ch) {
            ch.activated = true;
            ch.open = true;
            ch.targetAngle = -Math.PI * 0.62;
            if (ch.innerLight) ch.innerLight.intensity = 1.6;
            const inner = this.level.pickups.find(p => p.inChestId === ch.id);
            if (inner && !inner.collected) inner.mesh.visible = true;
          }
        } else if (data.event === 'switch') {
          const sw = this.level.interactables.find(s => s.id === data.data.id);
          if (sw) {
            sw.activated = true;
            sw.ledMat.color.set('#10b981');
            sw.ledMat.emissive.set('#10b981');
            sw.pt.color.set('#10b981');
            sw.lever.rotation.x = -0.55;
            this.level.powerOn = true;
            this.updateObjectivesHUD();
          }
        } else if (data.event === 'door') {
          const dr = this.level.doors.find(d => d.id === data.data.id);
          if (dr) {
            dr.locked = data.data.locked;
            dr.open = data.data.open;
            dr.targetAngle = dr.open ? Math.PI * 0.56 : 0;
            this.level.grid[dr.gz][dr.gx] = dr.open ? 0 : 1;
          }
        }
      } else if (ev === 'mic_noise' && this.mode === 'play') {
        if (data?.pos) {
          for (const e of this.entities) e.hearNoise?.(data.pos, Math.min(1, (data.level || 0.5) * 1.3), 'mic');
        }
      } else if (ev === 'player_whistle' && this.mode === 'play') {
        if (data?.pos) {
          this.audio.playWhistle(data.pos, data.variant ?? 0);
          for (const e of this.entities) e.hearNoise?.(data.pos, 1.0, 'whistle');
          this.showSubtitle('Alguém assoviou por perto...');
        }
      } else if (ev === 'entity_sync' && this.inMultiplayer && !this.mp.isHost) {
        (data.entities || []).forEach((s, i) => {
          const ent = this.entities[i];
          if (ent) {
            ent.root.position.x = s.x; ent.root.position.z = s.z;
            ent.root.rotation.y = s.yaw; ent.state = s.state;
          }
        });
      } else if (ev === 'chat') {
        const line = document.createElement('div');
        line.textContent = `${data.name}: ${data.text}`;
        $('mp-chat-log').appendChild(line);
        $('mp-chat-log').scrollTop = 9999;
      } else if (ev === 'leaderboard_updated') {
        refreshLeaderboard();
      } else if (ev === 'lobby_joined') {
        this.enterLobby(data);
      } else if (ev === 'lobby_player_joined') {
        if (this.inLobby && data?.id && data.id !== this.mp.playerId) {
          this.ensureRemoteAvatar(data.id, data);
          this.toast(`${data.name || 'Explorador'} entrou no lobby.`);
        }
      } else if (ev === 'lobby_player_left') {
        if (this.remoteAvatars.has(data.playerId)) {
          const av = this.remoteAvatars.get(data.playerId);
          this.level?.scene.remove(av.root);
          av.dispose();
          this.remoteAvatars.delete(data.playerId);
        }
      } else if (ev === 'lobby_pads') {
        this.syncLobbyPadVisuals(data);
        if (this.currentPadId) {
          const updated = (data || []).find(p => p.id === this.currentPadId);
          if (updated) this.renderPadModal(updated, updated.hostId === this.mp.playerId);
        }
      } else if (ev === 'pad_assigned') {
        this.padSelectedMode = data.pad?.mode || null;
        this.renderPadModal(data.pad, data.isHost);
      } else if (ev === 'pad_left') {
        this.closePadModal();
      } else if (ev === 'pad_rejected') {
        this.lobbyPadOccupiedId = null;
        this.padSuppressUntil = performance.now() + 1200;
        this.toast(data.message || 'Não foi possível entrar neste quadradinho.');
      } else if (ev === 'error') {
        this.toast(data.message || 'Erro ao conectar com o lobby.');
      }
    };

    const nameInput = $('mp-name');
    const savedName = getSavedPlayerName();
    if (savedName && nameInput) nameInput.value = savedName;
    nameInput?.addEventListener('change', () => savePlayerName(nameInput.value));

    $('btn-mp-refresh').onclick = () => this.mp.listRooms();
    $('btn-mp-create').onclick = () => {
      if (!this.mp.connected) { this.toast('Lobby online indisponível no momento.'); return; }
      this.mp.createRoom({
        name: $('mp-name').value || 'Millon',
        avatar: storage.getAvatar(),
        stageNum: Number($('mp-stage-select').value) || 1
      });
    };
    $('btn-mp-lobby').onclick = () => {
      const name = $('mp-name').value || 'Millon';
      if (this.mp.connected) {
        this.mp.joinLobby({ name, avatar: storage.getAvatar() });
        return;
      }
      if (!this.mpAutoServerUrl) {
        txt.textContent = 'Lobby online indisponível agora. Use JOGAR para o modo solo.';
        this.toast('Lobby online indisponível no momento.');
        return;
      }
      this.pendingLobbyJoin = true;
      this.mp.connect(this.mpAutoServerUrl).catch(() => { this.pendingLobbyJoin = false; });
    };
    const leavePadAction = () => {
      this.padSuppressUntil = performance.now() + 1600;
      this.lobbyPadOccupiedId = null;
      this.closePadModal();
      this.mp.leavePad();
    };
    $('btn-pad-leave')?.addEventListener('click', leavePadAction);
    $('btn-pad-close')?.addEventListener('click', leavePadAction);
    $('btn-pad-solo')?.addEventListener('click', () => {
      if (!this.currentPadId || !this.padIsHost) return;
      const stageNum = Number($('pad-stage-select')?.value) || 1;
      this.mp.configurePad({ padId: this.currentPadId, mode: 'solo', maxPlayers: 1, stageNum, autoStart: true, startNow: true });
    });
    $('btn-pad-multi')?.addEventListener('click', () => {
      this.padSelectedMode = 'multiplayer';
      $('pad-multi-options')?.classList.remove('hidden');
    });
    $('btn-pad-open')?.addEventListener('click', () => {
      if (!this.currentPadId || !this.padIsHost) return;
      const maxPlayers = Math.max(1, Math.min(4, Math.round(Number($('pad-max-players')?.value) || 4)));
      const stageNum = Number($('pad-stage-select')?.value) || 1;
      const autoStart = Boolean($('pad-autostart')?.checked);
      this.mp.configurePad({ padId: this.currentPadId, mode: 'multiplayer', maxPlayers, stageNum, autoStart, startNow: false });
      this.toast(`Sala aberta (${maxPlayers} vagas) — aguardando jogadores!`);
    });
    $('btn-pad-start-now')?.addEventListener('click', () => {
      if (!this.currentPadId || !this.padIsHost) return;
      const maxPlayers = Math.max(1, Math.min(4, Math.round(Number($('pad-max-players')?.value) || 4)));
      const stageNum = Number($('pad-stage-select')?.value) || 1;
      const autoStart = Boolean($('pad-autostart')?.checked);
      this.mp.configurePad({ padId: this.currentPadId, mode: 'multiplayer', maxPlayers, stageNum, autoStart, startNow: true });
    });
    $('btn-mp-join').onclick = () => {
      if (!this.mp.connected) { this.toast('Lobby online indisponível no momento.'); return; }
      this.mp.joinRoom({
        roomCode: $('mp-join-code').value,
        name: $('mp-name').value || 'Millon',
        avatar: storage.getAvatar()
      });
    };
    $('btn-mp-copy').onclick = () => {
      const link = `${location.origin}${location.pathname}?room=${this.mp.roomCode}`;
      navigator.clipboard?.writeText(link).catch(() => {});
      this.toast('Link de convite copiado!');
    };
    $('btn-mp-chat').onclick = () => {
      const v = $('mp-chat-input').value.trim();
      if (v) { this.mp.sendChat(v); $('mp-chat-input').value = ''; }
    };
    $('btn-mp-leave').onclick = () => {
      this.mp.disconnect();
      $('mp-lobby-view').classList.add('hidden');
      $('mp-rooms-list').classList.remove('hidden');
    };
    $('btn-mp-start').onclick = () => this.mp.startMatch(Number($('mp-stage-select').value) || 1);
  }

  renderMPPlayers() {
    const list = $('mp-player-list');
    list.replaceChildren();
    for (const p of this.mp.players.values()) {
      const row = document.createElement('div');
      row.className = 'room-item';
      const name = document.createElement('span');
      name.textContent = `${p.name} ${p.id === this.mp.playerId ? '(Você)' : ''}`;
      row.appendChild(name);
      list.appendChild(row);
    }
  }

  // ---------- MAIN LOOP ----------
  loop(timestamp = performance.now()) {
    this.rafId = requestAnimationFrame(timestamp => this.loop(timestamp));
    const frameInterval = this.lastFrameTimestamp ? timestamp - this.lastFrameTimestamp : 0;
    this.lastFrameTimestamp = timestamp;
    this.updateDynamicResolution(frameInterval, timestamp);
    const dt = Math.min(0.05, this.clock.getDelta());
    this.elapsed += dt;

    if (this.mode === 'intro' || this.mode === 'loading' || this.mode === 'exit') {
      this.introSceneObj.update(dt, this.elapsed);
      this.postfx.render(dt, this.elapsed, 0.12, 0);
    } else if (this.mode === 'menu') {
      // Slow hypnotic drifting camera through yellow corridor
      this.menuCamera.position.set(
        Math.sin(this.elapsed * 0.22) * 0.85,
        1.55 + Math.sin(this.elapsed * 0.6) * 0.08,
        1.8 - Math.sin(this.elapsed * 0.14) * 2.4
      );
      this.menuCamera.lookAt(Math.sin(this.elapsed * 0.18) * 0.4, 1.48, -22);
      for (const l of this.menuLights) {
        const flick = Math.sin(this.elapsed * 13 + l.phase) * Math.sin(this.elapsed * 4.2 + l.phase) > 0.72 ? 0.22 : 1.0;
        l.pt.intensity = 9 * flick;
      }
      this.menuEntity.animate(dt, 0.4);
      this.menuDust.position.y = Math.sin(this.elapsed * 0.35) * 0.12;
      this.postfx.render(dt, this.elapsed, 0.2, 0);
    } else if (this.mode === 'customizer') {
      const cx = Math.sin(this.custYaw) * Math.cos(this.custPitch) * this.custDist;
      const cy = 1.05 + Math.sin(this.custPitch) * this.custDist;
      const cz = Math.cos(this.custYaw) * Math.cos(this.custPitch) * this.custDist;
      const mob = window.innerWidth <= 720;
      this.custCamera.position.set(cx + (mob ? 0 : 0.55), cy + (mob ? 0.14 : 0), cz);
      this.custCamera.lookAt(mob ? 0 : 0.32, mob ? 0.72 : 0.96, 0);
      this.custAvatar.update(dt, 'idle', 0, Math.sin(this.elapsed * 0.5) * 0.12, 0);
      this.postfx.render(dt, this.elapsed, 0.0, 0);
    } else if (this.mode === 'prologue') {
      this.updatePrologue(dt);
      this.postfx.render(dt, this.elapsed, this.prologueFear, this.prologueDamageFlash);
    } else if (this.mode === 'play') {
      this.updateGameplay(dt);
      this.postfx.render(dt, this.elapsed, this.fearLevel, this.damageFlash);
    } else {
      // Paused: keep last frame rendered smoothly
      this.postfx.render(dt, this.elapsed, this.fearLevel * 0.5, 0);
    }
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.__BACKROOMS__ = new BackroomsTerrorGame();
});
