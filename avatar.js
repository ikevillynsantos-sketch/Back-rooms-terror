import * as THREE from 'three';
import { GLTFLoader } from './GLTFLoader.js';
import * as SkeletonUtils from './SkeletonUtils.js';

export const AVATAR_MODELS = {
  male: {
    url: './personagem-masculino.glb',
    label: 'Millon',
    height: 1.78,
    rotY: 0,
    gender: 'male',
    tintable: true,
    anims: {
      idle: ['Man_Idle', 'Idle', 'idle'],
      walk: ['Man_Walk', 'Walk', 'walk'],
      run: ['Man_Run', 'Run', 'run'],
      jump: ['Man_Jump', 'Jump', 'jump'],
      death: ['Man_Death', 'Death', 'death']
    }
  },
  female: {
    url: './personagem-feminina.glb',
    label: 'Kevillyn',
    height: 1.69,
    rotY: 0,
    gender: 'female',
    tintable: true,
    anims: {
      idle: ['Female_Idle', 'Idle', 'idle'],
      walk: ['Female_Walk', 'Walk', 'walk'],
      run: ['Female_Run', 'Run', 'run'],
      jump: ['Female_Jump', 'Jump', 'jump'],
      death: ['Female_Death', 'Death', 'death']
    }
  }
};

const _gltfLoader = new GLTFLoader();
const _modelCache = new Map();
const _modelPromises = new Map();

export function preloadAvatarModel(key) {
  const spec = AVATAR_MODELS[key] || AVATAR_MODELS.male;
  if (_modelCache.has(spec.url)) return Promise.resolve(_modelCache.get(spec.url));
  if (_modelPromises.has(spec.url)) return _modelPromises.get(spec.url);

  const p = new Promise((resolve) => {
    _gltfLoader.load(
      spec.url,
      (gltf) => {
        _modelCache.set(spec.url, gltf);
        _modelPromises.delete(spec.url);
        resolve(gltf);
      },
      undefined,
      () => {
        _modelPromises.delete(spec.url);
        resolve(null);
      }
    );
  });
  _modelPromises.set(spec.url, p);
  return p;
}

export function resolveModelKey(cfg) {
  if (cfg?.model && AVATAR_MODELS[cfg.model]) return cfg.model;
  return cfg?.gender === 'female' ? 'female' : 'male';
}

function findClip(clips, candidates = []) {
  if (!clips || !clips.length) return null;
  for (const name of candidates) {
    const exact = clips.find((c) => c.name === name);
    if (exact) return exact;
    const lower = name.toLowerCase();
    const partial = clips.find((c) => c.name.toLowerCase().includes(lower));
    if (partial) return partial;
  }
  return clips[0];
}

function makeMatTint(mat, hex, opts = {}) {
  const cloned = mat.clone();
  if (hex) {
    const c = new THREE.Color(hex);
    if (opts.boostWithMap && cloned.map) {
      // Lift albedo slightly so custom color swatches remain unmistakably visible on dark GLB maps
      c.lerp(new THREE.Color('#ffffff'), 0.14);
    }
    cloned.color = c;
  }
  if (opts.roughness !== undefined) cloned.roughness = opts.roughness;
  if (opts.metalness !== undefined) cloned.metalness = opts.metalness;
  if (opts.envMapIntensity !== undefined) cloned.envMapIntensity = opts.envMapIntensity;
  return cloned;
}

export class HumanAvatar {
  constructor(config, fabricBump = null, txFactory = null) {
    this.config = { ...config };
    this.fabricBump = fabricBump;
    this.tx = txFactory;
    this.root = new THREE.Group();
    this.modelHolder = new THREE.Group();
    this.root.add(this.modelHolder);
    this.disposables = [];

    this.mixer = null;
    this.actions = {};
    this.currentAction = null;
    this.currentActionName = '';
    this.bones = {};
    this.loadedKey = null;
    this.loadSeq = 0;

    this.state = 'idle';
    this.speed = 0;
    this.animTime = Math.random() * 10;
    this.headYaw = 0;
    this.headPitch = 0;
    this.crouchBlend = 0;
    this.flashlightMesh = null;
    this.handFlashlight = null;
    this.handFlashLensMat = null;
    this.handFlashBeamMat = null;
    this.flashlightVisible = true;
    this.flashlightOn = true;
    this.radioVisible = false;
    this.radioAlert = false;
    this.radioRaise = 0;
    this.walkieTalkie = null;
    this._radioLedMat = null;
    this._radioLedLight = null;
    this._radioRestTransform = null;
    this._restFootY = 0.06;
    this.actionTimer = 0;
    this.actionType = null;
    this._hairRig = null;
    this._hairState = {
      prevYaw: 0,
      prevY: 0,
      init: false,
      pitch: 0,
      pitchVel: 0,
      roll: 0,
      rollVel: 0,
      yawLag: 0,
      yawVel: 0,
      bounce: 0
    };
    this._hairTexCache = null;

    this.buildPlaceholder();
    this.loadRealModel();
  }

  track(obj) {
    if (obj && obj.dispose) this.disposables.push(obj);
    return obj;
  }

  clearModel() {
    if (this.mixer) {
      this.mixer.stopAllAction();
      this.mixer = null;
    }
    this.actions = {};
    this.currentAction = null;
    this.currentActionName = '';
    this.bones = {};
    this.flashlightMesh = null;
    this.handFlashlight = null;
    this.handFlashLensMat = null;
    this.handFlashBeamMat = null;
    this._accGroup = null;
    if (this.backpack) {
      this.backpack.parent?.remove(this.backpack);
    }
    this.backpack = null;
    this._backpackRestTransform = null;
    if (this._shoulderLightGrp) {
      this._shoulderLightGrp.parent?.remove(this._shoulderLightGrp);
    }
    this._shoulderLightGrp = null;
    this._shoulderLightRestTransform = null;
    if (this.walkieTalkie) {
      this.walkieTalkie.parent?.remove(this.walkieTalkie);
    }
    this.walkieTalkie = null;
    this._radioLedMat = null;
    this._radioLedLight = null;
    this._radioRestTransform = null;
    this._procBoneBackup = null;
    this._hairRig = null;
    this._hairState.init = false;
    if (this._beltGroup) {
      this._beltGroup.parent?.remove(this._beltGroup);
    }
    this._beltGroup = null;
    this._beltRestTransform = null;
    this._clothingGroup = null;
    while (this.modelHolder.children.length > 0) {
      this.modelHolder.remove(this.modelHolder.children[0]);
    }
    for (const d of this.disposables) {
      try { d.dispose(); } catch {}
    }
    this.disposables = [];
  }

  setConfig(newConfig) {
    const prevKey = resolveModelKey(this.config);
    this.config = { ...this.config, ...newConfig };
    const nextKey = resolveModelKey(this.config);
    if (prevKey !== nextKey || !this.loadedKey) {
      this.loadRealModel();
    } else {
      this.applyTintAndAccessories();
    }
  }

  setFlashlightVisible(visible) {
    this.flashlightVisible = !!visible;
    if (this.flashlightMesh) this.flashlightMesh.visible = !!visible;
    if (this.handFlashlight) this.handFlashlight.visible = !!visible;
  }

  setFlashlightOn(on) {
    this.flashlightOn = !!on;
    if (this.handFlashLensMat) {
      this.handFlashLensMat.color.set(on ? '#fef9c3' : '#262b33');
      if (this.handFlashLensMat.emissive) {
        this.handFlashLensMat.emissive.set(on ? '#fde68a' : '#000000');
        this.handFlashLensMat.emissiveIntensity = on ? 2.2 : 0;
      }
    }
    if (this.handFlashBeamMat) this.handFlashBeamMat.opacity = on ? 0.048 : 0;
  }

  setRadioVisible(visible) {
    this.radioVisible = !!visible;
    if (this.radioVisible && !this.walkieTalkie && this.instance) {
      this.attachWalkieTalkieToRightHand();
    }
    if (this.walkieTalkie) this.walkieTalkie.visible = this.radioVisible;
  }

  setRadioAlert(spiking, raise = 0) {
    this.radioAlert = !!spiking;
    this.radioRaise = THREE.MathUtils.clamp(raise, 0, 1);
  }

  buildWalkieTalkie() {
    const g = new THREE.Group();
    const bodyTexCanvas = document.createElement('canvas');
    bodyTexCanvas.width = 128; bodyTexCanvas.height = 128;
    const bctx = bodyTexCanvas.getContext('2d');
    bctx.fillStyle = '#242930';
    bctx.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 1200; i++) {
      const gx = (i * 47) % 128, gy = (i * 89) % 128;
      bctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.14)';
      bctx.fillRect(gx, gy, 2, 2);
    }
    const bodyTex = this.track(new THREE.CanvasTexture(bodyTexCanvas));
    bodyTex.colorSpace = THREE.SRGBColorSpace;
    const bodyMat = this.track(new THREE.MeshStandardMaterial({
      map: bodyTex, bumpMap: bodyTex, bumpScale: 0.016, roughness: 0.62, metalness: 0.18
    }));
    const rubberMat = this.track(new THREE.MeshStandardMaterial({ color: '#14171c', roughness: 0.85, metalness: 0.06 }));
    const metalMat = this.tx?.getBrushedAluminumMaterial?.('#94a3b8', 0.25, 0.88)
      || this.track(new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.25, metalness: 0.88 }));

    // Main rugged body
    const shape = new THREE.Shape();
    const w = 0.036, h = 0.078, r = 0.01;
    shape.moveTo(-w + r, -h); shape.lineTo(w - r, -h); shape.quadraticCurveTo(w, -h, w, -h + r);
    shape.lineTo(w, h - r); shape.quadraticCurveTo(w, h, w - r, h);
    shape.lineTo(-w + r, h); shape.quadraticCurveTo(-w, h, -w, h - r);
    shape.lineTo(-w, -h + r); shape.quadraticCurveTo(-w, -h, -w + r, -h);
    const bodyGeo = this.track(new THREE.ExtrudeGeometry(shape, {
      depth: 0.036, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.005, bevelSegments: 2
    }));
    bodyGeo.center();
    const body = new THREE.Mesh(bodyGeo, bodyMat);
    body.castShadow = true;
    g.add(body);

    // Side rubber grips + red PTT button
    for (const sx of [-0.041, 0.041]) {
      const grip = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.008, 0.11, 0.032)), rubberMat);
      grip.position.set(sx, -0.01, 0);
      g.add(grip);
    }
    const ptt = new THREE.Mesh(
      this.track(new THREE.BoxGeometry(0.011, 0.042, 0.02)),
      this.track(new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.45 }))
    );
    ptt.position.set(-0.044, 0.018, 0);
    g.add(ptt);

    // Backlit LCD CanvasTexture screen
    const lcdCanvas = document.createElement('canvas');
    lcdCanvas.width = 128; lcdCanvas.height = 64;
    const lctx = lcdCanvas.getContext('2d');
    lctx.fillStyle = '#0f3822';
    lctx.fillRect(0, 0, 128, 64);
    lctx.strokeStyle = '#4ade80';
    lctx.lineWidth = 3;
    lctx.strokeRect(4, 4, 120, 56);
    lctx.fillStyle = '#86efac';
    lctx.font = 'bold 20px monospace';
    lctx.fillText('CH 09', 12, 30);
    lctx.font = '14px monospace';
    lctx.fillText('311.4 MHz', 12, 50);
    for (let i = 0; i < 4; i++) lctx.fillRect(92 + i * 7, 36 - i * 6, 4, 8 + i * 6);
    const lcdTex = this.track(new THREE.CanvasTexture(lcdCanvas));
    lcdTex.colorSpace = THREE.SRGBColorSpace;
    const lcd = new THREE.Mesh(
      this.track(new THREE.PlaneGeometry(0.056, 0.032)),
      this.track(new THREE.MeshStandardMaterial({ map: lcdTex, emissiveMap: lcdTex, emissive: new THREE.Color('#22c55e'), emissiveIntensity: 1.5, roughness: 0.25 }))
    );
    lcd.position.set(0, 0.032, 0.025);
    g.add(lcd);

    // Speaker grille slots
    for (let i = 0; i < 5; i++) {
      const slot = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.048, 0.0045, 0.004)), rubberMat);
      slot.position.set(0, -0.006 - i * 0.011, 0.024);
      g.add(slot);
    }
    // Metallic bevel frame + top volume knob
    const knob = new THREE.Mesh(this.track(new THREE.CylinderGeometry(0.011, 0.012, 0.02, 12)), metalMat);
    knob.position.set(-0.016, 0.09, 0);
    g.add(knob);
    // Spiral rubber antenna with metallic collar
    const collar = new THREE.Mesh(this.track(new THREE.CylinderGeometry(0.0085, 0.01, 0.018, 10)), metalMat);
    collar.position.set(0.022, 0.09, 0);
    const ant = new THREE.Mesh(this.track(new THREE.CylinderGeometry(0.0042, 0.0072, 0.165, 10)), rubberMat);
    ant.position.set(0.022, 0.175, 0);
    const antTip = new THREE.Mesh(this.track(new THREE.SphereGeometry(0.0062, 8, 8)), rubberMat);
    antTip.position.set(0.022, 0.258, 0);
    g.add(collar, ant, antTip);

    // Pulsing red alert LED + small dynamic light
    this._radioLedMat = this.track(new THREE.MeshStandardMaterial({
      color: '#ff2e2e', emissive: new THREE.Color('#ff1e1e'), emissiveIntensity: 2.6, roughness: 0.2
    }));
    const led = new THREE.Mesh(this.track(new THREE.SphereGeometry(0.009, 10, 10)), this._radioLedMat);
    led.position.set(-0.024, 0.068, 0.025);
    const ledLight = new THREE.PointLight('#ff3b30', 0.9, 1.35, 2);
    ledLight.position.set(-0.024, 0.072, 0.055);
    this._radioLedLight = ledLight;
    g.add(led, ledLight);

    g.scale.setScalar(0.92);
    return g;
  }

  attachWalkieTalkieToRightHand() {
    if (this.walkieTalkie) {
      this.walkieTalkie.parent?.remove(this.walkieTalkie);
    }
    const wt = this.buildWalkieTalkie();
    this.walkieTalkie = wt;
    const handBone = this.bones.rightHand || this.bones.rightFore;
    if (handBone && this.instance) {
      if (!this._radioRestTransform) {
        this.modelHolder.updateMatrixWorld(true);
        const wp = new THREE.Vector3();
        handBone.getWorldPosition(wp);
        this.modelHolder.worldToLocal(wp);
        // Seated cleanly in right palm with screen/LED facing forward toward camera/player
        wt.position.set(wp.x + 0.002, wp.y + 0.006, wp.z + 0.012);
        wt.rotation.set(-0.12, 0.20, -0.06);
        this.modelHolder.add(wt);
        this.modelHolder.updateMatrixWorld(true);
        handBone.attach(wt);
        this._radioRestTransform = {
          bone: handBone,
          pos: wt.position.clone(),
          quat: wt.quaternion.clone(),
          scale: wt.scale.clone()
        };
      } else {
        const tr = this._radioRestTransform;
        wt.position.copy(tr.pos);
        wt.quaternion.copy(tr.quat);
        wt.scale.copy(tr.scale);
        tr.bone.add(wt);
      }
    } else {
      wt.position.set(0.28, 1.08, 0.16);
      this.modelHolder.add(wt);
    }
    wt.visible = this.radioVisible;
  }

  buildHandFlashlight() {
    const g = new THREE.Group();
    const bodyMat = this.tx?.getBrushedAluminumMaterial?.('#2d333d', 0.32, 0.78)
      || this.track(new THREE.MeshStandardMaterial({ color: '#2d333d', roughness: 0.34, metalness: 0.78, bumpMap: this.fabricBump, bumpScale: 0.008 }));
    const gripMat = this.tx?.getLeatherMaterial?.('#181a1f', 2, 2)
      || this.track(new THREE.MeshStandardMaterial({ color: '#181a1f', roughness: 0.78, metalness: 0.18, bumpMap: this.fabricBump, bumpScale: 0.015 }));
    const rimMat = this.tx?.getBrushedAluminumMaterial?.('#cbd5e1', 0.2, 0.92)
      || this.track(new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.22, metalness: 0.9 }));
    this.handFlashLensMat = this.track(new THREE.MeshStandardMaterial({
      color: this.flashlightOn ? '#fef9c3' : '#262b33',
      emissive: new THREE.Color(this.flashlightOn ? '#fde68a' : '#000000'),
      emissiveIntensity: this.flashlightOn ? 2.2 : 0,
      roughness: 0.18
    }));
    this.handFlashBeamMat = this.track(new THREE.MeshBasicMaterial({
      color: '#ffe89c',
      transparent: true,
      opacity: this.flashlightOn ? 0.048 : 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.FrontSide
    }));

    const handle = new THREE.Mesh(this.track(new THREE.CylinderGeometry(0.017, 0.019, 0.15, 12)), gripMat);
    handle.rotation.x = Math.PI * 0.5;
    const tailCap = new THREE.Mesh(this.track(new THREE.CylinderGeometry(0.02, 0.019, 0.022, 12)), rimMat);
    tailCap.rotation.x = Math.PI * 0.5;
    tailCap.position.z = -0.08;
    const switchBtn = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.012, 0.008, 0.022)), this.track(new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.45 })));
    switchBtn.position.set(0, 0.019, 0.02);
    const ring = new THREE.Mesh(this.track(new THREE.CylinderGeometry(0.022, 0.02, 0.025, 12)), rimMat);
    ring.rotation.x = Math.PI * 0.5;
    ring.position.z = 0.072;
    const head = new THREE.Mesh(this.track(new THREE.CylinderGeometry(0.032, 0.022, 0.052, 14)), bodyMat);
    head.rotation.x = Math.PI * 0.5;
    head.position.z = 0.108;
    const lens = new THREE.Mesh(this.track(new THREE.CircleGeometry(0.028, 14)), this.handFlashLensMat);
    lens.position.z = 0.136;
    const beam = new THREE.Mesh(this.track(new THREE.ConeGeometry(0.11, 0.46, 14, 1, true)), this.handFlashBeamMat);
    beam.rotation.x = -Math.PI * 0.5;
    beam.position.z = 0.36;
    g.add(handle, tailCap, switchBtn, ring, head, lens, beam);
    g.visible = this.flashlightVisible;
    return g;
  }

  buildTexturedBackpack() {
    const key = resolveModelKey(this.config);
    const pack = new THREE.Group();
    const makeRipstopTex = (baseHex, seamHex) => {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 256;
      const ctx = c.getContext('2d');
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, 256, 256);
      // Fine realistic Cordura/ripstop weave (subtle, never plaid!)
      ctx.strokeStyle = 'rgba(0,0,0,0.075)';
      ctx.lineWidth = 1;
      for (let i = 0; i < 256; i += 10) {
        ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 256); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(256, i); ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.028)';
      for (let i = 5; i < 256; i += 20) {
        ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 256); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(256, i); ctx.stroke();
      }
      // Subtle matte fabric grain
      for (let i = 0; i < 1600; i++) {
        const gx = (i * 73) % 256, gy = (i * 151) % 256;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.045)' : 'rgba(255,255,255,0.025)';
        ctx.fillRect(gx, gy, 2, 2);
      }
      // Subtle stitched border lines
      ctx.strokeStyle = seamHex;
      ctx.lineWidth = 2;
      ctx.setLineDash([7, 5]);
      ctx.strokeRect(10, 10, 236, 236);
      ctx.setLineDash([]);
      const tex = this.track(new THREE.CanvasTexture(c));
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      return tex;
    };

    const mainTex = makeRipstopTex('#56614f', 'rgba(220,210,185,0.38)');
    const trimTex = makeRipstopTex('#363d34', 'rgba(200,190,165,0.32)');
    const mainMat = this.track(new THREE.MeshStandardMaterial({
      map: mainTex,
      roughness: 0.84,
      metalness: 0.05,
      bumpMap: mainTex,
      bumpScale: 0.015
    }));
    const trimMat = this.track(new THREE.MeshStandardMaterial({
      map: trimTex,
      roughness: 0.86,
      metalness: 0.06,
      bumpMap: trimTex,
      bumpScale: 0.014
    }));
    const strapMat = this.tx?.getLeatherMaterial?.('#4e3627', 2, 2)
      || this.track(new THREE.MeshStandardMaterial({ color: '#4e3627', roughness: 0.62, metalness: 0.08, bumpMap: this.fabricBump, bumpScale: 0.018 }));
    const meshPouchMat = this.track(new THREE.MeshStandardMaterial({
      color: '#252a26',
      roughness: 0.92,
      metalness: 0.08,
      bumpMap: trimTex,
      bumpScale: 0.022
    }));
    const buckleMat = this.tx?.getBrushedAluminumMaterial?.('#cbd5e1', 0.24, 0.90)
      || this.track(new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.24, metalness: 0.9 }));
    const plasticMat = this.track(new THREE.MeshStandardMaterial({ color: '#1b1f24', roughness: 0.42, metalness: 0.12 }));
    const cordMat = this.track(new THREE.MeshStandardMaterial({ color: '#b87635', roughness: 0.78, metalness: 0.02 }));

    // Slimmer, anatomical sculpted main pack body (ripstop canvas, snug realistic silhouette)
    const bodyShape = new THREE.Shape();
    const bw = 0.122, bh = 0.172, br = 0.044;
    bodyShape.moveTo(-bw + br, -bh);
    bodyShape.lineTo(bw - br, -bh);
    bodyShape.quadraticCurveTo(bw, -bh, bw, -bh + br);
    bodyShape.lineTo(bw, bh - br);
    bodyShape.quadraticCurveTo(bw, bh, bw - br, bh);
    bodyShape.lineTo(-bw + br, bh);
    bodyShape.quadraticCurveTo(-bw, bh, -bw, bh - br);
    bodyShape.lineTo(-bw, -bh + br);
    bodyShape.quadraticCurveTo(-bw, -bh, -bw + br, -bh);

    const bodyGeo = this.track(new THREE.ExtrudeGeometry(bodyShape, {
      depth: 0.084,
      bevelEnabled: true,
      bevelThickness: 0.018,
      bevelSize: 0.016,
      bevelSegments: 4
    }));
    bodyGeo.center();
    const body = new THREE.Mesh(bodyGeo, mainMat);
    body.castShadow = true;
    body.receiveShadow = true;
    pack.add(body);

    // Top curved flap hood + leather edging
    const flap = new THREE.Mesh(this.track(new THREE.CylinderGeometry(0.105, 0.112, 0.242, 16, 1, false, 0, Math.PI)), trimMat);
    flap.rotation.z = Math.PI * 0.5;
    flap.rotation.x = Math.PI * 0.5;
    flap.scale.set(0.62, 1, 0.56);
    flap.position.set(0, 0.156, -0.008);
    flap.castShadow = true;
    pack.add(flap);

    // Quick-access top zippered pocket on the flap
    const topPocket = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.162, 0.036, 0.044)), mainMat);
    topPocket.position.set(0, 0.186, -0.034);
    const topZip = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.148, 0.008, 0.010)), buckleMat);
    topZip.position.set(0, 0.186, -0.058);
    pack.add(topPocket, topZip);

    // Bottom leather reinforcement boot
    const baseBoot = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.258, 0.052, 0.118)), strapMat);
    baseBoot.position.set(0, -0.158, 0.002);
    pack.add(baseBoot);

    // Rounded front cargo pocket + double zipper + leather pull tabs
    const pShape = new THREE.Shape();
    pShape.moveTo(-0.078, -0.068);
    pShape.lineTo(0.078, -0.068);
    pShape.quadraticCurveTo(0.095, -0.068, 0.095, -0.050);
    pShape.lineTo(0.095, 0.050);
    pShape.quadraticCurveTo(0.095, 0.068, 0.078, 0.068);
    pShape.lineTo(-0.078, 0.068);
    pShape.quadraticCurveTo(-0.095, 0.068, -0.095, 0.050);
    pShape.lineTo(-0.095, -0.050);
    pShape.quadraticCurveTo(-0.095, -0.068, -0.078, -0.068);
    const pocketGeo = this.track(new THREE.ExtrudeGeometry(pShape, { depth: 0.032, bevelEnabled: true, bevelThickness: 0.009, bevelSize: 0.008, bevelSegments: 2 }));
    pocketGeo.center();
    const pocket = new THREE.Mesh(pocketGeo, trimMat);
    pocket.position.set(0, -0.056, -0.072);
    pocket.castShadow = true;
    pack.add(pocket);

    const zipMain = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.206, 0.010, 0.012)), buckleMat);
    zipMain.position.set(0, 0.096, -0.060);
    const zipPocket = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.172, 0.009, 0.012)), buckleMat);
    zipPocket.position.set(0, 0.010, -0.093);
    for (const px of [-0.022, 0.038]) {
      const pullTab = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.014, 0.030, 0.008)), strapMat);
      pullTab.position.set(px, -0.003, -0.100);
      pack.add(pullTab);
    }
    pack.add(zipMain, zipPocket);

    // Criss-cross bungee shock cord on front pocket
    const cordA = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.068, -0.022, -0.099),
      new THREE.Vector3(0, -0.064, -0.105),
      new THREE.Vector3(0.068, -0.106, -0.099)
    ]);
    const cordB = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.068, -0.022, -0.099),
      new THREE.Vector3(0, -0.064, -0.105),
      new THREE.Vector3(-0.068, -0.106, -0.099)
    ]);
    pack.add(
      new THREE.Mesh(this.track(new THREE.TubeGeometry(cordA, 10, 0.004, 6, false)), cordMat),
      new THREE.Mesh(this.track(new THREE.TubeGeometry(cordB, 10, 0.004, 6, false)), cordMat)
    );

    // Vertical leather straps & metallic buckles over the flap
    for (const sx of [-0.068, 0.068]) {
      const vStrap = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.022, 0.206, 0.012)), strapMat);
      vStrap.position.set(sx, 0.090, -0.068);
      const buckle = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.030, 0.026, 0.016)), buckleMat);
      buckle.position.set(sx, 0.030, -0.074);
      const clip = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.025, 0.034, 0.014)), plasticMat);
      clip.position.set(sx, 0.006, -0.073);
      pack.add(vStrap, buckle, clip);
    }

    // Side mesh bottle pouches + water bottle (left) + spare torch tube (right)
    for (const sx of [-0.144, 0.144]) {
      const sidePouch = new THREE.Mesh(this.track(new THREE.CylinderGeometry(0.032, 0.035, 0.138, 12)), meshPouchMat);
      sidePouch.position.set(sx, -0.068, -0.004);
      const elasticRim = new THREE.Mesh(this.track(new THREE.TorusGeometry(0.032, 0.0048, 6, 14)), strapMat);
      elasticRim.rotation.x = Math.PI * 0.5;
      elasticRim.position.set(sx, 0.002, -0.004);
      pack.add(sidePouch, elasticRim);
    }
    // Steel insulated water bottle peeking out of left pouch
    const bottleMat = this.tx?.getBrushedAluminumMaterial?.('#3f6b8c', 0.25, 0.72)
      || this.track(new THREE.MeshStandardMaterial({ color: '#3f6b8c', roughness: 0.25, metalness: 0.72 }));
    const bottle = new THREE.Mesh(this.track(new THREE.CylinderGeometry(0.024, 0.025, 0.156, 14)), bottleMat);
    bottle.position.set(-0.144, 0.004, -0.004);
    const bottleCap = new THREE.Mesh(this.track(new THREE.CylinderGeometry(0.017, 0.018, 0.030, 12)), plasticMat);
    bottleCap.position.set(-0.144, 0.094, -0.004);
    const bottleLoop = new THREE.Mesh(this.track(new THREE.TorusGeometry(0.012, 0.003, 6, 10)), buckleMat);
    bottleLoop.position.set(-0.144, 0.114, -0.004);
    pack.add(bottle, bottleCap, bottleLoop);

    // Compact rolled tarp/jacket strap + metal carabiner on right side
    const carabiner = new THREE.Mesh(this.track(new THREE.TorusGeometry(0.015, 0.0035, 6, 12)), buckleMat);
    carabiner.position.set(0.140, 0.062, -0.036);
    carabiner.rotation.y = Math.PI * 0.3;
    const spareTube = new THREE.Mesh(this.track(new THREE.CylinderGeometry(0.018, 0.020, 0.108, 10)), this.track(new THREE.MeshStandardMaterial({ color: '#27272a', roughness: 0.45, metalness: 0.7 })));
    spareTube.position.set(0.144, 0.002, -0.004);
    pack.add(carabiner, spareTube);

    // Top carry handle
    const handle = new THREE.Mesh(this.track(new THREE.TorusGeometry(0.040, 0.0095, 8, 14, Math.PI)), strapMat);
    handle.position.set(0, 0.208, 0.012);
    pack.add(handle);

    // Curved ergonomic shoulder straps hugging real shoulders tightly without intersecting arms
    // Measured from actual skinned torso vertices (Idle world -> pack local space) for Kevillyn & Millon.
    // Each strap forms a continuous loop: pack upper face -> over shoulder -> snug over chest/bust
    // -> under arm along ribcage -> anchored INSIDE lower side of pack (z <= 0.02, zero dangling tips!).
    const isFem = key === 'female';
    const strapZChest = isFem ? 0.194 : 0.198;
    for (const side of [-1, 1]) {
      const sx = side * 0.078;
      const pts = isFem ? [
        new THREE.Vector3(sx * 0.90, 0.140, 0.010),
        new THREE.Vector3(sx * 0.92, 0.204, 0.036),
        new THREE.Vector3(sx * 0.95, 0.222, 0.092),
        new THREE.Vector3(sx * 0.98, 0.168, 0.146),
        new THREE.Vector3(sx * 1.00, 0.108, 0.180),
        new THREE.Vector3(sx * 1.00, 0.050, 0.196),
        new THREE.Vector3(sx * 1.01, -0.012, 0.182),
        new THREE.Vector3(sx * 1.06, -0.070, 0.142),
        new THREE.Vector3(side * 0.108, -0.112, 0.092),
        new THREE.Vector3(side * 0.112, -0.132, 0.038),
        new THREE.Vector3(side * 0.108, -0.136, -0.012)
      ] : [
        new THREE.Vector3(sx * 0.92, 0.145, 0.012),
        new THREE.Vector3(sx * 0.94, 0.206, 0.042),
        new THREE.Vector3(sx * 0.96, 0.214, 0.100),
        new THREE.Vector3(sx * 0.98, 0.154, 0.168),
        new THREE.Vector3(sx * 1.00, 0.074, 0.198),
        new THREE.Vector3(sx * 1.00, -0.014, 0.192),
        new THREE.Vector3(sx * 1.04, -0.082, 0.164),
        new THREE.Vector3(side * 0.094, -0.118, 0.110),
        new THREE.Vector3(side * 0.098, -0.138, 0.050),
        new THREE.Vector3(side * 0.096, -0.142, -0.012)
      ];
      const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.5);
      const strapMesh = new THREE.Mesh(this.track(new THREE.TubeGeometry(curve, 32, 0.0105, 8, false)), strapMat);
      const anchorLoop = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.022, 0.024, 0.026)), strapMat);
      anchorLoop.position.set(side * (isFem ? 0.108 : 0.096), isFem ? -0.134 : -0.140, 0.008);
      const chestBuckle = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.024, 0.018, 0.014)), buckleMat);
      chestBuckle.position.set(sx * 1.00, isFem ? 0.012 : 0.006, isFem ? 0.194 : 0.196);
      pack.add(strapMesh, anchorLoop, chestBuckle);
    }
    // Sternum strap across chest connecting left & right straps tightly
    const sternum = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.160, 0.013, 0.010)), strapMat);
    sternum.position.set(0, isFem ? 0.052 : 0.058, strapZChest);
    const sternumClip = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.026, 0.020, 0.016)), plasticMat);
    sternumClip.position.set(0, isFem ? 0.052 : 0.058, strapZChest + 0.005);
    pack.add(sternum, sternumClip);

    // Mini walkie-talkie clipped flush to left shoulder strap
    const radio = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.026, 0.052, 0.018)), plasticMat);
    radio.position.set(-0.078, isFem ? 0.104 : 0.108, isFem ? 0.190 : 0.198);
    const rAnt = new THREE.Mesh(this.track(new THREE.CylinderGeometry(0.0025, 0.0032, 0.048, 6)), buckleMat);
    rAnt.position.set(-0.071, isFem ? 0.148 : 0.152, isFem ? 0.190 : 0.198);
    const rLed = new THREE.Mesh(this.track(new THREE.SphereGeometry(0.0038, 6, 6)), this.track(new THREE.MeshBasicMaterial({ color: '#22c55e' })));
    rLed.position.set(-0.085, isFem ? 0.122 : 0.126, (isFem ? 0.190 : 0.198) + 0.010);
    pack.add(radio, rAnt, rLed);

    // Small warm reflector patch for visual read in dark corridors
    const reflector = new THREE.Mesh(
      this.track(new THREE.BoxGeometry(0.076, 0.015, 0.007)),
      this.track(new THREE.MeshStandardMaterial({ color: '#f59e0b', emissive: new THREE.Color('#b45309'), emissiveIntensity: 0.48, roughness: 0.3, metalness: 0.38 }))
    );
    reflector.position.set(0, -0.102, -0.099);
    pack.add(reflector);

    return pack;
  }

  getHairMaterial(hexColor) {
    if (!this._hairTexCache) {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 256;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#cfcfcf';
      ctx.fillRect(0, 0, 256, 256);
      for (let x = 0; x < 256; x += 2) {
        const shade = 155 + Math.sin(x * 0.45) * 35 + Math.random() * 48;
        const v = Math.max(85, Math.min(245, Math.round(shade)));
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(x, 0, 2, 256);
      }
      // Subtle sheen band across middle strands
      const grad = ctx.createLinearGradient(0, 0, 0, 256);
      grad.addColorStop(0.0, 'rgba(0,0,0,0.22)');
      grad.addColorStop(0.35, 'rgba(255,255,255,0.28)');
      grad.addColorStop(0.75, 'rgba(0,0,0,0.08)');
      grad.addColorStop(1.0, 'rgba(0,0,0,0.34)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 256, 256);
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      this._hairTexCache = tex;
    }
    return this.track(new THREE.MeshStandardMaterial({
      color: new THREE.Color(hexColor || '#261813'),
      map: this._hairTexCache,
      bumpMap: this._hairTexCache,
      bumpScale: 0.012,
      roughness: 0.42,
      metalness: 0.14,
      envMapIntensity: 1.05
    }));
  }

  buildKevillynHair(colorHex, hairStyle = 'long') {
    const pivot = new THREE.Group();
    const hairMat = this.getHairMaterial(colorHex || '#241612');
    const tieMat = this.track(new THREE.MeshStandardMaterial({ color: '#7f1d1d', roughness: 0.65, metalness: 0.08 }));
    const style = (hairStyle === 'bun' || hairStyle === 'fade') ? hairStyle : 'long';

    // Sculpted layered hair crown hugging skull cleanly above eye level
    const crown = new THREE.Mesh(this.track(new THREE.SphereGeometry(0.101, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.64)), hairMat);
    crown.scale.set(0.95, 1.00, 1.04);
    crown.position.set(0, 0.114, 0.024);
    crown.castShadow = true;
    pivot.add(crown);

    // Back skull volume cap (smooth nape coverage)
    const backCap = new THREE.Mesh(this.track(new THREE.SphereGeometry(0.094, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.70)), hairMat);
    backCap.scale.set(0.92, 0.98, 0.94);
    backCap.position.set(0, 0.088, -0.018);
    backCap.rotation.x = -0.28;
    backCap.castShadow = true;
    pivot.add(backCap);

    // Soft flat parted bangs hugging forehead (no protruding side horns!)
    for (const side of [-1, 1]) {
      const bang = new THREE.Mesh(this.track(new THREE.CapsuleGeometry(0.022, 0.068, 6, 10)), hairMat);
      bang.scale.set(0.95, 0.9, 0.42);
      bang.position.set(side * 0.036, 0.130, 0.092);
      bang.rotation.set(0.22, side * 0.12, side * -0.38);
      bang.castShadow = true;
      pivot.add(bang);
    }

    const chains = [];
    const makeChain = (anchorPos, radii, segLen, basePitch, baseRoll, mass) => {
      const segs = [];
      let parent = pivot;
      for (let i = 0; i < radii.length; i++) {
        const g = new THREE.Group();
        if (i === 0) g.position.copy(anchorPos);
        else g.position.set(0, -segLen[i - 1], 0);
        const rTop = radii[i][0], rBot = radii[i][1], h = segLen[i];
        const mesh = new THREE.Mesh(this.track(new THREE.CylinderGeometry(rTop, rBot, h, 10)), hairMat);
        mesh.position.y = -h * 0.5;
        mesh.scale.set(1.18, 1.0, 0.72);
        mesh.castShadow = true;
        g.add(mesh);
        if (i === radii.length - 1) {
          const tip = new THREE.Mesh(this.track(new THREE.ConeGeometry(rBot, h * 0.45, 9)), hairMat);
          tip.rotation.x = Math.PI;
          tip.scale.set(1.15, 1.0, 0.7);
          tip.position.y = -h - h * 0.2;
          tip.castShadow = true;
          g.add(tip);
        }
        g.rotation.set(i === 0 ? basePitch : 0.04, 0, i === 0 ? baseRoll : 0);
        parent.add(g);
        segs.push(g);
        parent = g;
      }
      chains.push({ segs, basePitch, baseRoll, mass });
    };

    if (style === 'bun') {
      // High messy-chic bun + hair tie + two framing face wisps
      const tie = new THREE.Mesh(this.track(new THREE.TorusGeometry(0.036, 0.009, 8, 14)), tieMat);
      tie.position.set(0, 0.145, -0.055);
      tie.rotation.x = Math.PI * 0.35;
      const bun = new THREE.Mesh(this.track(new THREE.SphereGeometry(0.058, 14, 12)), hairMat);
      bun.scale.set(1.05, 0.92, 1.0);
      bun.position.set(0, 0.165, -0.088);
      bun.castShadow = true;
      pivot.add(tie, bun);
      makeChain(new THREE.Vector3(-0.082, 0.088, 0.055), [[0.017, 0.014], [0.014, 0.009]], [0.075, 0.068], 0.08, 0.14, 0.8);
      makeChain(new THREE.Vector3(0.082, 0.088, 0.055), [[0.017, 0.014], [0.014, 0.009]], [0.075, 0.068], 0.08, -0.14, 0.8);
    } else if (style === 'fade') {
      // Sleek layered bob with light side sway
      makeChain(new THREE.Vector3(0, 0.055, -0.068), [[0.056, 0.048], [0.048, 0.036]], [0.065, 0.058], 0.18, 0, 1.0);
      makeChain(new THREE.Vector3(-0.086, 0.078, 0.015), [[0.026, 0.022], [0.022, 0.014]], [0.068, 0.058], 0.08, 0.12, 0.9);
      makeChain(new THREE.Vector3(0.086, 0.078, 0.015), [[0.026, 0.022], [0.022, 0.014]], [0.068, 0.058], 0.08, -0.12, 0.9);
    } else {
      // Long layered ponytail with burgundy hair tie + 3 multi-segment physics strands
      const tie = new THREE.Mesh(this.track(new THREE.TorusGeometry(0.033, 0.009, 8, 16)), tieMat);
      tie.position.set(0, 0.098, -0.066);
      tie.rotation.x = Math.PI * 0.46;
      pivot.add(tie);
      // Main central ponytail (4 segments, draped cleanly behind backpack!)
      makeChain(
        new THREE.Vector3(0, 0.092, -0.078),
        [[0.036, 0.048], [0.048, 0.042], [0.042, 0.028], [0.028, 0.012]],
        [0.09, 0.10, 0.095, 0.08],
        0.24,
        0,
        1.0
      );
      // Two layered outer back wisps flanking ponytail
      makeChain(
        new THREE.Vector3(-0.034, 0.084, -0.070),
        [[0.022, 0.025], [0.025, 0.020], [0.020, 0.010]],
        [0.085, 0.09, 0.08],
        0.20,
        0.12,
        0.85
      );
      makeChain(
        new THREE.Vector3(0.034, 0.084, -0.070),
        [[0.022, 0.025], [0.025, 0.020], [0.020, 0.010]],
        [0.085, 0.09, 0.08],
        0.20,
        -0.12,
        0.85
      );
      // Subtle cheek-framing front strands tucked close to jawline
      makeChain(new THREE.Vector3(-0.066, 0.074, 0.056), [[0.013, 0.011], [0.011, 0.007]], [0.068, 0.062], 0.06, 0.06, 0.65);
      makeChain(new THREE.Vector3(0.066, 0.074, 0.056), [[0.013, 0.011], [0.011, 0.007]], [0.068, 0.062], 0.06, -0.06, 0.65);
    }

    this.modelHolder.add(pivot);
    return { pivot, chains, style };
  }

  buildClothingDetails() {
    const g = new THREE.Group();
    const beltGroup = new THREE.Group();
    const key = resolveModelKey(this.config);
    const h = AVATAR_MODELS[key]?.height || 1.72;
    const s = h / 1.69;
    const beltMat = this.tx?.getLeatherMaterial?.('#2d2018', 2, 1)
      || this.track(new THREE.MeshStandardMaterial({ color: '#2d2018', roughness: 0.58, metalness: 0.1 }));
    const metalMat = this.track(new THREE.MeshStandardMaterial({ color: '#9ca3af', roughness: 0.56, metalness: 0.38 }));
    const pouchMat = this.tx?.getFabricMaterial?.('#383c36', 1, 1)
      || this.track(new THREE.MeshStandardMaterial({ color: '#383c36', roughness: 0.85, metalness: 0.05 }));

    // Tailored leather belt hugging real GLB waist tightly (follows Hips bone in update!)
    // Measured real waist bounds in Idle at y=0.86:
    //   Kevillyn: xRad=0.1486, zRad=0.1247, zMid=-0.0039
    //   Millon:   xRad=0.1468, zRad=0.1187, zMid=-0.0012
    const xRad = (key === 'female' ? 0.149 : 0.147) * (h / (key === 'female' ? 1.66 : 1.72));
    const zRad = (key === 'female' ? 0.103 : 0.098) * (h / (key === 'female' ? 1.66 : 1.72));
    const zMid = (key === 'female' ? -0.014 : -0.012) * (h / (key === 'female' ? 1.66 : 1.72));
    const beltY = 0.862 * (h / (key === 'female' ? 1.66 : 1.72));
    const belt = new THREE.Mesh(this.track(new THREE.TorusGeometry(1.0, 0.068, 8, 28)), beltMat);
    belt.rotation.x = Math.PI * 0.5;
    belt.scale.set(xRad, zRad, 0.145);
    const buckle = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.034 * s, 0.026 * s, 0.012 * s)), metalMat);
    buckle.position.set(0, 0, zRad + 0.006);
    const hipPouch = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.038 * s, 0.068 * s, 0.058 * s)), pouchMat);
    hipPouch.position.set(-(xRad + 0.014), -0.016 * s, 0.006);
    const hipFlap = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.042 * s, 0.018 * s, 0.062 * s)), beltMat);
    hipFlap.position.set(-(xRad + 0.014), 0.014 * s, 0.006);
    beltGroup.add(belt, buckle, hipPouch, hipFlap);
    beltGroup.position.set(0, beltY, zMid);
    this._beltGroup = beltGroup;
    g.add(beltGroup);
    return g;
  }

  buildPlaceholder() {
    this.clearModel();
    const body = new THREE.Mesh(
      this.track(new THREE.CapsuleGeometry(0.21, 1.05, 6, 10)),
      this.track(new THREE.MeshStandardMaterial({ color: this.config.shirtColor || '#2d3238', roughness: 0.78 }))
    );
    body.position.y = 0.86;
    body.castShadow = true;
    const head = new THREE.Mesh(
      this.track(new THREE.SphereGeometry(0.14, 12, 12)),
      this.track(new THREE.MeshStandardMaterial({ color: this.config.skinTone || '#d8a686', roughness: 0.62 }))
    );
    head.position.y = 1.62;
    this.modelHolder.add(body, head);
  }

  async loadRealModel() {
    const key = resolveModelKey(this.config);
    const spec = AVATAR_MODELS[key];
    const seq = ++this.loadSeq;

    const gltf = await preloadAvatarModel(key);
    if (seq !== this.loadSeq) return;
    if (!gltf) {
      this.buildPlaceholder();
      return;
    }

    this.clearModel();
    this.loadedKey = key;

    const instance = SkeletonUtils.clone(gltf.scene);
    instance.rotation.y = spec.rotY || 0;

    // Normalize scale & align feet strictly at y = 0
    instance.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(instance);
    const size = new THREE.Vector3();
    box.getSize(size);
    const scale = size.y > 0.001 ? spec.height / size.y : 1;
    instance.scale.setScalar(scale);

    instance.updateMatrixWorld(true);
    const scaledBox = new THREE.Box3().setFromObject(instance);
    instance.position.y -= scaledBox.min.y;
    const center = new THREE.Vector3();
    scaledBox.getCenter(center);
    instance.position.x -= center.x;
    instance.position.z -= center.z;

    this.instance = instance;
    this.modelHolder.add(instance);
    this.modelHolder.position.y = 0;

    instance.traverse((obj) => {
      if (obj.isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
        if (!obj.userData._origMat) obj.userData._origMat = obj.material;
      }
      if (obj.isBone) {
        const n = obj.name.toLowerCase();
        const nc = n.replace(/[^a-z0-9]/g, '');
        if (!this.bones.head && n.includes('head') && !n.includes('end') && !n.includes('top')) this.bones.head = obj;
        if (!this.bones.hips && (nc === 'hips' || nc === 'pelvis')) this.bones.hips = obj;
        if (!this.bones.abdomen && (nc === 'abdomen' || nc === 'spine' || nc === 'spine1')) this.bones.abdomen = obj;
        if (!this.bones.torso && (nc === 'torso' || nc === 'upperchest' || nc === 'chest' || nc === 'spine2')) {
          this.bones.torso = obj;
        }
        if (!this.bones.spineFallback && (nc === 'spine1' || nc === 'spine' || nc === 'abdomen')) {
          this.bones.spineFallback = obj;
        }
        if (!this.bones.rightHand && (
          nc.includes('middlehandr') || nc.includes('righthand') || nc === 'handr' || nc === 'rhand' || nc.includes('wristr') || nc === 'fingersr'
        ) && !nc.includes('end') && !nc.includes('thumb') && !nc.includes('index') && !nc.includes('ring') && !nc.includes('pinky')) {
          this.bones.rightHand = obj;
        }
        if (!this.bones.leftHand && (
          nc.includes('middlehandl') || nc.includes('lefthand') || nc === 'handl' || nc === 'lhand' || nc.includes('wristl') || nc === 'fingersl'
        ) && !nc.includes('end') && !nc.includes('thumb') && !nc.includes('index') && !nc.includes('ring') && !nc.includes('pinky')) {
          this.bones.leftHand = obj;
        }
        if (!this.bones.rightFore && (nc.includes('lowerarmr') || nc.includes('forearmr') || nc.includes('rightforearm') || nc === 'rforearm')) {
          this.bones.rightFore = obj;
        }
        if (!this.bones.leftFore && (nc.includes('lowerarml') || nc.includes('forearml') || nc.includes('leftforearm') || nc === 'lforearm')) {
          this.bones.leftFore = obj;
        }
        if (!this.bones.rightUpperArm && (nc.includes('upperarmr') || nc.includes('rightarm') || nc === 'rupperarm')) this.bones.rightUpperArm = obj;
        if (!this.bones.fingersR && nc === 'fingersr') this.bones.fingersR = obj;
        if (!this.bones.thumb1R && nc === 'thumb1r') this.bones.thumb1R = obj;
        if (!this.bones.upperLegL && (nc.includes('upperlegl') || nc.includes('leftupleg') || nc === 'thighl')) this.bones.upperLegL = obj;
        if (!this.bones.upperLegR && (nc.includes('upperlegr') || nc.includes('rightupleg') || nc === 'thighr')) this.bones.upperLegR = obj;
        if (!this.bones.lowerLegL && (nc.includes('lowerlegl') || nc.includes('leftleg') || nc === 'shinl')) this.bones.lowerLegL = obj;
        if (!this.bones.lowerLegR && (nc.includes('lowerlegr') || nc.includes('rightleg') || nc === 'shinr')) this.bones.lowerLegR = obj;
        if (!this.bones.lowerLegLEnd && nc === 'lowerleglend') this.bones.lowerLegLEnd = obj;
        if (!this.bones.lowerLegREnd && nc === 'lowerlegrend') this.bones.lowerLegREnd = obj;
        if (!this.bones.footL && (nc === 'footl' || nc.includes('leftfoot'))) this.bones.footL = obj;
        if (!this.bones.footR && (nc === 'footr' || nc.includes('rightfoot'))) this.bones.footR = obj;
      }
    });

    // Measure rest-pose foot height so crouch always clamps soles cleanly at y = 0 (never sinking into floor!)
    this.modelHolder.updateMatrixWorld(true);
    const fp = new THREE.Vector3();
    const footYs = [];
    for (const fb of [this.bones.footL, this.bones.footR]) {
      if (fb) {
        fb.getWorldPosition(fp);
        this.modelHolder.worldToLocal(fp);
        footYs.push(fp.y);
      }
    }
    this._restFootY = footYs.length ? Math.min(...footYs) : 0.06;

    this.applyTintAndAccessories();

    if (gltf.animations && gltf.animations.length > 0) {
      this.mixer = new THREE.AnimationMixer(instance);
      for (const [stateName, candidates] of Object.entries(spec.anims)) {
        const clip = findClip(gltf.animations, candidates);
        if (clip) {
          const action = this.mixer.clipAction(clip);
          if (stateName === 'death') {
            action.loop = THREE.LoopOnce;
            action.clampWhenFinished = true;
          } else {
            action.loop = THREE.LoopRepeat;
          }
          this.actions[stateName] = action;
        }
      }
      this.playClip('idle', 0);
    }
  }

  applyTintAndAccessories() {
    if (!this.instance) return;
    const cfg = this.config;
    const key = resolveModelKey(cfg);
    const spec = AVATAR_MODELS[key];

    if (this._accGroup) {
      this._accGroup.parent?.remove(this._accGroup);
      this._accGroup = null;
    }
    if (this.backpack) {
      this.backpack.parent?.remove(this.backpack);
      this.backpack = null;
    }
    if (this._shoulderLightGrp) {
      this._shoulderLightGrp.parent?.remove(this._shoulderLightGrp);
      this._shoulderLightGrp = null;
    }

    // Default Kevillyn keeps her original GLB bob haircut ("chanel");
    // extra procedural hair is only used when the player explicitly selects 'bun' or 'long'.
    const useCustomFemaleHair = key === 'female' && (cfg.hairStyle === 'bun' || cfg.hairStyle === 'long');

    this.instance.traverse((obj) => {
      if (!obj.isMesh) return;
      const orig = obj.userData._origMat || obj.material;
      if (!orig) return;

      const mats = Array.isArray(orig) ? orig : [orig];
      const isOriginalFemaleHair = key === 'female' && mats.some((m) => (m?.name || '').toLowerCase() === 'hair');
      if (useCustomFemaleHair && isOriginalFemaleHair) {
        obj.visible = false;
        return;
      }
      obj.visible = true;
      const nextMats = mats.map((m) => {
        const name = (m.name || '').toLowerCase();
        if (!spec.tintable) {
          const c = m.clone();
          c.envMapIntensity = 1.08;
          return this.track(c);
        }
        if (name.includes('skin')) return this.track(makeMatTint(m, cfg.skinTone, { roughness: 0.6, metalness: 0.02, envMapIntensity: 0.72 }));
        if (name.includes('hair')) {
          return this.track(makeMatTint(m, cfg.hairColor, {
            roughness: key === 'female' ? 0.56 : 0.72,
            metalness: key === 'female' ? 0.08 : 0.05,
            envMapIntensity: key === 'female' ? 0.95 : 0.75,
            boostWithMap: true
          }));
        }
        if (name.includes('eye')) return this.track(makeMatTint(m, cfg.eyeColor, { roughness: 0.14, metalness: 0.05, envMapIntensity: 1.4 }));
        if (name.includes('shirt') || name.includes('highlimbs')) {
          return this.track(makeMatTint(m, cfg.shirtColor, { roughness: 0.78, metalness: 0.04, envMapIntensity: 0.85, boostWithMap: true }));
        }
        if (name.includes('pants')) return this.track(makeMatTint(m, cfg.pantsColor, { roughness: 0.82, metalness: 0.04, boostWithMap: true }));
        if (name.includes('shoe') || name.includes('sock')) return this.track(makeMatTint(m, cfg.shoesColor, { roughness: 0.42, metalness: 0.14, boostWithMap: true }));
        if (name.includes('joints')) return this.track(makeMatTint(m, cfg.pantsColor || '#1f2937', { roughness: 0.45, metalness: 0.4 }));
        return this.track(m.clone());
      });

      obj.material = Array.isArray(orig) ? nextMats : nextMats[0];
    });

    const acc = cfg.accessory || 'none';
    const accGroup = new THREE.Group();
    this._accGroup = accGroup;
    const darkMat = this.tx?.getLeatherMaterial?.('#1f2228', 2, 2)
      || this.track(new THREE.MeshStandardMaterial({ color: '#1f2228', roughness: 0.48, metalness: 0.35, bumpMap: this.fabricBump, bumpScale: 0.014 }));
    const metalMat = this.tx?.getBrushedAluminumMaterial?.('#94a3b8', 0.25, 0.85)
      || this.track(new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.25, metalness: 0.85 }));

    if (acc === 'backpack') {
      this.backpack = this.buildTexturedBackpack();
      const backBone = this.bones.torso || this.bones.spineFallback;
      const h = spec?.height || 1.72;
      const s = h / 1.7;
      if (backBone && this.instance) {
        // Parent directly to the real Torso/Spine bone so the pack rises, tilts & rotates with every step!
        // Compute & cache the local transform once in rest pose (before mixer plays) so later outfit changes never drift.
        if (!this._backpackRestTransform) {
          this.modelHolder.updateMatrixWorld(true);
          this.backpack.scale.setScalar(s);
          this.backpack.position.set(0, (key === 'female' ? 1.192 : 1.205) * s, (key === 'female' ? -0.112 : -0.128) * s);
          this.backpack.rotation.set(0, 0, 0);
          this.modelHolder.add(this.backpack);
          this.modelHolder.updateMatrixWorld(true);
          backBone.attach(this.backpack);
          this._backpackRestTransform = {
            bone: backBone,
            pos: this.backpack.position.clone(),
            quat: this.backpack.quaternion.clone(),
            scale: this.backpack.scale.clone()
          };
        } else {
          const tr = this._backpackRestTransform;
          this.backpack.position.copy(tr.pos);
          this.backpack.quaternion.copy(tr.quat);
          this.backpack.scale.copy(tr.scale);
          tr.bone.add(this.backpack);
        }
      } else {
        this.backpack.scale.setScalar(s);
        this.backpack.position.set(0, 1.215 * s, -0.125 * s);
        accGroup.add(this.backpack);
      }
    } else if (acc === 'shoulderLight') {
      const body = new THREE.Mesh(this.track(new THREE.CylinderGeometry(0.025, 0.028, 0.12, 10)), metalMat);
      body.rotation.x = Math.PI * 0.5;
      const lens = new THREE.Mesh(this.track(new THREE.CircleGeometry(0.022, 10)), this.track(new THREE.MeshBasicMaterial({ color: '#fef9c3' })));
      lens.position.set(0, 0, 0.062);
      const slGrp = new THREE.Group();
      slGrp.add(body, lens);
      const chestBone = this.bones.torso || this.bones.spineFallback;
      const h = spec?.height || 1.72;
      const s = h / 1.7;
      if (chestBone && this.instance) {
        if (!this._shoulderLightRestTransform || this._shoulderLightRestTransform.bone !== chestBone) {
          this.modelHolder.updateMatrixWorld(true);
          slGrp.position.set(0.145 * s, 1.41 * s, 0.08 * s);
          slGrp.rotation.set(0, 0, 0);
          this.modelHolder.add(slGrp);
          this.modelHolder.updateMatrixWorld(true);
          chestBone.attach(slGrp);
          this._shoulderLightRestTransform = {
            bone: chestBone,
            pos: slGrp.position.clone(),
            quat: slGrp.quaternion.clone()
          };
        } else {
          const tr = this._shoulderLightRestTransform;
          slGrp.position.copy(tr.pos);
          slGrp.quaternion.copy(tr.quat);
          tr.bone.add(slGrp);
        }
      } else {
        slGrp.position.set(0.145 * s, 1.41 * s, 0.08 * s);
        accGroup.add(slGrp);
      }
      this._shoulderLightGrp = slGrp;
      this.flashlightMesh = slGrp;
      this.flashlightMesh.visible = this.flashlightVisible;
    } else if (acc === 'headphones') {
      const band = new THREE.Mesh(this.track(new THREE.TorusGeometry(0.1, 0.015, 8, 16, Math.PI)), darkMat);
      band.position.set(0, 1.42, 0.02);
      band.rotation.x = Math.PI * 0.45;
      accGroup.add(band);
    } else if (acc === 'glasses') {
      const frame = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.16, 0.045, 0.04)), darkMat);
      frame.position.set(0, 1.59, 0.11);
      accGroup.add(frame);
    } else if (acc === 'mask') {
      const mask = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.12, 0.075, 0.065)), darkMat);
      mask.position.set(0, 1.52, 0.095);
      accGroup.add(mask);
    } else if (acc === 'badge') {
      const card = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.06, 0.085, 0.01)), this.track(new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.4 })));
      card.position.set(-0.09, 1.24, 0.14);
      accGroup.add(card);
    }

    this.modelHolder.add(accGroup);

    // Rebuild layered physics hair for Kevillyn
    if (this._hairRig?.pivot) {
      this._hairRig.pivot.parent?.remove(this._hairRig.pivot);
      this._hairRig = null;
    }
    if (useCustomFemaleHair) {
      this._hairRig = this.buildKevillynHair(cfg.hairColor, cfg.hairStyle);
    }
    // Clothing details (belt + utility pouch + pendant)
    if (this._clothingGroup) {
      this._clothingGroup.parent?.remove(this._clothingGroup);
      this._clothingGroup = null;
    }
    if (this._beltGroup) {
      this._beltGroup.parent?.remove(this._beltGroup);
      this._beltGroup = null;
    }
    if (key === 'female' || key === 'male') {
      this._clothingGroup = this.buildClothingDetails();
      this.modelHolder.add(this._clothingGroup);
      // Parent belt to Hips (waistband of shorts) so it never tilts forward out of the waistband during crouch!
      const waistBone = this.bones.hips || this.bones.abdomen;
      if (waistBone && this._beltGroup && this.instance) {
        if (!this._beltRestTransform || this._beltRestTransform.bone !== waistBone) {
          this.modelHolder.updateMatrixWorld(true);
          waistBone.attach(this._beltGroup);
          this._beltRestTransform = {
            bone: waistBone,
            pos: this._beltGroup.position.clone(),
            quat: this._beltGroup.quaternion.clone(),
            scale: this._beltGroup.scale.clone()
          };
        } else {
          const tr = this._beltRestTransform;
          this._beltGroup.parent?.remove(this._beltGroup);
          this._beltGroup.position.copy(tr.pos);
          this._beltGroup.quaternion.copy(tr.quat);
          this._beltGroup.scale.copy(tr.scale);
          tr.bone.add(this._beltGroup);
        }
      }
    }

    // Lanterna 3D real na mão direita (visível no editor e em 3ª pessoa, independente do acessório)
    if (!this.handFlashlight) {
      const fl = this.buildHandFlashlight();
      this.handFlashlight = fl;
      this.attachFlashlightToRightHand(fl);
    }
    this.setFlashlightVisible(this.flashlightVisible);
    this.setFlashlightOn(this.flashlightOn);
    if (this.radioVisible) {
      this.attachWalkieTalkieToRightHand();
    }
  }

  attachFlashlightToRightHand(fl) {
    // Orient the flashlight properly inside the right hand pointing FORWARD (+Z of avatar),
    // never sideways or floating far outside the wrist!
    const handBone = this.bones.rightHand || this.bones.rightFore;
    if (!handBone || !this.instance) {
      fl.position.set(0.25, 0.96, 0.16);
      fl.rotation.set(0, 0, 0);
      this.modelHolder.add(fl);
      return;
    }
    // Put flashlight cleanly in the character's handSpace using modelHolder as parent,
    // and track the right hand bone world position every frame in update() so it NEVER points sideways!
    this._handFlashTracked = true;
    fl.position.set(0.24, 0.96, 0.16);
    fl.rotation.set(0, 0, 0);
    this.modelHolder.add(fl);
  }

  playClip(name, fade = 0.22) {
    if (!this.mixer) return;
    let targetName = name;
    if (!this.actions[targetName]) {
      if (targetName === 'sprint') targetName = 'run';
      else if (targetName === 'crouch') targetName = 'walk';
      else if (targetName === 'scared') targetName = 'idle';
      else targetName = 'idle';
    }
    const next = this.actions[targetName];
    if (!next || next === this.currentAction) return;
    next.reset().setEffectiveWeight(1).fadeIn(fade).play();
    if (this.currentAction) this.currentAction.fadeOut(fade);
    this.currentAction = next;
    this.currentActionName = targetName;
  }

  triggerAction(type, duration = 0.65) {
    this.actionType = type;
    this.actionTimer = duration;
    if (type === 'die') this.playClip('death', 0.18);
    else if (type === 'jump') this.playClip('jump', 0.12);
  }

  update(dt, state = 'idle', speed = 0, lookYaw = 0, lookPitch = 0) {
    this.state = state;
    this.speed = speed;
    this.animTime += dt;
    this.headYaw += (lookYaw - this.headYaw) * Math.min(1, dt * 10);
    this.headPitch += (lookPitch - this.headPitch) * Math.min(1, dt * 10);

    if (this.actionTimer > 0) {
      this.actionTimer -= dt;
      if (this.actionTimer <= 0) this.actionType = null;
    }

    let desired = state;
    if (this.actionType === 'die' || state === 'die') desired = 'death';
    else if (this.actionType === 'jump' || state === 'jump') desired = 'jump';
    else if (state === 'sprint' || speed > 5.0) desired = 'run';
    else if (state === 'run' || speed > 3.2) desired = 'run';
    else if (state === 'crouch') desired = speed > 0.2 ? 'walk' : 'idle';
    else if (state === 'walk' || speed > 0.25) desired = 'walk';
    else desired = 'idle';

    this.playClip(desired, desired === 'jump' ? 0.1 : 0.22);

    // Restore post-mixer bone rotations from previous frame so procedural offsets NEVER accumulate!
    if (this._procBoneBackup) {
      for (const [b, q, p] of this._procBoneBackup) {
        b.quaternion.copy(q);
        if (p) b.position.copy(p);
      }
      this._procBoneBackup = null;
    }

    if (this.mixer) {
      const rate = desired === 'run'
        ? (state === 'sprint' ? 1.62 : 1.15)
        : (state === 'crouch' ? (speed > 0.2 ? 0.62 : 0.65) : (desired === 'walk' ? Math.max(0.75, Math.min(1.42, speed / 2.15)) : 1.0));
      if (this.currentAction) this.currentAction.setEffectiveTimeScale(rate);
      this.mixer.update(dt);
    }

    // Capture clean post-mixer pose before applying procedural crouch / radio overlays
    const saveBackup = (b) => {
      if (!b) return;
      if (!this._procBoneBackup) this._procBoneBackup = [];
      this._procBoneBackup.push([b, b.quaternion.clone(), b.position.clone()]);
    };

    // Realistic skeletal crouch with knees/hips bent & feet STRICTLY anchored at y >= 0 (never sinking!)
    const targetCrouch = state === 'crouch' ? 1 : 0;
    this.crouchBlend += (targetCrouch - this.crouchBlend) * Math.min(1, dt * 10);
    this.modelHolder.scale.y = 1;
    if (this.crouchBlend > 0.005) {
      const c = this.crouchBlend;
      for (const b of [
        this.bones.upperLegL, this.bones.upperLegR,
        this.bones.lowerLegL, this.bones.lowerLegR,
        this.bones.abdomen, this.bones.torso, this.bones.head
      ]) saveBackup(b);
      // Symmetric anatomical squat (zero duplicate upperLegL offset!):
      //   UpperLeg rotate -X swings knee FORWARD (+Z)
      //   LowerLeg rotate +X swings shin BACKWARD (-Z) under hips
      if (this.bones.upperLegL) this.bones.upperLegL.rotation.x -= 0.56 * c;
      if (this.bones.upperLegR) this.bones.upperLegR.rotation.x -= 0.56 * c;
      if (this.bones.lowerLegL) this.bones.lowerLegL.rotation.x += 1.06 * c;
      if (this.bones.lowerLegR) this.bones.lowerLegR.rotation.x += 1.06 * c;
      if (this.bones.abdomen) this.bones.abdomen.rotation.x += 0.18 * c;
      if (this.bones.torso) this.bones.torso.rotation.x += 0.10 * c;
      if (this.bones.head) this.bones.head.rotation.x -= 0.22 * c;
      // Snap IK foot bones (children of root Bone, NOT LowerLeg!) to real bent ankle positions
      // while keeping their natural Idle flat-on-floor orientation intact!
      this.modelHolder.position.y = 0;
      this.modelHolder.updateMatrixWorld(true);
      const ankleWP = new THREE.Vector3();
      for (const [footBone, ankleBone] of [
        [this.bones.footL, this.bones.lowerLegLEnd],
        [this.bones.footR, this.bones.lowerLegREnd]
      ]) {
        if (footBone && ankleBone && footBone.parent) {
          saveBackup(footBone);
          ankleBone.getWorldPosition(ankleWP);
          footBone.parent.worldToLocal(ankleWP);
          footBone.position.copy(ankleWP);
        }
      }
      // Measure lowest foot bone after knee bend and seat soles EXACTLY on floor y = 0.0
      this.modelHolder.updateMatrixWorld(true);
      const fp = new THREE.Vector3();
      let minFootY = Infinity;
      for (const fb of [this.bones.footL, this.bones.footR]) {
        if (fb) {
          fb.getWorldPosition(fp);
          this.modelHolder.worldToLocal(fp);
          if (fp.y < minFootY) minFootY = fp.y;
        }
      }
      if (Number.isFinite(minFootY)) {
        // Seat lowest foot EXACTLY at restFootY (soles resting cleanly on y = 0.0, neither floating nor sinking!)
        const delta = this._restFootY - minFootY;
        this.modelHolder.position.y = THREE.MathUtils.clamp(delta, -0.52, 0.35);
      } else {
        this.modelHolder.position.y = 0;
      }
    } else {
      this.modelHolder.position.y = 0;
    }
    const lean = state === 'sprint' ? 0.12 : (0.04 * this.crouchBlend);
    this.modelHolder.rotation.x = THREE.MathUtils.lerp(this.modelHolder.rotation.x, lean, Math.min(1, dt * 8));

    // Raise right forearm naturally when Millon checks the walkie-talkie & pulse LED!
    if (this.walkieTalkie && this.radioVisible) {
      const r = this.radioRaise;
      if (r > 0.01) {
        saveBackup(this.bones.rightUpperArm);
        saveBackup(this.bones.rightFore);
        saveBackup(this.bones.rightHand);
        saveBackup(this.bones.fingersR);
        saveBackup(this.bones.thumb1R);
        // Bring right elbow slightly forward and lift forearm horizontal at chest/belly height
        if (this.bones.rightUpperArm) {
          this.bones.rightUpperArm.rotation.x -= 0.50 * r;
          this.bones.rightUpperArm.rotation.z += 0.12 * r;
        }
        if (this.bones.rightFore) {
          this.bones.rightFore.rotation.x -= 1.10 * r;
          this.bones.rightFore.rotation.z += 0.14 * r;
        }
        // Supinate palm UP & slightly FORWARD (open cupped palm facing UP so radio lies FLAT inside it!)
        // Measured via solve_palm_up.mjs: mhY = +1.20 -> palmIn = [-0.15, +0.80, +0.58], curlDir = -X.
        if (this.bones.rightHand) {
          this.bones.rightHand.rotateOnAxis(new THREE.Vector3(0, 1, 0), 1.20 * r);
          this.bones.rightHand.rotateOnAxis(new THREE.Vector3(1, 0, 0), -0.26 * r);
        }
        if (this.bones.fingersR) {
          this.bones.fingersR.rotateOnAxis(new THREE.Vector3(1, 0, 0), -0.38 * r);
        }
        if (this.bones.thumb1R) {
          this.bones.thumb1R.rotateOnAxis(new THREE.Vector3(0, 0, 1), -0.18 * r);
        }
      }
      // Seat the walkie-talkie LYING FLAT INSIDE the open palm (INNER side = -Z of MiddleHandR),
      // with back face resting on the inner palm and LCD CH 09 + red LED facing UP (never on top of fingers or back of hand!).
      if (this.walkieTalkie.parent && this.walkieTalkie.parent.isBone) {
        this.modelHolder.updateMatrixWorld(true);
        const handBone = this.walkieTalkie.parent;
        const handWQ = new THREE.Quaternion();
        handBone.getWorldQuaternion(handWQ);
        // Basis from the real hand bone:
        //   palmOut (+Z local) = back of hand
        //   palmIn  (-Z local) = INNER palm face (where the radio MUST lie!)
        //   alongFingers (+Y local) = wrist -> fingertips
        //   thumbSide (+X local) = side axis across palm
        const palmIn = new THREE.Vector3(0, 0, -1).applyQuaternion(handWQ).normalize();
        const alongFingers = new THREE.Vector3(0, 1, 0).applyQuaternion(handWQ).normalize();
        // Right-handed basis: radio +Z (LCD/LED front) = palmIn (UP out of palm)
        //                     radio +Y (length/antenna) = alongFingers (along the lying hand)
        //                     radio +X (width) = alongFingers x palmIn
        const radioZ = palmIn.clone();
        const radioY = alongFingers.clone();
        const radioX = new THREE.Vector3().crossVectors(radioY, radioZ).normalize();
        radioY.crossVectors(radioZ, radioX).normalize();
        const rotMat = new THREE.Matrix4().makeBasis(radioX, radioY, radioZ);
        const desiredWQ = new THREE.Quaternion().setFromRotationMatrix(rotMat);
        // Local offset inside parent bone: center radio along middle of palm & rest BACK face on inner palm skin
        // (half radio thickness = 0.024 * 0.92 = 0.022m + ~0.009m palm half-thickness = ~0.031m)
        const handWP = new THREE.Vector3();
        handBone.getWorldPosition(handWP);
        const radioWP = handWP.clone()
          .addScaledVector(alongFingers, 0.042)
          .addScaledVector(palmIn, 0.040)
          .addScaledVector(radioX, 0.004);
        this.walkieTalkie.quaternion.copy(handWQ.clone().invert().multiply(desiredWQ));
        handBone.worldToLocal(radioWP);
        this.walkieTalkie.position.copy(radioWP);
      }
      if (this._radioLedMat && this._radioLedLight) {
        const freq = this.radioAlert ? 26 : 11;
        const on = Math.sin(this.animTime * freq) > (this.radioAlert ? -0.15 : 0.15);
        this._radioLedMat.emissiveIntensity = on ? (this.radioAlert ? 5.2 : 2.6) : 0.25;
        this._radioLedLight.intensity = on ? (this.radioAlert ? 2.4 : 0.8) : 0.06;
      }
    }

    // Keep hand flashlight firmly anchored in the palm of the right hand and aimed forward!
    if (this._handFlashTracked && this.handFlashlight && this.flashlightVisible) {
      const handBone = this.bones.rightHand || this.bones.rightFore;
      if (handBone) {
        this.root.updateMatrixWorld(true);
        const wp = new THREE.Vector3();
        handBone.getWorldPosition(wp);
        this.modelHolder.worldToLocal(wp);
        // Small forward grip offset so handle sits snugly inside the closed fingers
        this.handFlashlight.position.set(wp.x, wp.y - 0.01, wp.z + 0.035);
        const pitch = THREE.MathUtils.clamp(-this.headPitch * 0.5, -0.45, 0.45);
        const sway = (state === 'walk' || state === 'sprint') ? Math.sin(this.animTime * 6.5) * 0.05 : 0;
        this.handFlashlight.rotation.set(pitch + sway, this.headYaw * 0.22, 0);
      }
    }

    // Keep belt & hip pouch anchored to the moving Hips bone so it never floats during Walk/Idle!
    // Belt & hip pouch are directly parented to Abdomen/Hips bone via attach() in applyTintAndAccessories().

    // Lightweight spring-pendulum hair physics anchored to head bone (zero clipping against backpack!)
    this.updateHairPhysics(dt, state, speed);
  }

  updateHairPhysics(dt, state, speed) {
    if (!this._hairRig || !this.bones.head || !this.instance) return;
    const hDt = Math.min(0.05, Math.max(0.001, dt || 0.016));
    this.root.updateMatrixWorld(true);
    const wp = new THREE.Vector3();
    const wq = new THREE.Quaternion();
    this.bones.head.getWorldPosition(wp);
    this.bones.head.getWorldQuaternion(wq);
    this.modelHolder.worldToLocal(wp);
    const holderInvQ = new THREE.Quaternion();
    this.modelHolder.getWorldQuaternion(holderInvQ).invert();
    const localQ = holderInvQ.multiply(wq);

    // Subtle head orientation extraction without destabilizing hair crown
    this._hairRig.pivot.position.set(wp.x, wp.y, wp.z);
    this._hairRig.pivot.quaternion.copy(localQ);

    const hs = this._hairState;
    const curYaw = this.root.rotation.y || 0;
    const curY = this.root.position.y || 0;
    if (!hs.init) {
      hs.prevYaw = curYaw;
      hs.prevY = curY;
      hs.init = true;
    }
    let dyaw = curYaw - hs.prevYaw;
    while (dyaw > Math.PI) dyaw -= Math.PI * 2;
    while (dyaw < -Math.PI) dyaw += Math.PI * 2;
    const vy = THREE.MathUtils.clamp((curY - hs.prevY) / hDt, -6, 6);
    hs.prevYaw = curYaw;
    hs.prevY = curY;

    // Target angles driven by movement speed, jumps, crouch & turning inertia
    const spdNorm = THREE.MathUtils.clamp(speed / 5.2, 0, 1.3);
    const hasPack = (this.config.accessory || 'none') === 'backpack';
    const minBackLift = hasPack ? 0.06 : 0.0;
    const targetPitch = minBackLift + spdNorm * 0.36 + (state === 'crouch' ? 0.14 : 0) - vy * 0.06 + Math.sin(this.animTime * (4.2 + spdNorm * 4.6)) * (0.045 + spdNorm * 0.095);
    const targetRoll = THREE.MathUtils.clamp(dyaw * 3.8, -0.42, 0.42) + Math.sin(this.animTime * (2.6 + spdNorm * 3.2)) * (0.03 + spdNorm * 0.075);

    // Damped spring integration (always stable!)
    const stiff = 26.0, damp = 6.2;
    hs.pitchVel += ((targetPitch - hs.pitch) * stiff - hs.pitchVel * damp) * hDt;
    hs.rollVel += ((targetRoll - hs.roll) * stiff - hs.rollVel * damp) * hDt;
    hs.pitch = THREE.MathUtils.clamp(hs.pitch + hs.pitchVel * hDt, -0.05, 0.95);
    hs.roll = THREE.MathUtils.clamp(hs.roll + hs.rollVel * hDt, -0.5, 0.5);

    for (let cIdx = 0; cIdx < this._hairRig.chains.length; cIdx++) {
      const ch = this._hairRig.chains[cIdx];
      for (let i = 0; i < ch.segs.length; i++) {
        const seg = ch.segs[i];
        const wave = Math.sin(this.animTime * (3.6 + spdNorm * 3.8) - i * 0.95 + cIdx * 0.7) * (0.032 + spdNorm * 0.075);
        const wFactor = (0.45 + i * 0.25) * ch.mass;
        if (i === 0) {
          const pClamp = ch.basePitch > 0.2 ? Math.max(ch.basePitch + minBackLift * 0.5, ch.basePitch + hs.pitch * wFactor) : ch.basePitch + hs.pitch * 0.28;
          seg.rotation.x = THREE.MathUtils.clamp(pClamp, 0.02, 1.15);
          seg.rotation.z = THREE.MathUtils.clamp(ch.baseRoll + hs.roll * wFactor * 0.55 + wave * 0.5, -0.65, 0.65);
        } else {
          seg.rotation.x = THREE.MathUtils.clamp(0.05 + hs.pitch * 0.22 * (i * 0.55) + wave * 0.65, -0.25, 0.58);
          seg.rotation.z = THREE.MathUtils.clamp(hs.roll * 0.28 * wFactor + wave, -0.45, 0.45);
        }
      }
    }
  }

  dispose() {
    this.clearModel();
  }
}
