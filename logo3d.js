import * as THREE from 'three';

// Crisp bitmap-extruded 3D block letter glyphs so zero external font files are needed
const GLYPHS = {
  A: ['01110','10001','10001','11111','10001','10001','10001'],
  B: ['11110','10001','10001','11110','10001','10001','11110'],
  C: ['01111','10000','10000','10000','10000','10000','01111'],
  E: ['11111','10000','10000','11110','10000','10000','11111'],
  K: ['10001','10010','10100','11000','10100','10010','10001'],
  M: ['10001','11011','10101','10101','10001','10001','10001'],
  O: ['01110','10001','10001','10001','10001','10001','01110'],
  R: ['11110','10001','10001','11110','10100','10010','10001'],
  S: ['01111','10000','10000','01110','00001','00001','11110'],
  T: ['11111','00100','00100','00100','00100','00100','00100']
};

function buildWordMesh(word, voxelSize, depth, mat) {
  const group = new THREE.Group();
  const geo = new THREE.BoxGeometry(voxelSize * 0.96, voxelSize * 0.96, depth);
  const chars = word.split('');
  const charW = 6 * voxelSize;
  const totalW = chars.length * charW - voxelSize;
  const matrices = [];
  const dummy = new THREE.Object3D();

  chars.forEach((ch, ci) => {
    const g = GLYPHS[ch];
    if (!g) return;
    const baseX = -totalW * 0.5 + ci * charW;
    for (let r = 0; r < g.length; r++) {
      for (let c = 0; c < g[r].length; c++) {
        if (g[r][c] === '1') {
          dummy.position.set(baseX + c * voxelSize, (3 - r) * voxelSize, 0);
          dummy.updateMatrix();
          matrices.push(dummy.matrix.clone());
        }
      }
    }
  });

  const inst = new THREE.InstancedMesh(geo, mat, matrices.length);
  matrices.forEach((m, i) => inst.setMatrixAt(i, m));
  inst.instanceMatrix.needsUpdate = true;
  group.add(inst);
  return group;
}

export function createIntroLogoScene(tx) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#060203');
  scene.fog = new THREE.FogExp2('#090204', 0.085);

  const camera = new THREE.PerspectiveCamera(44, window.innerWidth / window.innerHeight, 0.1, 60);
  camera.position.set(0, 0.15, 11.2);

  const metalTex = tx.getDistressedMetal();
  const metalMat = new THREE.MeshStandardMaterial({
    color: '#c2c4c8',
    map: metalTex,
    metalness: 0.88,
    roughness: 0.36
  });
  const redMetalMat = new THREE.MeshStandardMaterial({
    color: '#b91c1c',
    map: metalTex,
    emissive: new THREE.Color('#5a080e'),
    emissiveIntensity: 0.72,
    metalness: 0.76,
    roughness: 0.32
  });

  const logoGroup = new THREE.Group();
  const topWord = buildWordMesh('BACKROOMS', 0.155, 0.42, metalMat);
  topWord.position.set(0, 0.68, 0);
  const botWord = buildWordMesh('TERROR', 0.185, 0.48, redMetalMat);
  botWord.position.set(0, -0.78, 0.12);

  // Horizontal rusted metallic divider bar
  const bar = new THREE.Mesh(
    new THREE.BoxGeometry(8.6, 0.065, 0.25),
    new THREE.MeshStandardMaterial({ color: '#dc2626', emissive: new THREE.Color('#991b1b'), emissiveIntensity: 1.4, metalness: 0.7, roughness: 0.3 })
  );
  bar.position.set(0, -0.02, 0.08);
  logoGroup.add(topWord, botWord, bar);
  scene.add(logoGroup);

  // Red ominous volumetric backlight & sweep lights
  const amb = new THREE.AmbientLight('#24080a', 0.65);
  scene.add(amb);

  const backLight = new THREE.PointLight('#dc2626', 18, 22, 1.4);
  backLight.position.set(0, 0.2, -3.2);
  scene.add(backLight);

  const sweepLight = new THREE.PointLight('#ffe4b5', 9.5, 16, 1.5);
  sweepLight.position.set(-5, 2.2, 4.5);
  scene.add(sweepLight);

  const rimLight = new THREE.PointLight('#ef4444', 10, 18, 1.4);
  rimLight.position.set(4.5, -1.8, 3.8);
  scene.add(rimLight);

  // Floating embers / dust particles
  const pCount = 160;
  const pGeo = new THREE.BufferGeometry();
  const pPos = new Float32Array(pCount * 3);
  for (let i = 0; i < pCount; i++) {
    pPos[i * 3] = (Math.random() - 0.5) * 16;
    pPos[i * 3 + 1] = (Math.random() - 0.5) * 8;
    pPos[i * 3 + 2] = (Math.random() - 0.5) * 8;
  }
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  const particles = new THREE.Points(
    pGeo,
    new THREE.PointsMaterial({
      size: 0.085,
      map: tx.getParticleTexture(),
      color: '#ff5252',
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    })
  );
  scene.add(particles);

  return {
    scene,
    camera,
    logoGroup,
    sweepLight,
    backLight,
    particles,
    update(dt, time) {
      // Dramatic dolly-in + subtle breathing float
      const targetZ = 9.4 + Math.sin(time * 0.45) * 0.28;
      camera.position.z += (targetZ - camera.position.z) * Math.min(1, dt * 1.4);
      camera.position.x = Math.sin(time * 0.35) * 0.45;
      camera.position.y = 0.12 + Math.cos(time * 0.28) * 0.16;
      camera.lookAt(0, 0, 0);

      logoGroup.rotation.y = Math.sin(time * 0.55) * 0.09;
      sweepLight.position.x = Math.sin(time * 0.9) * 6.5;

      // Occasional red light flicker
      const flick = Math.sin(time * 19) * Math.sin(time * 7.3) > 0.78 ? 0.35 : 1.0;
      backLight.intensity = 18 * flick;

      particles.rotation.y += dt * 0.025;
      const arr = particles.geometry.attributes.position.array;
      for (let i = 1; i < arr.length; i += 3) {
        arr[i] += dt * 0.22;
        if (arr[i] > 4) arr[i] = -4;
      }
      particles.geometry.attributes.position.needsUpdate = true;
    }
  };
}
