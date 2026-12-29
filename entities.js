import * as THREE from 'three';
import { GLTFLoader } from './GLTFLoader.js';
import * as SkeletonUtils from './SkeletonUtils.js';

const ENTITY_MODELS = {
  stalker: './zombie_rotten.glb',
  listener: './zombie_brute.glb'
};

function pickEntityClip(clips, names) {
  if (!clips || !clips.length) return null;
  for (const want of names) {
    const wl = want.toLowerCase();
    const exact = clips.find((c) => c.name.toLowerCase() === wl);
    if (exact) return exact;
    const part = clips.find((c) => c.name.toLowerCase().includes(wl));
    if (part) return part;
  }
  return clips[0];
}

const _loader = new GLTFLoader();
const _cache = new Map();
const _loading = new Map();

export function preloadEntityModel(kind) {
  const url = ENTITY_MODELS[kind];
  if (!url) return Promise.resolve(null);
  if (_cache.has(url)) return Promise.resolve(_cache.get(url));
  if (_loading.has(url)) return _loading.get(url);
  const p = new Promise((resolve) => {
    _loader.load(
      url,
      (gltf) => {
        _cache.set(url, gltf);
        _loading.delete(url);
        resolve(gltf);
      },
      undefined,
      () => {
        _loading.delete(url);
        resolve(null);
      }
    );
  });
  _loading.set(url, p);
  return p;
}

function findPathAStar(grid, lowGrid, cols, rows, start, goal, maxNodes = 320) {
  const key = (x, z) => `${x},${z}`;
  if (goal.x < 0 || goal.z < 0 || goal.x >= cols || goal.z >= rows) return [];
  if (grid[goal.z][goal.x] === 1 || (lowGrid && lowGrid[goal.z]?.[goal.x] === 1)) return [];

  const open = [{ x: start.x, z: start.z, g: 0, f: Math.abs(goal.x - start.x) + Math.abs(goal.z - start.z) }];
  const came = new Map();
  const gScore = new Map([[key(start.x, start.z), 0]]);
  const closed = new Set();
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];

  let iterations = 0;
  while (open.length > 0 && iterations++ < maxNodes) {
    let bestIdx = 0;
    for (let i = 1; i < open.length; i++) if (open[i].f < open[bestIdx].f) bestIdx = i;
    const cur = open.splice(bestIdx, 1)[0];
    const ck = key(cur.x, cur.z);
    if (cur.x === goal.x && cur.z === goal.z) {
      const path = [];
      let k = ck;
      while (came.has(k)) {
        const [px, pz] = k.split(',').map(Number);
        path.push({ x: px, z: pz });
        k = came.get(k);
      }
      return path.reverse();
    }
    closed.add(ck);

    for (const [dx, dz] of dirs) {
      const nx = cur.x + dx;
      const nz = cur.z + dz;
      if (nx < 0 || nz < 0 || nx >= cols || nz >= rows) continue;
      if (grid[nz][nx] === 1) continue;
      if (lowGrid && lowGrid[nz]?.[nx] === 1) continue;
      const nk = key(nx, nz);
      if (closed.has(nk)) continue;
      const ng = cur.g + 1;
      if (ng < (gScore.get(nk) ?? Infinity)) {
        came.set(nk, ck);
        gScore.set(nk, ng);
        const f = ng + Math.abs(goal.x - nx) + Math.abs(goal.z - nz);
        const existing = open.find((o) => o.x === nx && o.z === nz);
        if (existing) { existing.g = ng; existing.f = f; }
        else open.push({ x: nx, z: nz, g: ng, f });
      }
    }
  }
  return [];
}

function hasLineOfSight(grid, lowGrid, cols, rows, cellSize, x0, z0, x1, z1) {
  const dx = x1 - x0;
  const dz = z1 - z0;
  const dist = Math.hypot(dx, dz);
  const steps = Math.ceil(dist / (cellSize * 0.25));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const gx = Math.floor((x0 + dx * t) / cellSize);
    const gz = Math.floor((z0 + dz * t) / cellSize);
    if (gx < 0 || gz < 0 || gx >= cols || gz >= rows) return false;
    if (grid[gz][gx] === 1) return false;
    if (lowGrid && lowGrid[gz]?.[gx] === 1) return false;
  }
  return true;
}

export class HorrorEntity {
  constructor(type, spawnPos, patrolPoints = []) {
    this.type = type; // '001' Errante | '002' O Ouvinte | '003' Corredor
    this.root = new THREE.Group();
    this.root.position.set(spawnPos.x, 0, spawnPos.z);
    this.modelHolder = new THREE.Group();
    this.root.add(this.modelHolder);
    this.bones = {};
    this.restRot = {};
    this.mixer = null;
    this.actions = {};
    this.currentAction = null;
    this.currentActionName = '';
    this.disposables = [];

    this.patrolPoints = patrolPoints.length ? patrolPoints : [{ x: spawnPos.x, z: spawnPos.z }];
    this.patrolIdx = 0;
    this.state = 'patrol';
    this.path = [];
    this.pathTimer = 0;
    this.investigateTarget = null;
    this.investigateTimer = 0;
    this.stunTimer = 0;
    this.attackCooldown = 0;
    this.stepTimer = 0;
    this.vocalTimer = 5 + Math.random() * 6;
    this.animTime = Math.random() * 10;
    this.listenAlert = 0;
    this.surface = 'floor'; // 'floor' | 'wall' | 'ceiling'
    this.surfaceTimer = 2.5 + Math.random() * 2.5;
    this.wallNormal = { x: 0, z: 1 };
    this.wallAnchor = { x: spawnPos.x, z: spawnPos.z };
    this.lookTarget = null;
    this.climbProgress = 0;
    this.grabEatActive = false;
    this.grabEatTime = 0;
    this.twitchSeed = Math.random() * 100;

    if (type === '001') {
      this.name = 'O Errante';
      this.modelKind = 'stalker';
      this.targetHeight = 2.38;
      this.patrolSpeed = 2.15;
      this.chaseSpeed = 4.6;
      this.detectRange = 16;
      this.hearingRange = 22;
      this.attackRange = 1.65;
    } else if (type === '002') {
      this.name = 'O Ouvinte';
      this.modelKind = 'listener';
      this.targetHeight = 2.52;
      this.patrolSpeed = 2.05;
      this.chaseSpeed = 5.35;
      this.detectRange = 10.5;
      this.hearingRange = 35;
      this.attackRange = 1.65;
    } else {
      this.name = 'O Corredor';
      this.modelKind = 'stalker';
      this.targetHeight = 2.62;
      this.patrolSpeed = 3.1;
      this.chaseSpeed = 5.8;
      this.detectRange = 19;
      this.hearingRange = 25;
      this.attackRange = 1.72;
    }

    this.buildPlaceholder();
    this.loadRealModel();
  }

  track(o) {
    if (o && o.dispose) this.disposables.push(o);
    return o;
  }

  buildPlaceholder() {
    const body = new THREE.Mesh(
      this.track(new THREE.CapsuleGeometry(0.28, 1.85, 6, 10)),
      this.track(new THREE.MeshStandardMaterial({ color: this.type === '002' ? '#4a5562' : '#121013', roughness: 0.78 }))
    );
    body.position.y = this.targetHeight * 0.5;
    body.castShadow = true;
    this.modelHolder.add(body);
  }

  async loadRealModel() {
    const gltf = await preloadEntityModel(this.modelKind);
    if (!gltf) return;

    while (this.modelHolder.children.length > 0) this.modelHolder.remove(this.modelHolder.children[0]);
    const instance = SkeletonUtils.clone(gltf.scene);

    instance.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(instance);
    const size = new THREE.Vector3();
    box.getSize(size);
    const scale = size.y > 0.001 ? this.targetHeight / size.y : 1;
    instance.scale.setScalar(scale);

    instance.updateMatrixWorld(true);
    const sb = new THREE.Box3().setFromObject(instance);
    instance.position.y -= sb.min.y;
    const center = new THREE.Vector3();
    sb.getCenter(center);
    instance.position.x -= center.x;
    instance.position.z -= center.z;

    this.bones = {};
    this.restRot = {};
    this.mixer = null;
    this.actions = {};
    this.currentAction = null;
    this.currentActionName = '';

    instance.traverse((obj) => {
      if (obj.isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
        if (this.type === '003' && obj.material) {
          const m = obj.material.clone();
          m.color = new THREE.Color('#6b1f25');
          m.emissive = new THREE.Color('#2a0508');
          m.emissiveIntensity = 0.25;
          obj.material = this.track(m);
        }
      }
      if (obj.isBone) {
        const nl = obj.name.toLowerCase().replace(/^mixamorig:?/, '');
        const save = (slot) => {
          if (!this.bones[slot]) {
            this.bones[slot] = obj;
            this.restRot[slot] = obj.rotation.clone();
          }
        };
        if (nl === 'hips') save('hips');
        else if (nl === 'spine' || nl === 'spine1') save('spine');
        else if (nl === 'chest' || nl === 'spine2') save('chest');
        else if (nl === 'neck') save('neck');
        else if (nl === 'head') save('head');
        else if (nl === 'jaw') save('jaw');
        else if (nl === 'upperarml' || nl === 'lupperarm' || nl === 'leftarm') save('leftArm');
        else if (nl === 'upperarmr' || nl === 'rupperarm' || nl === 'rightarm') save('rightArm');
        else if (nl === 'forearml' || nl === 'llowerarm' || nl === 'leftforearm') save('leftFore');
        else if (nl === 'forearmr' || nl === 'rlowerarm' || nl === 'rightforearm') save('rightFore');
        else if (nl === 'thighl' || nl === 'lupperleg' || nl === 'leftupleg') save('leftLeg');
        else if (nl === 'thighr' || nl === 'rupperleg' || nl === 'rightupleg') save('rightLeg');
        else if (nl === 'shinl' || nl === 'llowerleg' || nl === 'leftleg') save('leftShin');
        else if (nl === 'shinr' || nl === 'rlowerleg' || nl === 'rightleg') save('rightShin');
      }
    });

    // Bind real embedded Mixamo animation clips (Idle, Walk, Run, Attack, Bite, Hit, Scream, Death)
    if (gltf.animations && gltf.animations.length > 0) {
      this.mixer = new THREE.AnimationMixer(instance);
      const mapping = {
        idle: ['Idle'],
        walk: ['Walk'],
        run: ['Run'],
        attack: ['Attack'],
        bite: ['Bite'],
        hit: ['Hit'],
        scream: ['Scream'],
        death: ['Death']
      };
      for (const [k, names] of Object.entries(mapping)) {
        const clip = pickEntityClip(gltf.animations, names);
        if (clip) {
          const act = this.mixer.clipAction(clip);
          act.loop = k === 'death' ? THREE.LoopOnce : THREE.LoopRepeat;
          if (k === 'death') act.clampWhenFinished = true;
          this.actions[k] = act;
        }
      }
      this.playEntityClip('idle', 0);
    }

    const auraColor = this.type === '002' ? '#7dd3fc' : this.type === '003' ? '#ef4444' : '#991b1b';
    const aura = new THREE.PointLight(auraColor, 1.35, 5.2, 2);
    aura.position.set(0, this.targetHeight * 0.82, 0.35);
    this.modelHolder.add(instance, aura);
  }

  playEntityClip(name, fade = 0.2) {
    if (!this.mixer) return;
    const next = this.actions[name] || this.actions.idle;
    if (!next) return;
    if (next === this.currentAction) {
      next.setEffectiveWeight(1);
      return;
    }
    next.reset().setEffectiveWeight(1).fadeIn(fade).play();
    if (this.currentAction) this.currentAction.fadeOut(fade);
    this.currentAction = next;
    this.currentActionName = name;
  }

  alertAt(pos, strength = 0.8, source = 'noise') {
    this.hearNoise(pos, strength, source);
  }

  hearNoise(pos, strength = 1.0, source = 'mic') {
    if (this.state === 'stunned' || !pos) return;
    const dist = Math.hypot(pos.x - this.root.position.x, pos.z - this.root.position.z);
    const effectiveRange = this.hearingRange * Math.max(0.45, strength);
    if (dist > effectiveRange) return;

    this.listenAlert = Math.min(1, this.listenAlert + 0.65);
    this.investigateTarget = { x: pos.x, z: pos.z };
    this.investigateTimer = source === 'whistle' ? 8.5 : 6.0;
    if (this.state === 'patrol' || this.state === 'investigate') {
      this.state = (dist < 7.5 && strength >= 0.7) ? 'chase' : 'investigate';
      this.pathTimer = 0;
    }
  }

  stun(duration = 3.6) {
    this.state = 'stunned';
    this.stunTimer = duration;
  }

  animate(dt, speed = 0.4) {
    this.animTime += dt;
    if (this.grabEatActive) {
      this.grabEatTime += dt;
      this.animateGrabEat(dt);
      return;
    }
    this.animateBones(dt, speed, this.state === 'stunned');
  }

  setGrabEat(active) {
    this.grabEatActive = !!active;
    this.grabEatTime = 0;
    if (active) {
      this.surface = 'floor';
      this.climbProgress = 0;
      this.modelHolder.position.set(0, 0, 0);
      this.modelHolder.rotation.set(0, 0, 0);
    }
  }

  findAdjacentWall(level, pos) {
    const grid = level?.grid;
    const cs = level?.cellSize || 4;
    if (!grid) return null;
    const gx = Math.floor(pos.x / cs);
    const gz = Math.floor(pos.z / cs);
    const dirs = [
      { dx: 1, dz: 0, nx: -1, nz: 0 },
      { dx: -1, dz: 0, nx: 1, nz: 0 },
      { dx: 0, dz: 1, nx: 0, nz: -1 },
      { dx: 0, dz: -1, nx: 0, nz: 1 }
    ];
    for (const d of dirs) {
      const wx = gx + d.dx;
      const wz = gz + d.dz;
      if (wx >= 0 && wz >= 0 && wz < level.rows && wx < level.cols && grid[wz][wx] === 1) {
        // Exact inner face of the solid wall cell
        const faceX = d.dx !== 0 ? (wx + (d.dx > 0 ? 0 : 1)) * cs : pos.x;
        const faceZ = d.dz !== 0 ? (wz + (d.dz > 0 ? 0 : 1)) * cs : pos.z;
        return { nx: d.nx, nz: d.nz, faceX, faceZ, gx, gz };
      }
    }
    return null;
  }

  forceSurface(mode, level) {
    const ceilY = (level?.wallHeight || 3.5);
    if (mode === 'wall') {
      let w = this.findAdjacentWall(level, this.root.position);
      if (!w && level?.grid) {
        const cs = level.cellSize || 4;
        const gx0 = Math.floor(this.root.position.x / cs);
        const gz0 = Math.floor(this.root.position.z / cs);
        let bestDist = Infinity;
        for (let r = 1; r <= 6 && !w; r++) {
          for (let dz = -r; dz <= r; dz++) {
            for (let dx = -r; dx <= r; dx++) {
              if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
              const gx = gx0 + dx, gz = gz0 + dz;
              if (gx < 1 || gz < 1 || gz >= level.rows - 1 || gx >= level.cols - 1) continue;
              if (level.grid[gz][gx] !== 0) continue;
              const p = { x: (gx + 0.5) * cs, z: (gz + 0.5) * cs };
              const cand = this.findAdjacentWall(level, p);
              if (cand) {
                const dist = Math.hypot(dx, dz);
                if (dist < bestDist) { bestDist = dist; w = cand; }
              }
            }
          }
        }
      }
      if (!w) return false;
      this.surface = 'wall';
      this.wallNormal = { x: w.nx, z: w.nz };
      this.wallAnchor = { x: w.faceX + w.nx * 0.22, z: w.faceZ + w.nz * 0.22 };
      this.root.position.set(this.wallAnchor.x, 0.78, this.wallAnchor.z);
      this.climbProgress = 1;
      this.surfaceTimer = 5.5;
      this.applySurfacePose(level, 1.0);
      return true;
    }
    if (mode === 'ceiling') {
      this.surface = 'ceiling';
      this.root.position.y = ceilY - 0.64;
      this.climbProgress = 1;
      this.surfaceTimer = 5.0;
      this.applySurfacePose(level, 1.0);
      return true;
    }
    this.surface = 'floor';
    this.climbProgress = 0;
    this.root.position.y = 0;
    this.modelHolder.position.set(0, 0, 0);
    this.modelHolder.rotation.set(0, 0, 0);
    for (const [k, bone] of Object.entries(this.bones || {})) {
      if (bone && this.restRot[k]) bone.rotation.copy(this.restRot[k]);
    }
    this.surfaceTimer = 7 + Math.random() * 6;
    return true;
  }

  applySurfacePose(level, blend = 1) {
    const ceilY = level?.wallHeight || 3.5;
    if (this.surface === 'wall') {
      // Demogorgon-style four-point wall cling: back/torso flush on wall, facing OUT toward player
      const wallYaw = Math.atan2(this.wallNormal.x, this.wallNormal.z);
      this.root.rotation.y = wallYaw;
      this.modelHolder.position.set(0, 0, 0.04);
      this.modelHolder.rotation.set(THREE.MathUtils.lerp(0, 0.08, blend), 0, 0);
      this.root.position.x = this.wallAnchor.x;
      this.root.position.z = this.wallAnchor.z;
      this.root.position.y = Math.max(0.45, Math.min(ceilY - 2.05, this.root.position.y));
    } else if (this.surface === 'ceiling') {
      // Horizontal four-point ceiling cling: back pressed to ceiling slab, belly/head facing DOWN!
      this.root.position.y = ceilY - 0.64;
      this.modelHolder.position.set(0, 0, 0);
      this.modelHolder.rotation.set(THREE.MathUtils.lerp(0, Math.PI * 0.5, blend), 0, 0);
    } else {
      this.root.position.y = 0;
      this.modelHolder.position.set(0, 0, 0);
      this.modelHolder.rotation.set(0, 0, 0);
    }
  }

  update(dt, level, playerPos, playerForward, flashlightOn, playerNoise, audio, onAttack, playerInLowHole = false, playerCrouching = false) {
    this.animTime += dt;
    if (this.grabEatActive) {
      this.grabEatTime += dt;
      this.animateGrabEat(dt);
      return 1.0;
    }
    this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    if (this.listenAlert > 0) this.listenAlert = Math.max(0, this.listenAlert - dt * 0.25);

    if (this.stunTimer > 0) {
      this.stunTimer -= dt;
      this.surface = 'floor';
      this.applySurfacePose(level, 0);
      this.animateBones(dt, 0, true);
      if (this.stunTimer <= 0) this.state = 'patrol';
      return 0;
    }

    const pos = this.root.position;
    const dx = playerPos.x - pos.x;
    const dz = playerPos.z - pos.z;
    const dist = Math.hypot(dx, dz);
    this.lookTarget = { x: playerPos.x, y: playerPos.y ?? 1.6, z: playerPos.z };

    const grid = level.grid;
    const lowGrid = level.lowGrid || null;
    const cols = level.cols;
    const rows = level.rows;
    const cs = level.cellSize;

    const prevState = this.state;

    // Monstros são 100% cegos: detectam APENAS por som (passos, corrida, microfone, assovio, portas/baús).
    const hearingMult = this.type === '002' ? 1.35 : this.type === '003' ? 1.15 : 1.0;
    const audibleThreshold = this.type === '002' ? 0.11 : 0.14;
    const effectiveNoise = Math.max(0, playerNoise || 0);
    const hearRadius = (3.4 + effectiveNoise * 13.5) * hearingMult;
    const heardClose = !playerInLowHole && effectiveNoise > audibleThreshold && dist < hearRadius;

    if (heardClose) {
      this.listenAlert = Math.min(1, this.listenAlert + dt * 2.4);
      this.state = 'chase';
      this.investigateTarget = { x: playerPos.x, z: playerPos.z };
      this.investigateTimer = this.type === '002' ? 6.5 : 5.0;
    } else if (this.state === 'chase') {
      if (playerInLowHole) {
        this.state = 'investigate';
        this.investigateTimer = Math.min(this.investigateTimer, 3.2);
      } else if (this.investigateTarget) {
        const toLast = Math.hypot(this.investigateTarget.x - pos.x, this.investigateTarget.z - pos.z);
        if (toLast < 1.35 || dist > this.hearingRange * 0.95) {
          this.state = 'investigate';
          this.investigateTimer = Math.min(this.investigateTimer, 3.8);
        }
      } else {
        this.state = 'investigate';
        this.investigateTimer = 3.5;
      }
    }

    if (this.state === 'investigate') {
      this.investigateTimer -= dt;
      if (this.investigateTimer <= 0) {
        this.state = 'patrol';
        this.investigateTarget = null;
      }
    }

    if (prevState !== 'chase' && this.state === 'chase' && audio) {
      audio.playCreatureVocal?.(pos, 'chase');
    }

    this.vocalTimer -= dt;
    if (this.vocalTimer <= 0 && audio && dist < 24) {
      const closeRoar = this.state === 'chase' || dist < 12;
      this.vocalTimer = closeRoar ? 3.8 + Math.random() * 2.8 : 8.5 + Math.random() * 9;
      audio.playCreatureVocal?.(pos, closeRoar ? 'chase' : (this.type === '002' ? 'whisper' : 'stalker'));
    }

    let moveSpeed = this.patrolSpeed;
    let targetWorld = this.patrolPoints[this.patrolIdx % this.patrolPoints.length];
    if (this.state === 'chase') {
      moveSpeed = this.chaseSpeed;
      targetWorld = this.investigateTarget || playerPos;
    } else if (this.state === 'investigate' && this.investigateTarget) {
      moveSpeed = this.patrolSpeed * 1.3;
      targetWorld = this.investigateTarget;
      if (Math.hypot(targetWorld.x - pos.x, targetWorld.z - pos.z) < 1.15) {
        this.state = 'patrol';
        this.investigateTarget = null;
      }
    } else if (Math.hypot(targetWorld.x - pos.x, targetWorld.z - pos.z) < 1.35) {
      this.patrolIdx = (this.patrolIdx + 1) % this.patrolPoints.length;
    }

    this.pathTimer -= dt;
    if (this.pathTimer <= 0 || this.path.length === 0) {
      this.pathTimer = this.state === 'chase' ? 0.35 : 0.8;
      const sg = { x: Math.floor(pos.x / cs), z: Math.floor(pos.z / cs) };
      const gg = { x: Math.floor(targetWorld.x / cs), z: Math.floor(targetWorld.z / cs) };
      if (sg.x !== gg.x || sg.z !== gg.z) {
        this.path = findPathAStar(grid, lowGrid, cols, rows, sg, gg);
      } else {
        this.path = [];
      }
    }

    let nextPt = targetWorld;
    if (this.path.length > 0) {
      const node = this.path[0];
      nextPt = { x: (node.x + 0.5) * cs, z: (node.z + 0.5) * cs };
      if (Math.hypot(nextPt.x - pos.x, nextPt.z - pos.z) < 0.72) this.path.shift();
    }

    let movedSpeed = 0;
    const tx = nextPt.x - pos.x;
    const tz = nextPt.z - pos.z;
    const td = Math.hypot(tx, tz);
    if (td > 0.08) {
      const step = Math.min(td, moveSpeed * dt);
      const nx = pos.x + (tx / td) * step;
      const nz = pos.z + (tz / td) * step;
      const gx = Math.floor(nx / cs);
      const gz = Math.floor(nz / cs);
      const blocked = gx < 0 || gz < 0 || gx >= cols || gz >= rows ||
        grid[gz][gx] === 1 || (lowGrid && lowGrid[gz]?.[gx] === 1);
      if (!blocked) {
        pos.x = nx;
        pos.z = nz;
        movedSpeed = moveSpeed;
      }
      const targetYaw = Math.atan2(tx, tz);
      let diff = targetYaw - this.root.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.root.rotation.y += diff * Math.min(1, dt * 7);
    }

    if (movedSpeed > 0.4) {
      this.stepTimer -= dt * (movedSpeed / 2.2);
      if (this.stepTimer <= 0 && audio && dist < 24) {
        this.stepTimer = this.type === '003' ? 0.36 : 0.62;
        audio.playCreatureStep?.(pos, this.type !== '003');
      }
    }

    if (!playerInLowHole && dist < this.attackRange && this.attackCooldown <= 0) {
      this.surface = 'floor';
      this.applySurfacePose(level, 0);
      this.attackCooldown = 3.2;
      onAttack?.(this);
    }

    // Contextual creepy wall/ceiling climbing (strictly anchored to real wall/ceiling surfaces!)
    this.surfaceTimer -= dt;
    if (this.surface === 'floor' && this.surfaceTimer <= 0 && this.state !== 'chase' && dist > 2.4 && dist < 26) {
      const w = this.findAdjacentWall(level, pos);
      if (w) {
        this.surface = 'wall';
        this.wallNormal = { x: w.nx, z: w.nz };
        this.wallAnchor = { x: w.faceX + w.nx * 0.28, z: w.faceZ + w.nz * 0.28 };
        this.root.position.set(this.wallAnchor.x, 0.35, this.wallAnchor.z);
        this.surfaceTimer = 4.8 + Math.random() * 2.0;
        this.climbProgress = 0;
      } else {
        this.surfaceTimer = 1.8;
      }
    } else if (this.surface === 'wall') {
      const ceilY = level?.wallHeight || 3.5;
      const climbTargetY = Math.min(ceilY - 2.05, 1.05);
      if (this.state === 'chase' && dist < 3.8) {
        // Drop back to floor to sprint after the noisy player
        this.surface = 'floor';
        this.surfaceTimer = 5.5 + Math.random() * 3.5;
      } else if (this.surfaceTimer <= 0) {
        if (Math.random() < 0.60) {
          this.surface = 'ceiling';
          this.surfaceTimer = 4.5 + Math.random() * 1.5;
        } else {
          this.surface = 'floor';
          this.surfaceTimer = 5.0 + Math.random() * 3.5;
        }
      } else {
        this.root.position.y = THREE.MathUtils.lerp(this.root.position.y, climbTargetY, Math.min(1, dt * 2.4));
      }
      this.applySurfacePose(level, 1.0);
    } else if (this.surface === 'ceiling') {
      if ((this.state === 'chase' && dist < 4.2) || this.surfaceTimer <= 0) {
        this.surface = 'floor';
        this.surfaceTimer = 5.5 + Math.random() * 3.5;
      }
      this.applySurfacePose(level, 1.0);
    } else {
      this.applySurfacePose(level, 0);
    }

    this.animateBones(dt, movedSpeed, false);
    const fear = Math.max(0, 1 - dist / 18) * (this.state === 'chase' ? 1.0 : this.state === 'investigate' ? 0.78 : 0.58);
    return Math.min(1, fear);
  }

  animateGrabEat(dt) {
    if (this.mixer && this.actions.bite) {
      this.playEntityClip('bite', 0.12);
      this.currentAction.setEffectiveTimeScale(1.35);
      this.mixer.update(dt);
    }
    const t = this.grabEatTime;
    const b = this.bones;
    const r = this.restRot;
    const bite = Math.abs(Math.sin(t * 14.5));
    const thrash = Math.sin(t * 19.0 + this.twitchSeed * 0.1);

    this.modelHolder.rotation.x = 0.22 + bite * 0.22;
    this.modelHolder.rotation.z = thrash * 0.08;
    if (b.hips && r.hips) {
      b.hips.rotation.x = r.hips.x + 0.18 + bite * 0.1;
      b.hips.rotation.y = r.hips.y + thrash * 0.12;
    }
    if (b.spine && r.spine) {
      b.spine.rotation.x = r.spine.x + 0.34 + bite * 0.22;
      b.spine.rotation.z = r.spine.z + thrash * 0.14;
    }
    if (b.head && r.head) {
      b.head.rotation.x = r.head.x + 0.25 - bite * 0.38;
      b.head.rotation.y = r.head.y + Math.sin(t * 22.0) * 0.28;
      b.head.rotation.z = r.head.z + Math.cos(t * 16.0) * 0.24;
    }
    if (b.jaw && r.jaw) {
      // Violent snapping bite jaw
      b.jaw.rotation.x = r.jaw.x + 0.12 + bite * 0.68;
    }
    if (b.leftArm && r.leftArm) {
      b.leftArm.rotation.x = r.leftArm.x - 1.35 + Math.sin(t * 12.0) * 0.25;
      b.leftArm.rotation.z = r.leftArm.z + 0.35 + bite * 0.25;
    }
    if (b.rightArm && r.rightArm) {
      b.rightArm.rotation.x = r.rightArm.x - 1.35 - Math.sin(t * 12.0) * 0.25;
      b.rightArm.rotation.z = r.rightArm.z - 0.35 - bite * 0.25;
    }
    if (b.leftFore && r.leftFore) b.leftFore.rotation.x = r.leftFore.x - 1.05 - bite * 0.28;
    if (b.rightFore && r.rightFore) b.rightFore.rotation.x = r.rightFore.x - 1.05 - bite * 0.28;
  }

  animateBones(dt, speed, stunned) {
    const t = this.animTime;
    const isMoving = speed > 0.25;
    const isChase = this.state === 'chase';
    const isClimb = this.surface === 'wall' || this.surface === 'ceiling';
    // Use real embedded Mixamo AnimationMixer clips on the floor; switch to procedural 4-point Demogorgon rig on walls/ceiling!
    if (this.mixer) {
      if (isClimb && !stunned) {
        if (this.currentAction) this.currentAction.setEffectiveWeight(0);
      } else {
        const desired = stunned ? 'hit' : (isChase && isMoving ? 'run' : (isMoving ? 'walk' : 'idle'));
        this.playEntityClip(desired, stunned ? 0.1 : 0.18);
        const rate = desired === 'run'
          ? THREE.MathUtils.clamp(speed / 3.4, 1.0, 1.65)
          : (desired === 'walk' ? THREE.MathUtils.clamp(speed / 1.9, 0.75, 1.45) : 1.0);
        if (this.currentAction) this.currentAction.setEffectiveTimeScale(rate);
        this.mixer.update(dt);
        // Keep eerie jaw twitch + head look overlay on top of the real clip
        if (this.bones.jaw && this.restRot.jaw && (isChase || stunned)) {
          this.bones.jaw.rotation.x += 0.26 + Math.abs(Math.sin(t * 11)) * 0.16;
        }
        return;
      }
    }
    const freq = isClimb ? 6.8 : (isChase ? 5.2 + speed * 1.35 : (isMoving ? 2.6 + speed * 1.0 : 1.8));
    const stride = isClimb ? 0.65 : (isChase ? 0.85 : (isMoving ? Math.min(0.58, speed * 0.14) : 0.05));
    // Bizarre erratic twitch pulses
    const twitch = Math.sin(t * 19.3 + this.twitchSeed) * Math.sin(t * 7.1) > 0.76 ? (Math.sin(t * 47) * 0.28) : 0;
    const b = this.bones;
    const r = this.restRot;

    // Helper: compute head yaw toward player relative to current body yaw
    let headLookYaw = 0;
    if (this.lookTarget) {
      const dx = this.lookTarget.x - this.root.position.x;
      const dz = this.lookTarget.z - this.root.position.z;
      let dYaw = Math.atan2(dx, dz) - this.root.rotation.y;
      while (dYaw > Math.PI) dYaw -= Math.PI * 2;
      while (dYaw < -Math.PI) dYaw += Math.PI * 2;
      headLookYaw = THREE.MathUtils.clamp(dYaw, -0.95, 0.95);
    }

    if (this.surface === 'wall' && !stunned) {
      // Demogorgon / spider-like FOUR-POINT WALL CLING: splayed arms & crouched legs pressing wall!
      const breath = Math.sin(t * 2.4) * 0.04;
      const crawl = isMoving ? Math.sin(t * 4.8) * 0.22 : Math.sin(t * 1.4) * 0.05;
      const headTw = twitch * 0.5;
      if (b.hips && r.hips) {
        b.hips.rotation.set(r.hips.x + 0.08 + breath, r.hips.y + crawl * 0.12, r.hips.z + crawl * 0.08);
      }
      if (b.spine && r.spine) {
        b.spine.rotation.set(r.spine.x + 0.16 + breath, r.spine.y, r.spine.z - crawl * 0.1);
      }
      if (b.chest && r.chest) {
        b.chest.rotation.set(r.chest.x + 0.14, r.chest.y + headLookYaw * 0.18, r.chest.z);
      }
      if (b.head && r.head) {
        // Twists creepily toward player with unnatural tilted head
        b.head.rotation.set(r.head.x - 0.14 + headTw * 0.35, r.head.y + headLookYaw, r.head.z + 0.30 + Math.sin(t * 2.1) * 0.12 + headTw);
      }
      if (b.jaw && r.jaw) {
        b.jaw.rotation.x = r.jaw.x + 0.32 + Math.abs(Math.sin(t * 4.2)) * 0.14;
      }
      // Arms splayed wide & bent BACK so hands press flat against wall behind torso
      if (b.leftArm && r.leftArm) {
        b.leftArm.rotation.set(r.leftArm.x + 0.20 + crawl * 0.5, r.leftArm.y + 0.14, r.leftArm.z - 1.24);
      }
      if (b.leftFore && r.leftFore) {
        b.leftFore.rotation.set(r.leftFore.x + 0.92, r.leftFore.y, r.leftFore.z + 0.42);
      }
      if (b.rightArm && r.rightArm) {
        b.rightArm.rotation.set(r.rightArm.x + 0.20 - crawl * 0.5, r.rightArm.y - 0.14, r.rightArm.z + 1.24);
      }
      if (b.rightFore && r.rightFore) {
        b.rightFore.rotation.set(r.rightFore.x + 0.92, r.rightFore.y, r.rightFore.z - 0.42);
      }
      // Legs deeply crouched & splayed wide like frog/Demogorgon, shins bent back so feet grip wall
      if (b.leftLeg && r.leftLeg) {
        b.leftLeg.rotation.set(r.leftLeg.x - 0.98 - crawl * 0.5, r.leftLeg.y - 0.28, r.leftLeg.z - 0.78);
      }
      if (b.leftShin && r.leftShin) {
        b.leftShin.rotation.set(r.leftShin.x + 1.56 + crawl * 0.25, r.leftShin.y, r.leftShin.z + 0.22);
      }
      if (b.rightLeg && r.rightLeg) {
        b.rightLeg.rotation.set(r.rightLeg.x - 0.98 + crawl * 0.5, r.rightLeg.y + 0.28, r.rightLeg.z + 0.78);
      }
      if (b.rightShin && r.rightShin) {
        b.rightShin.rotation.set(r.rightShin.x + 1.56 - crawl * 0.25, r.rightShin.y, r.rightShin.z - 0.22);
      }
      return;
    }

    if (this.surface === 'ceiling' && !stunned) {
      // Demogorgon FOUR-POINT CEILING CLING: horizontal belly-down, all 4 limbs bent UP gripping ceiling slab, head hanging crookedly DOWN staring at player!
      const breath = Math.sin(t * 2.2) * 0.04;
      const sway = Math.sin(t * 1.5) * 0.06;
      const headTw = twitch * 0.45;
      if (b.hips && r.hips) {
        b.hips.rotation.set(r.hips.x + 0.05, r.hips.y + sway, r.hips.z);
      }
      if (b.spine && r.spine) {
        b.spine.rotation.set(r.spine.x + 0.14 + breath, r.spine.y, r.spine.z - sway);
      }
      if (b.chest && r.chest) {
        b.chest.rotation.set(r.chest.x + 0.16, r.chest.y + headLookYaw * 0.16, r.chest.z);
      }
      if (b.head && r.head) {
        // With modelHolder.rotation.x = +PI/2, +X bends head straight DOWN toward floor/player!
        b.head.rotation.set(r.head.x + 0.98 + headTw * 0.3, r.head.y + headLookYaw * 0.65, r.head.z + 0.36 + Math.sin(t * 2.0) * 0.12 + headTw);
      }
      if (b.jaw && r.jaw) {
        b.jaw.rotation.x = r.jaw.x + 0.34 + Math.abs(Math.sin(t * 3.8)) * 0.16;
      }
      // Arms splayed wide flush along the ceiling surface (zero clipping into slab!)
      if (b.leftArm && r.leftArm) {
        b.leftArm.rotation.set(r.leftArm.x + 0.22, r.leftArm.y + 0.12, r.leftArm.z - 1.24);
      }
      if (b.leftFore && r.leftFore) {
        b.leftFore.rotation.set(r.leftFore.x + 0.18, r.leftFore.y, r.leftFore.z + 0.36);
      }
      if (b.rightArm && r.rightArm) {
        b.rightArm.rotation.set(r.rightArm.x + 0.22, r.rightArm.y - 0.12, r.rightArm.z + 1.24);
      }
      if (b.rightFore && r.rightFore) {
        b.rightFore.rotation.set(r.rightFore.x + 0.18, r.rightFore.y, r.rightFore.z - 0.36);
      }
      // Legs bent wide gripping ceiling slab cleanly (zero hang-down or slab clipping!)
      if (b.leftLeg && r.leftLeg) {
        b.leftLeg.rotation.set(r.leftLeg.x + 0.14, r.leftLeg.y - 0.08, r.leftLeg.z - 0.88);
      }
      if (b.leftShin && r.leftShin) {
        b.leftShin.rotation.set(r.leftShin.x - 0.24, r.leftShin.y, r.leftShin.z + 0.12);
      }
      if (b.rightLeg && r.rightLeg) {
        b.rightLeg.rotation.set(r.rightLeg.x + 0.14, r.rightLeg.y + 0.08, r.rightLeg.z + 0.88);
      }
      if (b.rightShin && r.rightShin) {
        b.rightShin.rotation.set(r.rightShin.x - 0.24, r.rightShin.y, r.rightShin.z - 0.12);
      }
      return;
    }

    if (b.hips && r.hips) {
      b.hips.rotation.y = r.hips.y + Math.sin(t * freq) * (isChase ? 0.18 : (isMoving ? 0.12 : 0.04));
      b.hips.rotation.x = r.hips.x + (stunned ? -0.18 : (isClimb ? 0.24 : (isChase ? 0.34 : 0.12)));
      b.hips.rotation.z = r.hips.z + (isMoving ? Math.sin(t * freq * 0.5) * 0.08 : 0) + twitch * 0.18;
    }
    if (b.spine && r.spine) {
      b.spine.rotation.x = r.spine.x + (isClimb ? 0.22 : (isChase ? 0.32 : 0.14 + Math.sin(t * freq * 0.5) * 0.08));
      b.spine.rotation.z = r.spine.z + Math.sin(t * freq) * (isChase ? 0.14 : (isMoving ? 0.09 : 0.04)) + twitch * 0.35;
    }
    if (b.head && r.head) {
      const tilt = this.type === '002'
        ? (0.34 + this.listenAlert * 0.42) * Math.sin(t * 1.8)
        : Math.sin(t * 2.5) * 0.22;
      b.head.rotation.z = r.head.z + tilt + twitch * 0.85;
      b.head.rotation.y = r.head.y + Math.sin(t * (isChase ? 5.2 : 1.7)) * (this.state === 'investigate' ? 0.46 : 0.24);
      b.head.rotation.x = r.head.x + (isClimb ? -0.35 : (isChase ? -0.18 : 0.08)) + twitch * 0.4;
    }
    if (b.jaw && r.jaw) {
      b.jaw.rotation.x = r.jaw.x + (isChase ? 0.44 + Math.abs(Math.sin(t * 13)) * 0.26 : 0.12 + Math.sin(t * 3.1) * 0.08 + Math.abs(twitch) * 0.35);
    }
    if (b.leftLeg && r.leftLeg) b.leftLeg.rotation.x = r.leftLeg.x + Math.sin(t * freq) * stride;
    if (b.rightLeg && r.rightLeg) b.rightLeg.rotation.x = r.rightLeg.x - Math.sin(t * freq) * stride;
    if (b.leftShin && r.leftShin) b.leftShin.rotation.x = r.leftShin.x + Math.max(0, -Math.sin(t * freq)) * stride * (isClimb ? 1.1 : 0.95);
    if (b.rightShin && r.rightShin) b.rightShin.rotation.x = r.rightShin.x + Math.max(0, Math.sin(t * freq)) * stride * (isClimb ? 1.1 : 0.95);

    const armSwing = isClimb ? 0.92 : (isChase ? 1.05 : Math.max(0.22, stride * 1.15));
    if (b.leftArm && r.leftArm) {
      b.leftArm.rotation.x = r.leftArm.x - Math.sin(t * freq) * armSwing - (isClimb ? 1.25 : (isChase ? 0.95 : 0.25));
      b.leftArm.rotation.z = r.leftArm.z + (stunned ? 0.45 : (isClimb ? 0.48 : 0.16)) + twitch * 0.45;
    }
    if (b.rightArm && r.rightArm) {
      b.rightArm.rotation.x = r.rightArm.x + Math.sin(t * freq) * armSwing - (isClimb ? 1.25 : (isChase ? 0.95 : 0.25));
      b.rightArm.rotation.z = r.rightArm.z - (stunned ? 0.45 : (isClimb ? 0.48 : 0.16)) - twitch * 0.45;
    }
    if (b.leftFore && r.leftFore) b.leftFore.rotation.x = r.leftFore.x - (isClimb ? 0.95 : (isChase ? 0.68 : 0.34));
    if (b.rightFore && r.rightFore) b.rightFore.rotation.x = r.rightFore.x - (isClimb ? 0.95 : (isChase ? 0.68 : 0.34));
  }

  dispose() {
    for (const d of this.disposables) {
      try { d.dispose(); } catch {}
    }
    this.disposables = [];
  }
}
