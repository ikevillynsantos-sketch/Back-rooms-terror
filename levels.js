import * as THREE from 'three';
import { STAGE_LORE_DOCS } from './story.js';

export const STAGE_INFO = [
  { num: 1, title: 'Corredores Amarelos', sub: 'A Queda', desc: 'Salas úmidas sob lâmpadas zumbindo. Procure as 5 chaves e os 5 códigos nas mesas e baús.', surface: 'carpet' },
  { num: 2, title: 'Escritórios Abandonados', sub: 'Turno Interrompido', desc: 'Mesas vazias e crachás de 1998. O silêncio aqui nunca dura muito.', surface: 'carpet' },
  { num: 3, title: 'Salas Inundadas', sub: 'Contenção Rompida', desc: 'Água fria nos tornozelos. Cada passo ecoa pelo corredor alagado.', surface: 'water' },
  { num: 4, title: 'Piscinas Subterrâneas', sub: 'A Ecoante', desc: 'Paredes amarelas cercam as piscinas sem saída. Algo caminha do outro lado da névoa.', surface: 'water' },
  { num: 5, title: 'Depósitos Escuros', sub: 'Abrigos Baixos', desc: 'Estantes metálicas e vãos baixos nas paredes para se esconder agachado.', surface: 'concrete' },
  { num: 6, title: 'Túneis Subterrâneos', sub: 'O Ouvinte', desc: 'Não fale nem assovie perto dele. O Ouvinte caça apenas pelo som.', surface: 'concrete' },
  { num: 7, title: 'Laboratórios Abandonados', sub: 'Projeto Setor Zero', desc: 'Câmaras seladas de 1998 e a verdade por trás do sinal de rádio.', surface: 'metal' },
  { num: 8, title: 'Setor Industrial Final', sub: 'A Última Comporta', desc: 'Religue a energia e abra a comporta final com todas as chaves e códigos.', surface: 'metal' },
  { num: 9, title: 'Setor Infinito', sub: 'Corredores Sem Fim', desc: 'Um andar desconhecido que muda a cada descida.', surface: 'carpet' }
];

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function getStageTheme(stageNum) {
  const map = {
    1: { bg: '#1e1910', fog: '#251f12', fogDensity: 0.042, ambient: 0.42, hemiSky: '#e8d7a5', hemiGround: '#332919', lightColor: '#ffe7ad', lightInt: 5.6, wallH: 3.6, water: false, surface: 'carpet', entities: ['001'], wall: 'yellow', floor: 'carpet', ceiling: 'warm', lowCount: 4, traps: false },
    2: { bg: '#121820', fog: '#182028', fogDensity: 0.040, ambient: 0.42, hemiSky: '#c6d8ec', hemiGround: '#242c34', lightColor: '#ddebfa', lightInt: 5.8, wallH: 3.55, water: false, surface: 'carpet', entities: ['001'], wall: 'office', floor: 'office', ceiling: 'cool', lowCount: 5, traps: false },
    3: { bg: '#211b12', fog: '#2c2418', fogDensity: 0.036, ambient: 0.43, hemiSky: '#ead8a8', hemiGround: '#392d1d', lightColor: '#ffe6ad', lightInt: 5.4, wallH: 3.7, water: true, waterColor: '#8fb4b3', waterOpacity: 0.48, waterRoughness: 0.11, waterNormalScale: 0.58, surface: 'water', entities: ['001', '002'], wall: 'yellow', floor: 'concrete', ceiling: 'warm', lowCount: 5, traps: false },
    4: { bg: '#122830', fog: '#173640', fogDensity: 0.034, ambient: 0.50, hemiSky: '#b2ecec', hemiGround: '#1b4048', lightColor: '#c8f5f5', lightInt: 6.4, wallH: 4.1, water: true, waterColor: '#2ea9b8', surface: 'water', entities: ['002'], wall: 'yellow', floor: 'pool', ceiling: 'aqua', lowCount: 4, traps: false },
    5: { bg: '#120f0c', fog: '#181410', fogDensity: 0.048, ambient: 0.32, hemiSky: '#a89a82', hemiGround: '#201a14', lightColor: '#f5cfa0', lightInt: 5.0, wallH: 3.8, water: false, surface: 'concrete', entities: ['001', '003'], wall: 'storage', floor: 'concrete', ceiling: 'dark', lowCount: 8, traps: false },
    6: { bg: '#0a0e13', fog: '#0f141c', fogDensity: 0.052, ambient: 0.28, hemiSky: '#788ca2', hemiGround: '#14181e', lightColor: '#b0cde8', lightInt: 4.8, wallH: 3.55, water: true, waterColor: '#1f3640', surface: 'concrete', entities: ['002', '002'], wall: 'yellow', floor: 'concrete', ceiling: 'dark', lowCount: 7, traps: false },
    7: { bg: '#101a22', fog: '#15222c', fogDensity: 0.038, ambient: 0.45, hemiSky: '#c4e0f2', hemiGround: '#1f2b34', lightColor: '#deeffc', lightInt: 6.0, wallH: 3.7, water: false, surface: 'metal', entities: ['001', '002'], wall: 'lab', floor: 'lab', ceiling: 'cool', lowCount: 5, traps: false },
    8: { bg: '#140e0d', fog: '#1b1312', fogDensity: 0.044, ambient: 0.36, hemiSky: '#e8b69e', hemiGround: '#221715', lightColor: '#f2c0a4', lightInt: 5.6, wallH: 4.0, water: false, surface: 'metal', entities: ['001', '002', '003'], wall: 'industrial', floor: 'concrete', ceiling: 'dark', lowCount: 7, traps: true }
  };
  let theme;
  if (stageNum >= 9) {
    const pick = ((stageNum - 1) % 8) + 1;
    theme = { ...map[pick], wallH: 3.75, lowCount: 6, entities: ['001', '002', '003'], traps: pick === 8 };
  } else {
    theme = map[stageNum] || map[1];
  }
  return theme.water ? { ...theme, wall: 'yellow' } : theme;
}

function getThemeMaterials(theme, tx, cols, rows) {
  let wallMat;
  if (theme.wall === 'yellow') wallMat = tx.getYellowWallpaper(1, 1, 'yellow');
  else if (theme.wall === 'office') wallMat = tx.getOfficeWall(1, 1);
  else if (theme.wall === 'flooded') wallMat = tx.getFloodedWall(1, 1);
  else if (theme.wall === 'pool') wallMat = tx.getPoolTile('#d8f0f2', '#7da5aa', 1, 1);
  else if (theme.wall === 'storage') wallMat = tx.getStorageWall(1, 1);
  else if (theme.wall === 'tunnel') wallMat = tx.getTunnelWall(1, 1);
  else if (theme.wall === 'lab') wallMat = tx.getLabWall(1, 1);
  else wallMat = tx.getIndustrialWall(1, 1);

  let floorMat;
  if (theme.floor === 'carpet') floorMat = tx.getDampCarpet('#d2b47c', cols, rows);
  else if (theme.floor === 'office') floorMat = tx.getOfficeCarpet(cols, rows);
  else if (theme.floor === 'pool') floorMat = tx.getPoolTile('#bce4e8', '#5f8b91', cols, rows);
  else if (theme.floor === 'lab') floorMat = tx.getLabFloor(cols, rows);
  else floorMat = tx.getConcreteFloor(theme.wall === 'industrial' ? '#6d747a' : '#858a90', cols, rows);

  const ceilTint = theme.ceiling === 'aqua' ? '#dff2f2' : theme.ceiling === 'cool' ? '#dce3e8' : theme.ceiling === 'dark' ? '#b0b3b8' : '#eceae1';
  const ceilMat = tx.getDropCeiling(ceilTint, cols, rows);
  return { wallMat, floorMat, ceilMat };
}

function generateMazeGrid(cols, rows, rng, extraOpenChance = 0.25) {
  const grid = Array.from({ length: rows }, () => Array(cols).fill(1));
  const stack = [{ x: 1, z: 1 }];
  grid[1][1] = 0;

  while (stack.length > 0) {
    const cur = stack[stack.length - 1];
    const dirs = [[2, 0], [-2, 0], [0, 2], [0, -2]].sort(() => rng() - 0.5);
    let moved = false;
    for (const [dx, dz] of dirs) {
      const nx = cur.x + dx;
      const nz = cur.z + dz;
      if (nx > 0 && nz > 0 && nx < cols - 1 && nz < rows - 1 && grid[nz][nx] === 1) {
        grid[cur.z + dz / 2][cur.x + dx / 2] = 0;
        grid[nz][nx] = 0;
        stack.push({ x: nx, z: nz });
        moved = true;
        break;
      }
    }
    if (!moved) stack.pop();
  }

  for (let z = 1; z < rows - 1; z++) {
    for (let x = 1; x < cols - 1; x++) {
      if (grid[z][x] === 1 && rng() < extraOpenChance) {
        const openH = grid[z][x - 1] === 0 && grid[z][x + 1] === 0;
        const openV = grid[z - 1][x] === 0 && grid[z + 1][x] === 0;
        if (openH || openV) grid[z][x] = 0;
      }
    }
  }

  // Wide spawn room & exit room
  for (let z = 1; z <= 3; z++) for (let x = 1; x <= 3; x++) grid[z][x] = 0;
  for (let z = rows - 4; z <= rows - 2; z++) for (let x = cols - 4; x <= cols - 2; x++) grid[z][x] = 0;

  const carved = [];
  for (let z = 1; z < rows - 1; z++) {
    for (let x = 1; x < cols - 1; x++) {
      if (grid[z][x] === 0) carved.push({ x, z });
    }
  }
  return { grid, carved };
}

function carveLowOpenings(grid, cols, rows, targetCount, rng) {
  const lowGrid = Array.from({ length: rows }, () => Array(cols).fill(0));
  const candidates = [];
  for (let z = 2; z < rows - 2; z++) {
    for (let x = 2; x < cols - 2; x++) {
      if (grid[z][x] !== 1) continue;
      if ((x < 5 && z < 5) || (x > cols - 6 && z > rows - 6)) continue;
      const lr = grid[z][x - 1] === 0 && grid[z][x + 1] === 0 && grid[z - 1][x] === 1 && grid[z + 1][x] === 1;
      const ud = grid[z - 1][x] === 0 && grid[z + 1][x] === 0 && grid[z][x - 1] === 1 && grid[z][x + 1] === 1;
      if (lr || ud) candidates.push({ x, z, axis: lr ? 'x' : 'z' });
    }
  }
  candidates.sort(() => rng() - 0.5);
  const chosen = [];
  for (const c of candidates) {
    if (chosen.length >= targetCount) break;
    if (chosen.some(o => Math.hypot(o.x - c.x, o.z - c.z) < 3.6)) continue;
    grid[c.z][c.x] = 0;
    lowGrid[c.z][c.x] = 1;
    chosen.push(c);
  }
  return { lowGrid, lowOpenings: chosen };
}

// Grounded realistic pickups (NO floating, NO spinning, NO neon/glow)
function buildKeyMesh(brassMat, trimMat) {
  const g = new THREE.Group();
  const bow = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.013, 8, 16), brassMat);
  bow.rotation.x = Math.PI / 2;
  bow.position.set(-0.08, 0.014, 0);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.16, 10), brassMat);
  shaft.rotation.z = Math.PI / 2;
  shaft.position.set(0.04, 0.014, 0);
  const tooth1 = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.014, 0.04), brassMat);
  tooth1.position.set(0.09, 0.014, 0.024);
  const tooth2 = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.014, 0.028), trimMat);
  tooth2.position.set(0.055, 0.014, 0.02);
  g.add(bow, shaft, tooth1, tooth2);
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}

function buildCodeCardMesh(tx, digit, idx) {
  const g = new THREE.Group();
  const tex = tx.getSignTexture(`CÓDIGO #${idx}`, [`${digit}`], '#f4efe0', '#18181b');
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.82, metalness: 0.03 });
  const card = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.008, 0.16), mat);
  card.position.y = 0.005;
  card.castShadow = true;
  card.receiveShadow = true;
  g.add(card);
  return g;
}

function buildDocMesh(tx, title) {
  const tex = tx.getSignTexture('ARQUIVO', [title.slice(0, 14)], '#efe7d2', '#1e1b18');
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.26, 0.008, 0.34),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.88, metalness: 0.02 })
  );
  mesh.position.y = 0.005;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function buildBatteryMesh() {
  const g = new THREE.Group();
  const metalBump = (() => {
    const c = document.createElement('canvas');
    c.width = 64; c.height = 64;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#909090'; ctx.fillRect(0, 0, 64, 64);
    for (let y = 0; y < 64; y += 2) {
      ctx.fillStyle = y % 4 === 0 ? '#a8a8a8' : '#787878';
      ctx.fillRect(0, y, 64, 1);
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  })();
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(0.04, 0.04, 0.14, 12),
    new THREE.MeshStandardMaterial({ color: '#1f2937', bumpMap: metalBump, bumpScale: 0.008, roughness: 0.38, metalness: 0.58 })
  );
  body.position.y = 0.07;
  const band = new THREE.Mesh(
    new THREE.CylinderGeometry(0.041, 0.041, 0.045, 12),
    new THREE.MeshStandardMaterial({ color: '#d97706', bumpMap: metalBump, bumpScale: 0.005, roughness: 0.42, metalness: 0.26 })
  );
  band.position.y = 0.11;
  const tip = new THREE.Mesh(
    new THREE.CylinderGeometry(0.016, 0.016, 0.02, 10),
    new THREE.MeshStandardMaterial({ color: '#d1d5db', bumpMap: metalBump, bumpScale: 0.006, roughness: 0.24, metalness: 0.9 })
  );
  tip.position.y = 0.15;
  g.add(body, band, tip);
  return g;
}

function buildMedkitMesh() {
  const g = new THREE.Group();
  const caseTex = (() => {
    const c = document.createElement('canvas');
    c.width = 128; c.height = 128;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#e8edf2'; ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 6; ctx.strokeRect(4, 4, 120, 120);
    ctx.fillStyle = '#cbd5e1'; ctx.fillRect(10, 62, 108, 4);
    return new THREE.CanvasTexture(c);
  })();
  const box = new THREE.Mesh(
    new THREE.BoxGeometry(0.26, 0.12, 0.2),
    new THREE.MeshStandardMaterial({ map: caseTex, roughness: 0.48, metalness: 0.12 })
  );
  box.position.y = 0.06;
  const crossMat = new THREE.MeshStandardMaterial({ color: '#b91c1c', roughness: 0.42, metalness: 0.14 });
  const c1 = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.006, 0.032), crossMat);
  c1.position.y = 0.122;
  const c2 = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.006, 0.1), crossMat);
  c2.position.y = 0.122;
  g.add(box, c1, c2);
  return g;
}

function buildDesk(woodMat, metalMat) {
  const g = new THREE.Group();
  const top = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.06, 0.68), woodMat);
  top.position.y = 0.76;
  top.castShadow = true;
  top.receiveShadow = true;
  g.add(top);
  const legGeo = new THREE.BoxGeometry(0.06, 0.73, 0.06);
  for (const [lx, lz] of [[-0.52, -0.27], [0.52, -0.27], [-0.52, 0.27], [0.52, 0.27]]) {
    const leg = new THREE.Mesh(legGeo, metalMat);
    leg.position.set(lx, 0.365, lz);
    leg.castShadow = true;
    g.add(leg);
  }
  return { group: g, surfaceY: 0.79 };
}

function buildShelf(metalMat, woodMat) {
  const g = new THREE.Group();
  const postGeo = new THREE.BoxGeometry(0.05, 1.85, 0.05);
  for (const [px, pz] of [[-0.55, -0.24], [0.55, -0.24], [-0.55, 0.24], [0.55, 0.24]]) {
    const post = new THREE.Mesh(postGeo, metalMat);
    post.position.set(px, 0.925, pz);
    post.castShadow = true;
    g.add(post);
  }
  const boardGeo = new THREE.BoxGeometry(1.14, 0.04, 0.52);
  for (const sy of [0.35, 0.88, 1.42]) {
    const b = new THREE.Mesh(boardGeo, woodMat);
    b.position.y = sy;
    b.castShadow = true;
    b.receiveShadow = true;
    g.add(b);
  }
  return { group: g, surfaceY: 0.90 };
}

function buildChest(woodMat, metalMat, innerMat) {
  const g = new THREE.Group();
  const w = 0.84;
  const d = 0.52;
  const h = 0.44;
  const t = 0.05;

  // Fundo sólido + 4 paredes separadas formando uma cavidade oca real
  const bottom = new THREE.Mesh(new THREE.BoxGeometry(w, t, d), woodMat);
  bottom.position.y = t * 0.5;
  bottom.castShadow = true;
  bottom.receiveShadow = true;

  const innerBottom = new THREE.Mesh(new THREE.BoxGeometry(w - t * 2 - 0.01, 0.012, d - t * 2 - 0.01), innerMat);
  innerBottom.position.y = t + 0.006;
  innerBottom.receiveShadow = true;

  const wallH = h - t;
  const front = new THREE.Mesh(new THREE.BoxGeometry(w, wallH, t), woodMat);
  front.position.set(0, t + wallH * 0.5, d * 0.5 - t * 0.5);
  const back = new THREE.Mesh(new THREE.BoxGeometry(w, wallH, t), woodMat);
  back.position.set(0, t + wallH * 0.5, -d * 0.5 + t * 0.5);
  const left = new THREE.Mesh(new THREE.BoxGeometry(t, wallH, d - t * 2), woodMat);
  left.position.set(-w * 0.5 + t * 0.5, t + wallH * 0.5, 0);
  const right = new THREE.Mesh(new THREE.BoxGeometry(t, wallH, d - t * 2), woodMat);
  right.position.set(w * 0.5 - t * 0.5, t + wallH * 0.5, 0);

  // Forro interno escuro nas 4 paredes para evidenciar a profundidade
  const linerFB = new THREE.BoxGeometry(w - t * 2 - 0.01, wallH - 0.01, 0.01);
  const linerFront = new THREE.Mesh(linerFB, innerMat);
  linerFront.position.set(0, t + wallH * 0.5, d * 0.5 - t - 0.005);
  const linerBack = new THREE.Mesh(linerFB, innerMat);
  linerBack.position.set(0, t + wallH * 0.5, -d * 0.5 + t + 0.005);
  const linerLR = new THREE.BoxGeometry(0.01, wallH - 0.01, d - t * 2 - 0.01);
  const linerLeft = new THREE.Mesh(linerLR, innerMat);
  linerLeft.position.set(-w * 0.5 + t + 0.005, t + wallH * 0.5, 0);
  const linerRight = new THREE.Mesh(linerLR, innerMat);
  linerRight.position.set(w * 0.5 - t - 0.005, t + wallH * 0.5, 0);

  // Borda metálica superior fina destacando a abertura do baú
  const rimFront = new THREE.Mesh(new THREE.BoxGeometry(w + 0.01, 0.024, t + 0.008), metalMat);
  rimFront.position.set(0, h - 0.01, d * 0.5 - t * 0.5);
  const rimBack = rimFront.clone();
  rimBack.position.z = -d * 0.5 + t * 0.5;

  // Cintas metálicas externas
  const band1 = new THREE.Mesh(new THREE.BoxGeometry(0.055, h + 0.01, d + 0.018), metalMat);
  band1.position.set(-0.28, h * 0.5, 0);
  const band2 = band1.clone();
  band2.position.x = 0.28;

  // Evitar que a cinta corte o topo da cavidade: refazer como tiras front/back/side externas
  band1.scale.set(0, 0, 0);
  band2.scale.set(0, 0, 0);
  for (const bx of [-0.28, 0.28]) {
    const bFront = new THREE.Mesh(new THREE.BoxGeometry(0.055, h, 0.018), metalMat);
    bFront.position.set(bx, h * 0.5, d * 0.5 + 0.009);
    const bBack = bFront.clone();
    bBack.position.z = -d * 0.5 - 0.009;
    g.add(bFront, bBack);
  }

  for (const wall of [front, back, left, right]) {
    wall.castShadow = true;
    wall.receiveShadow = true;
  }

  // Pequena luz interna acionada ao abrir o baú para revelar a cavidade
  const innerLight = new THREE.PointLight('#ffe8be', 0, 1.85, 2);
  innerLight.position.set(0, 0.34, 0);

  const lidPivot = new THREE.Group();
  lidPivot.position.set(0, h, -d * 0.5);
  const lid = new THREE.Mesh(new THREE.BoxGeometry(w + 0.02, 0.08, d + 0.02), woodMat);
  lid.position.set(0, 0.04, d * 0.5);
  lid.castShadow = true;
  const lidLiner = new THREE.Mesh(new THREE.BoxGeometry(w - t * 2, 0.012, d - t * 2), innerMat);
  lidLiner.position.set(0, 0.002, d * 0.5);
  const latch = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, 0.03), metalMat);
  latch.position.set(0, 0.01, d + 0.02);
  lidPivot.add(lid, lidLiner, latch);

  g.add(
    bottom, innerBottom,
    front, back, left, right,
    linerFront, linerBack, linerLeft, linerRight,
    rimFront, rimBack, innerLight, lidPivot
  );
  return { group: g, lidPivot, innerLight, surfaceY: t + 0.03 };
}

export function buildLevel(stageNum, tx, seed = null, difficulty = 'medium') {
  const diffKey = (difficulty === 'easy' || difficulty === 'insane') ? difficulty : 'medium';
  const cleanStage = Math.max(1, Math.min(9, Math.round(Number(stageNum) || 1)));
  const useSeed = seed ?? (cleanStage * 7919 + (cleanStage >= 9 ? Math.floor(Math.random() * 99999) : 1337));
  const rng = mulberry32(useSeed);
  const info = STAGE_INFO[cleanStage - 1] || STAGE_INFO[0];
  const theme = getStageTheme(cleanStage);
  const cs = 3.8;
  const cols = cleanStage === 8 ? 19 : cleanStage >= 5 ? 17 : 15;
  const rows = cleanStage === 8 ? 19 : cleanStage >= 5 ? 17 : 15;
  const wallH = theme.wallH;
  const worldW = cols * cs;
  const worldH = rows * cs;

  // Iluminação progressiva real por dificuldade
  const fogMult = diffKey === 'easy' ? 0.58 : diffKey === 'insane' ? 1.75 : 1.35;
  const ambIntensity = diffKey === 'easy'
    ? Math.max(0.88, theme.ambient * 2.1)
    : diffKey === 'insane'
      ? 0.01
      : 0.045;
  const hemiSky = diffKey === 'insane' ? '#1c1f24' : diffKey === 'medium' ? '#70685a' : theme.hemiSky;
  const hemiGround = diffKey === 'insane' ? '#07080a' : diffKey === 'medium' ? '#181410' : theme.hemiGround;
  const bgHex = diffKey === 'insane' ? '#030304' : theme.bg;
  const fogHex = diffKey === 'insane' ? '#040406' : theme.fog;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(bgHex);
  scene.fog = new THREE.FogExp2(fogHex, theme.fogDensity * fogMult);

  const hemi = new THREE.HemisphereLight(hemiSky, hemiGround, ambIntensity);
  scene.add(hemi);

  const { grid, carved } = generateMazeGrid(cols, rows, rng, cleanStage === 4 ? 0.34 : 0.25);
  const { lowGrid, lowOpenings } = carveLowOpenings(grid, cols, rows, theme.lowCount, rng);
  const { wallMat, floorMat, ceilMat } = getThemeMaterials(theme, tx, cols, rows);

  const woodMat = tx.getWoodMaterial(theme.wall === 'storage' ? '#7a5a3a' : '#9c734b');
  const metalMat = tx.getMetalMaterial('#8a949e', 0.36, 0.78);
  const brassMat = tx.getMetalMaterial('#c9a24b', 0.28, 0.88);
  const trimMat = tx.getMetalMaterial('#4a5058', 0.48, 0.55);
  const chestInnerMat = new THREE.MeshStandardMaterial({ color: '#140f0c', roughness: 0.96, metalness: 0.02 });

  // Floor & Ceiling
  const floorGeo = new THREE.PlaneGeometry(worldW, worldH);
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(worldW / 2, 0, worldH / 2);
  floor.receiveShadow = true;
  scene.add(floor);

  const ceil = new THREE.Mesh(floorGeo, ceilMat);
  ceil.rotation.x = Math.PI / 2;
  ceil.position.set(worldW / 2, wallH, worldH / 2);
  scene.add(ceil);

  // Animated water sheet for flooded/poolrooms/tunnel stages
  let waterMesh = null;
  let waterNormal = null;
  if (theme.water) {
    waterNormal = tx.getWaterNormal();
    waterNormal.repeat.set(cols * 0.9, rows * 0.9);
    waterMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(worldW, worldH),
      new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(theme.waterColor),
        roughness: theme.waterRoughness ?? 0.14,
        metalness: 0.12,
        transparent: true,
        opacity: theme.waterOpacity ?? 0.58,
        normalMap: waterNormal,
        normalScale: new THREE.Vector2(theme.waterNormalScale ?? 0.45, theme.waterNormalScale ?? 0.45),
        envMapIntensity: 1.35
      })
    );
    waterMesh.rotation.x = -Math.PI / 2;
    waterMesh.position.set(worldW / 2, 0.11, worldH / 2);
    scene.add(waterMesh);
  }
  const waterRipples = [];
  if (waterMesh) {
    const rippleGeo = new THREE.TorusGeometry(1, 0.014, 5, 40);
    for (let i = 0; i < 8; i++) {
      const rings = [0, 0.16].map(() => {
        const ring = new THREE.Mesh(rippleGeo, new THREE.MeshBasicMaterial({
          color: '#d9f0ea', transparent: true, opacity: 0, depthWrite: false
        }));
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.128;
        ring.visible = false;
        ring.renderOrder = 2;
        scene.add(ring);
        return ring;
      });
      waterRipples.push({ rings, age: Infinity, x: 0, z: 0, strength: 1 });
    }
  }

  // Walls via InstancedMesh
  const wallCells = [];
  for (let z = 0; z < rows; z++) {
    for (let x = 0; x < cols; x++) {
      if (grid[z][x] === 1) wallCells.push({ x, z });
    }
  }
  const wallGeo = new THREE.BoxGeometry(cs, wallH, cs);
  const wallInst = new THREE.InstancedMesh(wallGeo, wallMat, wallCells.length);
  wallInst.castShadow = false;
  wallInst.receiveShadow = true;
  const dummy = new THREE.Object3D();
  wallCells.forEach((c, idx) => {
    dummy.position.set((c.x + 0.5) * cs, wallH / 2, (c.z + 0.5) * cs);
    dummy.updateMatrix();
    wallInst.setMatrixAt(idx, dummy.matrix);
  });
  wallInst.instanceMatrix.needsUpdate = true;
  scene.add(wallInst);

  // Low crouch-only wall openings (solid lintel from y=1.32..wallH)
  const lowClearH = 1.32;
  const lintelH = wallH - lowClearH;
  const lintelGeo = new THREE.BoxGeometry(cs, lintelH, cs);
  const warnTex = tx.getSignTexture('ABAIXE', ['[C]'], '#1c1917', '#eab308');
  const warnMat = new THREE.MeshStandardMaterial({ map: warnTex, roughness: 0.72, metalness: 0.1 });
  for (const op of lowOpenings) {
    const cx = (op.x + 0.5) * cs;
    const cz = (op.z + 0.5) * cs;
    const lintel = new THREE.Mesh(lintelGeo, wallMat);
    lintel.position.set(cx, lowClearH + lintelH / 2, cz);
    lintel.receiveShadow = true;
    scene.add(lintel);

    const beam = new THREE.Mesh(new THREE.BoxGeometry(cs * 1.01, 0.11, cs * 1.01), trimMat);
    beam.position.set(cx, lowClearH + 0.04, cz);
    scene.add(beam);

    const signMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.28), warnMat);
    if (op.axis === 'x') {
      signMesh.position.set(cx - cs / 2 - 0.02, lowClearH + 0.36, cz);
      signMesh.rotation.y = -Math.PI / 2;
      const sign2 = signMesh.clone();
      sign2.position.x = cx + cs / 2 + 0.02;
      sign2.rotation.y = Math.PI / 2;
      scene.add(sign2);
    } else {
      signMesh.position.set(cx, lowClearH + 0.36, cz - cs / 2 - 0.02);
      signMesh.rotation.y = Math.PI;
      const sign2 = signMesh.clone();
      sign2.position.z = cz + cs / 2 + 0.02;
      sign2.rotation.y = 0;
      scene.add(sign2);
    }
    scene.add(signMesh);
  }

  // Ceiling lights (matched contract: { light, mat, baseIntensity, flicker, phase })
  const lights = [];
  const emissiveBase = diffKey === 'easy' ? 1.85 : diffKey === 'insane' ? 0.18 : 0.85;
  const lightMaxBudget = diffKey === 'easy' ? 24 : diffKey === 'insane' ? 10 : 20;
  const lightIntensity = diffKey === 'easy'
    ? theme.lightInt * 1.35
    : diffKey === 'insane'
      ? theme.lightInt * 0.22
      : theme.lightInt * 0.92;
  const lightDist = diffKey === 'easy' ? cs * 5.2 : diffKey === 'insane' ? cs * 0.95 : cs * 1.42;
  const lightDecay = diffKey === 'easy' ? 1.2 : diffKey === 'insane' ? 2.8 : 2.35;
  const flickerChance = diffKey === 'easy' ? 0.0 : diffKey === 'insane' ? 0.65 : 0.22;
  const diffMat = new THREE.MeshStandardMaterial({
    color: diffKey === 'insane' ? '#2c2924' : '#fff8ea',
    emissive: new THREE.Color(theme.lightColor),
    emissiveIntensity: emissiveBase,
    roughness: 0.25
  });
  const fixtureGeo = new THREE.BoxGeometry(1.25, 0.05, 0.48);
  let lightBudget = 0;
  for (let z = 1; z < rows - 1; z += 2) {
    for (let x = 1; x < cols - 1; x += 2) {
      if (grid[z][x] !== 0) continue;
      const fx = new THREE.Mesh(fixtureGeo, diffMat);
      fx.position.set((x + 0.5) * cs, wallH - 0.04, (z + 0.5) * cs);
      scene.add(fx);
      if (lightBudget < lightMaxBudget) {
        const lm = diffMat.clone();
        fx.material = lm;
        const pt = new THREE.PointLight(theme.lightColor, lightIntensity, lightDist, lightDecay);
        pt.position.set((x + 0.5) * cs, wallH - 0.36, (z + 0.5) * cs);
        scene.add(pt);
        lights.push({ light: pt, mat: lm, baseIntensity: lightIntensity, flicker: rng() < flickerChance, phase: rng() * 25 });
        lightBudget++;
      }
    }
  }

  // Floating dust
  const dustGeo = new THREE.BufferGeometry();
  const dustCount = 240;
  const dPos = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++) {
    dPos[i * 3] = rng() * worldW;
    dPos[i * 3 + 1] = 0.35 + rng() * (wallH - 0.6);
    dPos[i * 3 + 2] = rng() * worldH;
  }
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
  const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({
    size: 0.08, map: tx.getParticleTexture(), transparent: true, opacity: 0.35, depthWrite: false
  }));
  scene.add(dust);

  // Spawn & Exit rooms
  const spawnCell = { x: 2, z: 2 };
  const exitCell = { x: cols - 2, z: rows - 2 };
  const spawn = { x: (spawnCell.x + 0.5) * cs, z: (spawnCell.z + 0.5) * cs };
  const exitPos = { x: (exitCell.x + 0.5) * cs, z: (exitCell.z + 0.5) * cs };

  // Guaranteed unique walkable cells (excluding lowGrid openings)
  const usable = carved
    .filter(c => lowGrid[c.z][c.x] === 0)
    .filter(c => Math.hypot(c.x - spawnCell.x, c.z - spawnCell.z) > 1.8)
    .filter(c => Math.hypot(c.x - exitCell.x, c.z - exitCell.z) > 1.8)
    .sort(() => rng() - 0.5);

  const taken = new Set();
  const obstacles = [];
  const takeCell = (minDist = 0) => {
    for (const c of usable) {
      const k = `${c.x},${c.z}`;
      if (taken.has(k)) continue;
      if (Math.hypot(c.x - spawnCell.x, c.z - spawnCell.z) < minDist) continue;
      taken.add(k);
      return c;
    }
    return usable[0] || { x: 3, z: 3 };
  };

  // Exit door
  const doorPivot = new THREE.Group();
  doorPivot.position.set(exitPos.x - 1.05, 0, exitPos.z - cs / 2 + 0.25);
  const doorLeaf = new THREE.Mesh(new THREE.BoxGeometry(2.1, 2.55, 0.14), tx.getDoorMaterial('exit'));
  doorLeaf.position.set(1.05, 1.275, 0);
  doorLeaf.castShadow = true;
  doorPivot.add(doorLeaf);
  scene.add(doorPivot);

  const exitSign = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.36, 0.08), tx.getExitSignMaterial());
  exitSign.position.set(exitPos.x, 2.86, exitPos.z - cs / 2 + 0.28);
  scene.add(exitSign);
  const exitLight = new THREE.PointLight('#10b981', 5.5, 9.5, 1.8);
  exitLight.position.set(exitPos.x, 2.5, exitPos.z - cs / 2 + 0.9);
  scene.add(exitLight);
  const exitDoorZ = exitPos.z - cs / 2 + 0.25;
  const escapeSurface = new THREE.Mesh(
    new THREE.PlaneGeometry(1.98, 2.42),
    new THREE.MeshStandardMaterial({
      color: '#f8fafc', emissive: '#ffffff', emissiveIntensity: 2.4,
      roughness: 0.95, metalness: 0, side: THREE.DoubleSide
    })
  );
  escapeSurface.position.set(exitPos.x, 1.28, exitDoorZ + 0.11);
  escapeSurface.visible = false;
  scene.add(escapeSurface);
  const escapeLight = new THREE.PointLight('#fff8e8', 0, 8.5, 1.35);
  escapeLight.position.set(exitPos.x, 1.45, exitDoorZ + 0.62);
  scene.add(escapeLight);

  const doors = [{
    id: 'door_exit',
    label: cleanStage === 8 ? 'Comporta Final' : 'Porta de Saída',
    gx: exitCell.x,
    gz: exitCell.z,
    pos: { x: exitPos.x, z: exitPos.z - cs / 2 + 0.45 },
    pivot: doorPivot,
    locked: true,
    open: false,
    openAngle: 0,
    targetAngle: 0,
    requiresPower: true,
    requiresKeys: 5,
    requiresCode: true,
    isExit: true,
    escapeSurface,
    escapeLight
  }];
  grid[exitCell.z][exitCell.x] = 0;

  // 5-digit exit code
  const codeDigits = Array.from({ length: 5 }, () => Math.floor(rng() * 10));
  const code = codeDigits.join('');

  // Breaker / Power Switch
  // Strictly mounted flat against a REAL solid wall face — NEVER floating in the corridor!
  const wallDirs = [
    { dx: 0, dz: -1, nx: 0, nz: 1 },
    { dx: 0, dz: 1, nx: 0, nz: -1 },
    { dx: -1, dz: 0, nx: 1, nz: 0 },
    { dx: 1, dz: 0, nx: -1, nz: 0 }
  ];
  const findWallMount = () => {
    let best = null;
    let bestScore = -1;
    for (let z = 1; z < rows - 1; z++) {
      for (let x = 1; x < cols - 1; x++) {
        if (grid[z][x] !== 0) continue;
        if (x === spawnCell.x && z === spawnCell.z) continue;
        if (x === exitCell.x && z === exitCell.z) continue;
        const dSpawn = Math.hypot(x - spawnCell.x, z - spawnCell.z);
        if (dSpawn < 2.2) continue;
        for (const d of wallDirs) {
          const wx = x + d.dx;
          const wz = z + d.dz;
          if (wx < 0 || wz < 0 || wx >= cols || wz >= rows) continue;
          if (grid[wz][wx] === 1) {
            // Prefer clearly visible corridor wall close-to-mid distance from spawn
            const score = (dSpawn > 2.4 && dSpawn < 7.5 ? 20 : 10) + rng() * 5;
            if (score > bestScore) {
              bestScore = score;
              const faceX = d.dx !== 0 ? (wx + (d.dx > 0 ? 0 : 1)) * cs : (x + 0.5) * cs;
              const faceZ = d.dz !== 0 ? (wz + (d.dz > 0 ? 0 : 1)) * cs : (z + 0.5) * cs;
              best = { x, z, faceX, faceZ, nx: d.nx, nz: d.nz };
            }
          }
        }
      }
    }
    return best;
  };
  const wm = findWallMount() || { x: spawnCell.x, z: spawnCell.z, faceX: (spawnCell.x + 0.5) * cs, faceZ: spawnCell.z * cs, nx: 0, nz: 1 };
  taken.add(`${wm.x},${wm.z}`);
  const swMountY = 1.48;
  const swPos = { x: wm.faceX + wm.nx * 0.55, z: wm.faceZ + wm.nz * 0.55 };

  const swGroup = new THREE.Group();
  swGroup.position.set(wm.faceX + wm.nx * 0.24, swMountY, wm.faceZ + wm.nz * 0.24);
  swGroup.rotation.y = Math.atan2(wm.nx, wm.nz);
  obstacles.push({ x: swGroup.position.x, z: swGroup.position.z, halfWidth: 0.38, halfDepth: 0.22, yaw: swGroup.rotation.y, type: 'breaker' });

  const pbCaseMat = tx.getBrushedAluminumMaterial?.('#4b5563', 0.42, 0.72) || metalMat;
  const pbInnerMat = tx.getBrushedAluminumMaterial?.('#1b2026', 0.78, 0.42) || metalMat;
  const pbCopperMat = tx.getBrushedAluminumMaterial?.('#b45309', 0.28, 0.88) || brassMat;
  const pbConduitMat = tx.getBrushedAluminumMaterial?.('#7c8794', 0.36, 0.82) || metalMat;
  const pbDarkPlastic = tx.getLeatherMaterial?.('#181a1f', 1, 1) || new THREE.MeshStandardMaterial({ color: '#181a1f', roughness: 0.65 });
  const pbLabelTex = (() => {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 160;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#eab308'; ctx.fillRect(0, 0, 256, 160);
    ctx.strokeStyle = '#18181b'; ctx.lineWidth = 10; ctx.strokeRect(8, 8, 240, 144);
    ctx.fillStyle = '#18181b';
    ctx.beginPath(); ctx.moveTo(128, 22); ctx.lineTo(156, 70); ctx.lineTo(100, 70); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#eab308';
    ctx.beginPath(); ctx.moveTo(130, 32); ctx.lineTo(118, 52); ctx.lineTo(129, 52); ctx.lineTo(124, 65); ctx.lineTo(139, 46); ctx.lineTo(129, 46); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#18181b';
    ctx.font = 'bold 26px Arial, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('PERIGO 220V', 128, 108);
    ctx.font = 'bold 18px monospace';
    ctx.fillText('SETOR ZERO - QDG', 128, 134);
    return new THREE.CanvasTexture(c);
  })();
  const pbLabelMat = new THREE.MeshStandardMaterial({ map: pbLabelTex, roughness: 0.42, metalness: 0.12 });

  // Hollow steel enclosure (back + left + right + top + bottom — REAL interior cavity!)
  const pbW = 0.66, pbH = 0.88, pbD = 0.24, pbT = 0.028;
  const backPlate = new THREE.Mesh(new THREE.BoxGeometry(pbW, pbH, pbT), pbInnerMat);
  backPlate.position.z = -pbD * 0.5 + pbT * 0.5;
  const leftW = new THREE.Mesh(new THREE.BoxGeometry(pbT, pbH, pbD), pbCaseMat);
  leftW.position.x = -pbW * 0.5 + pbT * 0.5;
  const rightW = new THREE.Mesh(new THREE.BoxGeometry(pbT, pbH, pbD), pbCaseMat);
  rightW.position.x = pbW * 0.5 - pbT * 0.5;
  const topW = new THREE.Mesh(new THREE.BoxGeometry(pbW, pbT, pbD), pbCaseMat);
  topW.position.y = pbH * 0.5 - pbT * 0.5;
  const botW = new THREE.Mesh(new THREE.BoxGeometry(pbW, pbT, pbD), pbCaseMat);
  botW.position.y = -pbH * 0.5 + pbT * 0.5;
  [backPlate, leftW, rightW, topW, botW].forEach(m => { m.castShadow = true; m.receiveShadow = true; });
  swGroup.add(backPlate, leftW, rightW, topW, botW);

  // Interior DIN rails, copper busbars, colored wiring & 4 individual 3D breakers
  const railTop = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.04, 0.025), pbConduitMat);
  railTop.position.set(0, 0.14, -0.075);
  const railBot = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.04, 0.025), pbConduitMat);
  railBot.position.set(0, -0.14, -0.075);
  const busL = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.56, 0.018), pbCopperMat);
  busL.position.set(-0.22, 0, -0.082);
  const busR = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.56, 0.018), pbCopperMat);
  busR.position.set(0.22, 0, -0.082);
  swGroup.add(railTop, railBot, busL, busR);

  const wireColors = ['#dc2626', '#2563eb', '#eab308', '#16a34a'];
  const breakerToggles = [];
  for (let i = 0; i < 4; i++) {
    const bx = -0.135 + i * 0.09;
    const brkBody = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.19, 0.075), pbDarkPlastic);
    brkBody.position.set(bx, 0.14, -0.04);
    const tog = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.06, 0.036), i === 0 ? new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.4 }) : new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.42 }));
    tog.position.set(bx, 0.14, 0.008);
    tog.rotation.x = 0.52;
    breakerToggles.push(tog);
    const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.34, 6), new THREE.MeshStandardMaterial({ color: wireColors[i], roughness: 0.55 }));
    wire.position.set(bx, -0.06, -0.055);
    swGroup.add(brkBody, tog, wire);
  }

  // Main heavy red/brass throw lever inside cavity
  const leverBase = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.12, 0.06), pbDarkPlastic);
  leverBase.position.set(0, -0.14, -0.042);
  const lever = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.22, 0.042), pbCopperMat);
  lever.position.set(0, -0.12, 0.015);
  lever.rotation.x = 0.65;
  const leverGrip = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.1, 10), new THREE.MeshStandardMaterial({ color: '#b91c1c', roughness: 0.48 }));
  leverGrip.rotation.z = Math.PI * 0.5;
  leverGrip.position.set(0, 0.105, 0);
  lever.add(leverGrip);
  swGroup.add(leverBase, lever);

  // Steel conduits running flush along the wall to ceiling & floor!
  const topPipeLen = Math.max(0.4, wallH - (swMountY + pbH * 0.5));
  const botPipeLen = Math.max(0.2, swMountY - pbH * 0.5);
  for (const cx of [-0.17, 0.17]) {
    const cTop = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, topPipeLen, 10), pbConduitMat);
    cTop.position.set(cx, pbH * 0.5 + topPipeLen * 0.5, -0.04);
    const cBot = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, botPipeLen, 10), pbConduitMat);
    cBot.position.set(cx, -pbH * 0.5 - botPipeLen * 0.5, -0.04);
    const clamp = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.03, 0.06), pbCaseMat);
    clamp.position.set(cx, pbH * 0.5 + 0.18, -0.04);
    swGroup.add(cTop, cBot, clamp);
  }

  // Hinged front door with industrial warning decal, latch & cylinder hinges
  const pbDoorPivot = new THREE.Group();
  pbDoorPivot.position.set(-pbW * 0.5 + 0.014, 0, pbD * 0.5);
  const pbDoorLeaf = new THREE.Mesh(new THREE.BoxGeometry(pbW - 0.028, pbH - 0.028, 0.024), pbCaseMat);
  pbDoorLeaf.position.set((pbW - 0.028) * 0.5, 0, 0);
  pbDoorLeaf.castShadow = true;
  const label = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.2), pbLabelMat);
  label.position.set((pbW - 0.028) * 0.5, 0.11, 0.015);
  const latch = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.14, 0.032), pbConduitMat);
  latch.position.set(pbW - 0.085, 0, 0.018);
  for (const hy of [-0.26, 0.26]) {
    const hinge = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.075, 8), pbConduitMat);
    hinge.position.set(0.0, hy, 0.012);
    pbDoorPivot.add(hinge);
  }
  pbDoorPivot.add(pbDoorLeaf, label, latch);
  pbDoorPivot.rotation.y = -1.65;
  swGroup.add(pbDoorPivot);

  // Status LED mounted on enclosure top header (red = off, green = on)
  const swLedMat = new THREE.MeshStandardMaterial({ color: '#dc2626', emissive: new THREE.Color('#dc2626'), emissiveIntensity: 1.65, roughness: 0.22 });
  const swLedBezel = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.048, 0.03, 12), pbDarkPlastic);
  swLedBezel.rotation.x = Math.PI * 0.5;
  swLedBezel.position.set(0, pbH * 0.5 - 0.045, pbD * 0.5 + 0.008);
  const swLed = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 12), swLedMat);
  swLed.position.set(0, pbH * 0.5 - 0.045, pbD * 0.5 + 0.022);
  const swPt = new THREE.PointLight('#ef4444', 3.0, 6.2, 2);
  swPt.position.set(0, 0.18, 0.62);
  swGroup.add(swLedBezel, swLed, swPt);
  scene.add(swGroup);

  const interactables = [{
    id: 'switch_power',
    type: 'power',
    label: 'Caixa de Energia',
    pos: swPos,
    mountPos: { x: wm.faceX, y: swMountY, z: wm.faceZ },
    wallNormal: { x: wm.nx, z: wm.nz },
    activated: false,
    mesh: swGroup,
    doorPivot: pbDoorPivot,
    doorOpen: true,
    breakerToggles,
    ledMat: swLedMat,
    lever,
    pt: swPt
  }];

  // Grounded pickups + interactive chests
  const pickups = [];
  const chests = [];

  const placeOnFurniture = (cell, furnKind, itemSpec, faceYaw = 0) => {
    const px = (cell.x + 0.5) * cs;
    const pz = (cell.z + 0.5) * cs;
    if (furnKind === 'chest') {
      const ch = buildChest(woodMat, metalMat, chestInnerMat);
      ch.group.position.set(px, 0, pz);
      ch.group.rotation.y = faceYaw;
      scene.add(ch.group);
      obstacles.push({ x: px, z: pz, halfWidth: 0.46, halfDepth: 0.30, yaw: faceYaw, type: 'chest' });

      // Item posicionado fisicamente dentro da cavidade oca do baú
      itemSpec.mesh.position.set(px, ch.surfaceY + 0.015, pz);
      itemSpec.mesh.visible = false;
      scene.add(itemSpec.mesh);

      const chestObj = {
        id: `chest_${chests.length + 1}`,
        type: 'chest',
        label: 'Baú',
        pos: { x: px, z: pz },
        activated: false,
        open: false,
        angle: 0,
        targetAngle: 0,
        lidPivot: ch.lidPivot,
        innerLight: ch.innerLight,
        containsId: itemSpec.id
      };
      chests.push(chestObj);
      interactables.push(chestObj);

      pickups.push({
        ...itemSpec,
        pos: { x: px, z: pz },
        collected: false,
        inChestId: chestObj.id
      });
    } else {
      const furn = furnKind === 'shelf' ? buildShelf(metalMat, woodMat) : buildDesk(woodMat, metalMat);
      furn.group.position.set(px, 0, pz);
      furn.group.rotation.y = faceYaw;
      scene.add(furn.group);
      obstacles.push(furnKind === 'shelf'
        ? { x: px, z: pz, halfWidth: 0.62, halfDepth: 0.30, yaw: faceYaw, type: 'shelf' }
        : { x: px, z: pz, halfWidth: 0.64, halfDepth: 0.38, yaw: faceYaw, type: 'desk' });

      itemSpec.mesh.position.set(px, furn.surfaceY, pz);
      itemSpec.mesh.rotation.y = (rng() - 0.5) * 0.45;
      scene.add(itemSpec.mesh);

      pickups.push({
        ...itemSpec,
        pos: { x: px, z: pz },
        collected: false,
        inChestId: null
      });
    }
  };

  // 5 KEYS (desks, shelves, chests — ALL resting solidly!)
  for (let i = 1; i <= 5; i++) {
    const c = takeCell(i === 1 ? 1.8 : 2.3);
    const kind = i % 3 === 0 ? 'chest' : (i % 2 === 0 ? 'shelf' : 'desk');
    placeOnFurniture(c, kind, {
      id: `key_${i}`,
      kind: 'key',
      name: `Chave #${i}`,
      color: '#c9a24b',
      desc: `Chave de latão (${i}/5) necessária para destrancar a saída.`,
      mesh: buildKeyMesh(brassMat, trimMat)
    }, rng() * Math.PI * 2);
  }

  // 5 CODE FRAGMENTS (digits 1..5 of the exit code)
  for (let i = 1; i <= 5; i++) {
    const c = takeCell(2.0);
    const kind = i % 2 === 0 ? 'chest' : 'desk';
    const digit = codeDigits[i - 1];
    placeOnFurniture(c, kind, {
      id: `code_${i}`,
      kind: 'code',
      digit,
      codeIndex: i,
      name: `Código #${i}: ${digit}`,
      color: '#f4efe0',
      desc: `Cartão rasgado com o ${i}º dígito da comporta: ${digit}.`,
      mesh: buildCodeCardMesh(tx, digit, i)
    }, rng() * Math.PI * 2);
  }

  // Stage lore document (Kevillyn & Millon)
  const docData = STAGE_LORE_DOCS[cleanStage] || STAGE_LORE_DOCS[1];
  placeOnFurniture(takeCell(1.6), 'desk', {
    id: docData.id,
    kind: 'doc',
    name: docData.title,
    color: '#efe7d2',
    desc: docData.body.slice(0, 88) + '...',
    docBody: docData.body,
    doc: docData,
    mesh: buildDocMesh(tx, docData.title)
  }, rng() * Math.PI * 2);

  // Batteries & medkit
  for (let i = 1; i <= 2; i++) {
    placeOnFurniture(takeCell(2.0), 'shelf', {
      id: `battery_${i}`,
      kind: 'battery',
      name: 'Pilha Alcalina',
      color: '#d97706',
      desc: 'Recarrega +55% da lanterna.',
      mesh: buildBatteryMesh()
    }, rng() * Math.PI * 2);
  }
  placeOnFurniture(takeCell(2.4), 'desk', {
    id: 'medkit_1',
    kind: 'medkit',
    name: 'Kit de Primeiros Socorros',
    color: '#b91c1c',
    desc: 'Restaura +45 de Saúde e +20 de Sanidade.',
    mesh: buildMedkitMesh()
  }, rng() * Math.PI * 2);

  // Stage 7/8 signage
  if (cleanStage === 7 || cleanStage === 8) {
    const plaqueTex = tx.getSignTexture('SETOR ZERO — 1998', ['ACESSO RESTRITO'], '#1e293b', '#f8fafc');
    const plaque = new THREE.Mesh(
      new THREE.PlaneGeometry(1.7, 0.9),
      new THREE.MeshStandardMaterial({ map: plaqueTex, roughness: 0.45, metalness: 0.25 })
    );
    plaque.position.set(spawn.x, 1.9, spawn.z - cs / 2 + 0.08);
    scene.add(plaque);
  }

  // Optional floor steam traps in Stage 8
  const traps = [];
  if (theme.traps) {
    for (let i = 0; i < 4; i++) {
      const tcCell = takeCell(3.0);
      const tc = { x: (tcCell.x + 0.5) * cs, z: (tcCell.z + 0.5) * cs };
      const grate = new THREE.Mesh(
        new THREE.BoxGeometry(1.3, 0.07, 1.3),
        new THREE.MeshStandardMaterial({ color: '#78350f', metalness: 0.65, roughness: 0.45 })
      );
      grate.position.set(tc.x, 0.035, tc.z);
      const hazardGlow = new THREE.PointLight('#ea580c', 2.0, 4.8, 2);
      hazardGlow.position.set(tc.x, 0.4, tc.z);
      scene.add(grate, hazardGlow);
      traps.push({ pos: tc, radius: 1.0, timer: rng() * 4, active: false, light: hazardGlow, grate });
    }
  }

  const objectives = [
    { id: 'obj_keys', text: 'Chaves: 0/5', done: false },
    { id: 'obj_codes', text: 'Códigos: 0/5 (_____)', done: false },
    { id: 'obj_power', text: 'Religar Disjuntor de Energia', done: false },
    { id: 'obj_exit', text: cleanStage === 8 ? 'Abrir a Comporta Final' : 'Abrir a Porta de Saída', done: false }
  ];

  // Entities away from spawn
  const farCells = carved
    .filter(c => lowGrid[c.z][c.x] === 0 && Math.hypot(c.x - spawnCell.x, c.z - spawnCell.z) >= 5.5)
    .sort(() => rng() - 0.5);
  const entitySpecs = theme.entities.map((type, i) => {
    const sc = farCells[i * 3] || exitCell;
    const patrol = [];
    for (let k = 0; k < 4; k++) {
      const pc = farCells[(i * 3 + k * 2) % Math.max(1, farCells.length)] || sc;
      patrol.push({ x: (pc.x + 0.5) * cs, z: (pc.z + 0.5) * cs });
    }
    return { type, spawn: { x: (sc.x + 0.5) * cs, z: (sc.z + 0.5) * cs }, patrol };
  });

  return {
    stageNum: cleanStage,
    difficulty: diffKey,
    info,
    seed: useSeed,
    scene,
    grid,
    lowGrid,
    lowClearH,
    lowOpenings,
    cols,
    rows,
    cellSize: cs,
    wallHeight: wallH,
    spawn,
    exitPos,
    code,
    codeA: code.slice(0, 2),
    codeB: code.slice(2),
    codeDigits,
    collectedCodeDigits: Array(5).fill('_'),
    keysCollected: 0,
    codesCollected: 0,
    powerOn: false,
    doors,
    pickups,
    chests,
    interactables,
    traps,
    lights,
    dust,
    waterMesh,
    waterNormal,
    waterRipples,
    obstacles,
    entitySpecs,
    objectives
  };
}

// ---------- MODERN ARCHITECTURAL LOBBY ----------
export function buildLobbyLevel(tx, padsSpec = null) {
  const cs = 2;
  const cols = 14;
  const rows = 14;
  const wallH = 4.2;
  const width = cols * cs;
  const depth = rows * cs;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#1c1e24');
  scene.fog = new THREE.FogExp2('#1c1e24', 0.016);

  scene.add(new THREE.HemisphereLight('#f8f6f0', '#444038', 0.95));
  const keyLight = new THREE.DirectionalLight('#fff6e5', 0.95);
  keyLight.position.set(width * 0.5, 9, depth * 0.65);
  scene.add(keyLight);

  const grid = Array.from({ length: rows }, (_, z) =>
    Array.from({ length: cols }, (_, x) => (x === 0 || z === 0 || x === cols - 1 || z === rows - 1 ? 1 : 0))
  );

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(width, depth),
    tx.getConcreteFloor('#a6a8ad', 7, 7)
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(width / 2, 0, depth / 2);
  floor.receiveShadow = true;
  scene.add(floor);

  const ceil = new THREE.Mesh(
    new THREE.PlaneGeometry(width, depth),
    tx.getDropCeiling('#f2efe9', 7, 7)
  );
  ceil.rotation.x = Math.PI / 2;
  ceil.position.set(width / 2, wallH, depth / 2);
  scene.add(ceil);

  const wallMat = tx.getLobbyWall(4, 1);
  const wallThick = 0.5;
  const backW = new THREE.Mesh(new THREE.BoxGeometry(width, wallH, wallThick), wallMat);
  backW.position.set(width / 2, wallH / 2, 0.25);
  const frontW = backW.clone();
  frontW.position.z = depth - 0.25;
  const leftW = new THREE.Mesh(new THREE.BoxGeometry(wallThick, wallH, depth), wallMat);
  leftW.position.set(0.25, wallH / 2, depth / 2);
  const rightW = leftW.clone();
  rightW.position.x = width - 0.25;
  scene.add(backW, frontW, leftW, rightW);

  const woodTrim = tx.getWoodMaterial('#7d5a3b');
  const trim = new THREE.Mesh(new THREE.BoxGeometry(width - 1, 0.35, 0.08), woodTrim);
  trim.position.set(width / 2, 0.175, 0.54);
  scene.add(trim);

  const boardTex = tx.getSignTexture('BACKROOMS TERROR', ['LOBBY • SALAS 1 A 4'], '#14171f', '#f4ebd0');
  const board = new THREE.Mesh(
    new THREE.PlaneGeometry(7.2, 2.2),
    new THREE.MeshStandardMaterial({ map: boardTex, roughness: 0.42, metalness: 0.1 })
  );
  board.position.set(width / 2, 2.5, 0.56);
  scene.add(board);

  const panelMat = new THREE.MeshBasicMaterial({ color: '#fffbf2' });
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 2; j++) {
      const lx = 7 + i * 7;
      const lz = 8 + j * 11;
      const pan = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.1), panelMat);
      pan.rotation.x = Math.PI / 2;
      pan.position.set(lx, wallH - 0.04, lz);
      scene.add(pan);
      const pt = new THREE.PointLight('#fff4de', 12, 18, 1.5);
      pt.position.set(lx, wallH - 0.4, lz);
      scene.add(pt);
    }
  }

  const defaultPads = (Array.isArray(padsSpec) && padsSpec.length) ? padsSpec : [
    { id: 'pad-1', label: 'SALA 1', x: 8, z: 12, radius: 1.85, status: 'free' },
    { id: 'pad-2', label: 'SALA 2', x: 12, z: 12, radius: 1.85, status: 'free' },
    { id: 'pad-3', label: 'SALA 3', x: 16, z: 12, radius: 1.85, status: 'free' },
    { id: 'pad-4', label: 'SALA 4', x: 20, z: 12, radius: 1.85, status: 'free' }
  ];

  const lobbyPads = defaultPads.map((spec) => {
    const group = new THREE.Group();
    group.position.set(spec.x, 0.02, spec.z);
    const frameMat = new THREE.MeshStandardMaterial({
      color: '#10b981', emissive: '#10b981', emissiveIntensity: 0.72, roughness: 0.35
    });
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(3.1, 0.04, 3.1),
      new THREE.MeshStandardMaterial({ color: '#1b2029', roughness: 0.55, metalness: 0.25 })
    );
    const ring = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.055, 3.3), frameMat);
    ring.position.y = -0.015;
    group.add(ring, base);

    const signTex = tx.getSignTexture(spec.label || spec.id, ['LIVRE'], '#141923', '#6ee7b7');
    const signMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.45 });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.9), signMat);
    sign.position.set(0, 1.55, -1.6);
    group.add(sign);

    const pt = new THREE.PointLight('#10b981', 3.5, 6.5, 2);
    pt.position.set(0, 0.8, 0);
    group.add(pt);
    scene.add(group);

    return { ...spec, group, frameMat, signMat, pt, tx };
  });

  return {
    stageNum: 0,
    isLobby: true,
    info: { num: 0, title: 'Lobby', sub: 'Salas 1 a 4', surface: 'concrete' },
    scene,
    grid,
    lowGrid: null,
    cols,
    rows,
    cellSize: cs,
    wallHeight: wallH,
    spawn: { x: 14, z: 20 },
    lobbyPads,
    doors: [],
    pickups: [],
    chests: [],
    interactables: [],
    traps: [],
    lights: [],
    dust: null,
    waterMesh: null,
    waterNormal: null,
    entitySpecs: [],
    objectives: [],
    dispose() {}
  };
}

export function updateLobbyPadVisual(padObj, state) {
  if (!padObj || !state) return;
  const isWaiting = state.status === 'waiting';
  const isConfig = state.status === 'configuring';
  const color = isWaiting ? '#eab308' : isConfig ? '#3b82f6' : '#10b981';
  padObj.frameMat.color.set(color);
  padObj.frameMat.emissive.set(color);
  padObj.pt.color.set(color);

  if (padObj.tx) {
    const line = isWaiting
      ? `${state.count || 0}/${state.maxPlayers || 4} • EST. ${state.stageNum || 1}`
      : isConfig
        ? 'CONFIGURANDO'
        : 'LIVRE';
    const nextTex = padObj.tx.getSignTexture(state.label || padObj.id, [line], '#141923', color);
    padObj.signMat.map?.dispose?.();
    padObj.signMat.map = nextTex;
    padObj.signMat.needsUpdate = true;
  }
}
