import * as THREE from 'three';

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function configureTexture(canvasOrTex, { repeatX = 1, repeatY = 1, srgb = true, maxAniso = 16 } = {}) {
  const tex = canvasOrTex.isTexture ? canvasOrTex : new THREE.CanvasTexture(canvasOrTex);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = Math.min(maxAniso, 16);
  tex.needsUpdate = true;
  return tex;
}

export class TextureFactory {
  constructor(renderer) {
    this.maxAniso = renderer?.capabilities?.getMaxAnisotropy?.() || 16;
    this.loader = new THREE.TextureLoader();
    this.cache = new Map();
    this.texCache = new Map();
    this.disposables = [];
  }

  track(obj) {
    if (obj && obj.dispose) this.disposables.push(obj);
    return obj;
  }

  get(key, builder) {
    if (this.cache.has(key)) return this.cache.get(key);
    const val = builder();
    this.cache.set(key, val);
    return val;
  }

  loadTex(url, { repeatX = 1, repeatY = 1, srgb = true } = {}) {
    const key = `${url}|${repeatX}|${repeatY}|${srgb ? 1 : 0}`;
    if (this.texCache.has(key)) return this.texCache.get(key);
    const tex = this.loader.load(url);
    configureTexture(tex, { repeatX, repeatY, srgb, maxAniso: this.maxAniso });
    this.texCache.set(key, tex);
    return this.track(tex);
  }

  makePBR(key, {
    colorUrl, normalUrl = null, roughUrl = null, aoUrl = null,
    tint = '#ffffff', repeatX = 1, repeatY = 1,
    roughness = 0.85, metalness = 0.05, normalScale = 0.8,
    envMapIntensity = 0.9, aoMapIntensity = 0.6
  }) {
    return this.get(key, () => {
      const opts = {
        color: new THREE.Color(tint),
        map: this.loadTex(colorUrl, { repeatX, repeatY, srgb: true }),
        roughness,
        metalness,
        envMapIntensity
      };
      if (normalUrl) {
        opts.normalMap = this.loadTex(normalUrl, { repeatX, repeatY, srgb: false });
        opts.normalScale = new THREE.Vector2(normalScale, normalScale);
      }
      if (roughUrl) opts.roughnessMap = this.loadTex(roughUrl, { repeatX, repeatY, srgb: false });
      if (aoUrl) {
        opts.aoMap = this.loadTex(aoUrl, { repeatX, repeatY, srgb: false });
        opts.aoMapIntensity = aoMapIntensity;
      }
      return this.track(new THREE.MeshStandardMaterial(opts));
    });
  }

  // Stage 1: Clean iconic Backrooms yellow wallpaper
  getYellowWallpaper(repeatX = 1, repeatY = 1, variant = 'yellow') {
    const tints = { yellow: '#f2e4bd', pale: '#f6eed7', warm: '#ead5a0' };
    return this.makePBR(`mat_wall_yellow_${variant}_${repeatX}_${repeatY}`, {
      colorUrl: './wall_yellow_color.jpg',
      normalUrl: './wall_yellow_normal.jpg',
      roughUrl: './wall_yellow_rough.jpg',
      tint: tints[variant] || tints.yellow,
      repeatX, repeatY, roughness: 0.88, metalness: 0.02, normalScale: 1.6, envMapIntensity: 0.52
    });
  }

  // Lobby modern cream architectural wall
  getLobbyWall(repeatX = 1, repeatY = 1) {
    return this.makePBR(`mat_lobby_wall_${repeatX}_${repeatY}`, {
      colorUrl: './lobby_wall_color.jpg',
      normalUrl: './wall_yellow_normal.jpg',
      roughUrl: './wall_yellow_rough.jpg',
      tint: '#f4efe6',
      repeatX, repeatY, roughness: 0.76, metalness: 0.04, normalScale: 0.55, envMapIntensity: 0.92
    });
  }

  // Clean damp woven ochre carpet
  getDampCarpet(tint = '#d2b47c', repeatX = 1, repeatY = 1) {
    return this.makePBR(`mat_carpet_${tint}_${repeatX}_${repeatY}`, {
      colorUrl: './carpet_color.jpg',
      normalUrl: './carpet_normal.jpg',
      roughUrl: './carpet_rough.jpg',
      aoUrl: './carpet_ao.jpg',
      tint, repeatX, repeatY, roughness: 0.92, metalness: 0.0, normalScale: 1.45, aoMapIntensity: 0.68, envMapIntensity: 0.42
    });
  }

  // Stage 2: Corporate office carpet (clean cool slate blue-grey)
  getOfficeCarpet(repeatX = 1, repeatY = 1) {
    return this.makePBR(`mat_office_carpet_${repeatX}_${repeatY}`, {
      colorUrl: './carpet_color.jpg',
      normalUrl: './carpet_normal.jpg',
      roughUrl: './carpet_rough.jpg',
      aoUrl: './carpet_ao.jpg',
      tint: '#738291',
      repeatX, repeatY, roughness: 0.88, metalness: 0.02, normalScale: 1.0, aoMapIntensity: 0.58, envMapIntensity: 0.68
    });
  }

  // Stage 2: Clean painted office wall
  getOfficeWall(repeatX = 1, repeatY = 1) {
    return this.makePBR(`mat_office_wall_${repeatX}_${repeatY}`, {
      colorUrl: './lobby_wall_color.jpg',
      normalUrl: './wall_yellow_normal.jpg',
      roughUrl: './wall_yellow_rough.jpg',
      tint: '#d9e1e5',
      repeatX, repeatY, roughness: 0.78, metalness: 0.04, normalScale: 0.65, envMapIntensity: 0.88
    });
  }

  // Acoustic clean drop ceiling
  getDropCeiling(tint = '#eceae1', repeatX = 1, repeatY = 1) {
    return this.makePBR(`mat_ceiling_${tint}_${repeatX}_${repeatY}`, {
      colorUrl: './ceiling_color.jpg',
      normalUrl: './ceiling_normal.jpg',
      roughUrl: './ceiling_rough.jpg',
      aoUrl: './ceiling_ao.jpg',
      tint, repeatX, repeatY, roughness: 0.88, metalness: 0.04, normalScale: 1.35, aoMapIntensity: 0.6, envMapIntensity: 0.5
    });
  }

  // Stage 3: Flooded corridor architectural concrete wall
  getFloodedWall(repeatX = 1, repeatY = 1) {
    return this.makePBR(`mat_flooded_wall_${repeatX}_${repeatY}`, {
      colorUrl: './concrete_color.jpg',
      normalUrl: './concrete_normal.jpg',
      roughUrl: './concrete_rough.jpg',
      tint: '#85989f',
      repeatX, repeatY, roughness: 0.46, metalness: 0.12, normalScale: 1.15, envMapIntensity: 1.12
    });
  }

  // Stage 4: Clean bright aqua ceramic Poolrooms tile
  getPoolTile(colorHex = '#d4eef0', groutHex = '#7da5aa', repeatX = 1, repeatY = 1) {
    return this.makePBR(`mat_pool_${colorHex}_${repeatX}_${repeatY}`, {
      colorUrl: './pool_tile_color.jpg',
      normalUrl: './pool_tile_normal.jpg',
      roughUrl: './pool_tile_rough.jpg',
      tint: colorHex, repeatX, repeatY, roughness: 0.22, metalness: 0.08, normalScale: 1.05, envMapIntensity: 1.25
    });
  }

  // Stage 5: Dark storage concrete wall
  getStorageWall(repeatX = 1, repeatY = 1) {
    return this.makePBR(`mat_storage_wall_${repeatX}_${repeatY}`, {
      colorUrl: './concrete_color.jpg',
      normalUrl: './concrete_normal.jpg',
      roughUrl: './concrete_rough.jpg',
      tint: '#948b7e',
      repeatX, repeatY, roughness: 0.84, metalness: 0.06, normalScale: 1.25, envMapIntensity: 0.78
    });
  }

  // Stage 6: Underground tunnel concrete wall
  getTunnelWall(repeatX = 1, repeatY = 1) {
    return this.makePBR(`mat_tunnel_wall_${repeatX}_${repeatY}`, {
      colorUrl: './concrete_color.jpg',
      normalUrl: './concrete_normal.jpg',
      roughUrl: './concrete_rough.jpg',
      tint: '#6c747e',
      repeatX, repeatY, roughness: 0.78, metalness: 0.14, normalScale: 1.3, envMapIntensity: 0.82
    });
  }

  // Stage 7: Clean sterile laboratory panels
  getLabWall(repeatX = 1, repeatY = 1) {
    return this.makePBR(`mat_lab_wall_${repeatX}_${repeatY}`, {
      colorUrl: './ceiling_color.jpg',
      normalUrl: './ceiling_normal.jpg',
      roughUrl: './ceiling_rough.jpg',
      tint: '#e2ebf0',
      repeatX, repeatY, roughness: 0.3, metalness: 0.16, normalScale: 0.78, envMapIntensity: 1.2
    });
  }

  getLabFloor(repeatX = 1, repeatY = 1) {
    return this.makePBR(`mat_lab_floor_${repeatX}_${repeatY}`, {
      colorUrl: './pool_tile_color.jpg',
      normalUrl: './concrete_normal.jpg',
      roughUrl: './concrete_rough.jpg',
      tint: '#d1dbe6',
      repeatX, repeatY, roughness: 0.24, metalness: 0.12, normalScale: 0.68, envMapIntensity: 1.25
    });
  }

  // Stage 8: Brushed industrial steel panels
  getIndustrialWall(repeatX = 1, repeatY = 1) {
    return this.makePBR(`mat_industrial_wall_${repeatX}_${repeatY}`, {
      colorUrl: './metal_color.jpg',
      normalUrl: './metal_normal.jpg',
      roughUrl: './metal_rough.jpg',
      tint: '#859099',
      repeatX, repeatY, roughness: 0.42, metalness: 0.6, normalScale: 1.15, envMapIntensity: 1.2
    });
  }

  // Clean architectural concrete floor
  getConcreteFloor(tint = '#93979c', repeatX = 1, repeatY = 1) {
    return this.makePBR(`mat_concrete_floor_${tint}_${repeatX}_${repeatY}`, {
      colorUrl: './concrete_color.jpg',
      normalUrl: './concrete_normal.jpg',
      roughUrl: './concrete_rough.jpg',
      tint, repeatX, repeatY, roughness: 0.74, metalness: 0.08, normalScale: 1.05, envMapIntensity: 0.9
    });
  }

  // Rich wood material for shelves, desks, crates & chests
  getWoodMaterial(tint = '#b08256', repeatX = 1, repeatY = 1) {
    return this.makePBR(`mat_wood_${tint}_${repeatX}_${repeatY}`, {
      colorUrl: './wood_color.jpg',
      normalUrl: './wood_normal.jpg',
      roughUrl: './wood_rough.jpg',
      tint, repeatX, repeatY, roughness: 0.62, metalness: 0.04, normalScale: 1.05, envMapIntensity: 0.88
    });
  }

  // Brushed steel material for racks, pipes, lockers, handles
  getMetalMaterial(tint = '#bcc4cc', roughness = 0.34, metalness = 0.78) {
    return this.makePBR(`mat_metal_${tint}_${roughness}_${metalness}`, {
      colorUrl: './metal_color.jpg',
      normalUrl: './metal_normal.jpg',
      roughUrl: './metal_rough.jpg',
      tint, roughness, metalness, normalScale: 0.45, envMapIntensity: 1.25
    });
  }

  // Animated water ripple normal map
  getWaterNormal() {
    return this.get('tex_water_normal', () => {
      const size = 256;
      const c = makeCanvas(size, size);
      const ctx = c.getContext('2d');
      const img = ctx.createImageData(size, size);
      const d = img.data;
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const u = (x / size) * Math.PI * 2;
          const v = (y / size) * Math.PI * 2;
          const dx = Math.cos(u * 3 + Math.cos(v * 2)) * 0.45 + Math.cos(u * 7 + v * 5) * 0.15;
          const dy = Math.sin(v * 4 - u * 2) * 0.45 + Math.cos(u * 7 + v * 5) * 0.15;
          const p = (y * size + x) * 4;
          d[p] = Math.round(Math.max(0, Math.min(255, 128 + dx * 60)));
          d[p + 1] = Math.round(Math.max(0, Math.min(255, 128 + dy * 60)));
          d[p + 2] = 240;
          d[p + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      return this.track(configureTexture(c, { repeatX: 6, repeatY: 6, srgb: false, maxAniso: this.maxAniso }));
    });
  }

  getDoorMaterial(kind = 'wood') {
    return this.get(`mat_door_${kind}`, () => {
      if (kind === 'wood') return this.getWoodMaterial('#7d5635');
      if (kind === 'steel') return this.getMetalMaterial('#7a8794', 0.4, 0.72);
      const c = makeCanvas(256, 512);
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#242b30';
      ctx.fillRect(0, 0, 256, 512);
      ctx.strokeStyle = '#111518';
      ctx.lineWidth = 10;
      ctx.strokeRect(8, 8, 240, 496);
      ctx.fillStyle = '#991b1b';
      ctx.fillRect(22, 44, 212, 46);
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 34px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('SAÍDA', 128, 79);
      ctx.fillStyle = '#0f2f25';
      ctx.fillRect(62, 130, 132, 92);
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 5;
      ctx.strokeRect(62, 130, 132, 92);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(28, 272, 200, 18);
      const map = configureTexture(c, { maxAniso: this.maxAniso });
      return this.track(new THREE.MeshStandardMaterial({
        map, roughness: 0.42, metalness: 0.65, envMapIntensity: 1.1
      }));
    });
  }

  getSignTexture(title, lines, bg = '#efe9d5', fg = '#1e1b18') {
    const c = makeCanvas(512, 320);
    const ctx = c.getContext('2d');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 512, 320);
    ctx.strokeStyle = 'rgba(0,0,0,0.2)';
    ctx.lineWidth = 8;
    ctx.strokeRect(12, 12, 488, 296);
    ctx.fillStyle = fg;
    ctx.font = 'bold 30px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(title, 256, 70);
    ctx.font = 'bold 40px monospace';
    lines.forEach((line, i) => ctx.fillText(line, 256, 146 + i * 52));
    return this.track(configureTexture(c, { maxAniso: this.maxAniso }));
  }

  getDistressedMetal() {
    return this.loadTex('./metal_color.jpg', { srgb: true });
  }

  getParticleTexture() {
    return this.get('tex_dust_particle', () => {
      const c = makeCanvas(64, 64);
      const ctx = c.getContext('2d');
      const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
      g.addColorStop(0, 'rgba(255,248,220,0.85)');
      g.addColorStop(0.5, 'rgba(255,240,190,0.28)');
      g.addColorStop(1, 'rgba(255,240,190,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 64, 64);
      return this.track(new THREE.CanvasTexture(c));
    });
  }

  getFabricBump() {
    return this.loadTex('./carpet_normal.jpg', { repeatX: 2, repeatY: 2, srgb: false });
  }

  // Clean woven ballistic nylon / canvas fabric for backpacks & pouches
  getFabricMaterial(tint = '#38403c', repeatX = 2, repeatY = 2) {
    return this.get(`mat_fabric_${tint}_${repeatX}_${repeatY}`, () => {
      const size = 256;
      const c = makeCanvas(size, size);
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#c8c8c8';
      ctx.fillRect(0, 0, size, size);
      for (let y = 0; y < size; y += 4) {
        for (let x = 0; x < size; x += 4) {
          const warp = ((x / 4 + y / 4) % 2 === 0) ? 14 : -12;
          const jitter = Math.round((Math.sin(x * 1.7 + y * 0.9) * 6));
          const v = Math.max(150, Math.min(238, 200 + warp + jitter));
          ctx.fillStyle = `rgb(${v},${v},${v})`;
          ctx.fillRect(x, y, 4, 4);
        }
      }
      // Subtle double stitch seams
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 2;
      ctx.setLineDash([7, 5]);
      ctx.strokeRect(10, 10, size - 20, size - 20);
      ctx.setLineDash([]);
      const map = this.track(configureTexture(c, { repeatX, repeatY, srgb: true, maxAniso: this.maxAniso }));
      const normalMap = this.loadTex('./carpet_normal.jpg', { repeatX: repeatX * 1.5, repeatY: repeatY * 1.5, srgb: false });
      return this.track(new THREE.MeshStandardMaterial({
        color: new THREE.Color(tint),
        map,
        normalMap,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughness: 0.9,
        metalness: 0.04,
        envMapIntensity: 0.55
      }));
    });
  }

  // Textured leather / rubberized grip material for straps, handles, masks & flashlights
  getLeatherMaterial(tint = '#23201e', repeatX = 2, repeatY = 2) {
    return this.get(`mat_leather_${tint}_${repeatX}_${repeatY}`, () => {
      const size = 256;
      const c = makeCanvas(size, size);
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#bcbcbc';
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 1600; i++) {
        const x = (i * 73) % size;
        const y = (i * 151) % size;
        const r = 2 + (i % 4);
        const v = 165 + ((i * 29) % 55);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      const map = this.track(configureTexture(c, { repeatX, repeatY, srgb: true, maxAniso: this.maxAniso }));
      const normalMap = this.loadTex('./concrete_normal.jpg', { repeatX: 2, repeatY: 2, srgb: false });
      return this.track(new THREE.MeshStandardMaterial({
        color: new THREE.Color(tint),
        map,
        normalMap,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughness: 0.68,
        metalness: 0.08,
        envMapIntensity: 0.72
      }));
    });
  }

  // Fine brushed aluminum / gunmetal for flashlight body, zippers, buckles & props
  getBrushedAluminumMaterial(tint = '#8e98a4', roughness = 0.28, metalness = 0.86) {
    return this.makePBR(`mat_brushed_alu_${tint}_${roughness}_${metalness}`, {
      colorUrl: './metal_color.jpg',
      normalUrl: './metal_normal.jpg',
      roughUrl: './metal_rough.jpg',
      tint, repeatX: 2, repeatY: 2, roughness, metalness, normalScale: 0.55, envMapIntensity: 1.3
    });
  }

  getExitSignMaterial() {
    return this.get('mat_exit_sign', () => {
      const c = makeCanvas(256, 96);
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#09241b';
      ctx.fillRect(0, 0, 256, 96);
      ctx.strokeStyle = '#34d399';
      ctx.lineWidth = 6;
      ctx.strokeRect(4, 4, 248, 88);
      ctx.fillStyle = '#6ee7b7';
      ctx.font = 'bold 52px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('SAÍDA', 128, 66);
      const map = configureTexture(c);
      return this.track(new THREE.MeshStandardMaterial({
        map,
        emissive: new THREE.Color('#10b981'),
        emissiveMap: map,
        emissiveIntensity: 1.45,
        roughness: 0.3
      }));
    });
  }

  dispose() {
    for (const d of this.disposables) {
      try { d.dispose?.(); } catch {}
    }
    this.disposables = [];
    this.cache.clear();
    this.texCache.clear();
  }
}
