import * as THREE from 'three';

/**
 * Phase 1 Rendering Foundation Scene.
 * Establishes cricket pitch dimensions, lighting rig, shadow verification,
 * sky dome backdrop, wickets, and a rotating leather match ball probe so
 * WebGPU and WebGL fallback rendering paths can be visually verified immediately.
 * (Full stadium, materials, and crowd arrive in Phase 2.)
 */
export interface FoundationSceneHandle {
  scene: THREE.Scene;
  sunLight: THREE.DirectionalLight;
  update(elapsedSeconds: number, dt: number): void;
  setShadowMapSize(size: number): void;
  dispose(): void;
}

const PITCH_LENGTH_M = 20.12; // 22 yards between stumps
const PITCH_WIDTH_M = 3.05; // 10 feet
const STUMP_HEIGHT_M = 0.711; // 28 inches
const STUMP_SPACING_M = 0.088;
const OUTFIELD_RADIUS_M = 68;

function createStumpSet(
  woodMaterial: THREE.MeshStandardMaterial,
  name: string,
  zPos: number,
): THREE.Group {
  const group = new THREE.Group();
  group.name = name;
  group.position.set(0, 0, zPos);

  const stumpGeo = new THREE.CylinderGeometry(0.019, 0.019, STUMP_HEIGHT_M, 12);
  for (let i = -1; i <= 1; i++) {
    const stump = new THREE.Mesh(stumpGeo, woodMaterial);
    stump.position.set(i * STUMP_SPACING_M, STUMP_HEIGHT_M * 0.5, 0);
    stump.castShadow = true;
    stump.receiveShadow = true;
    group.add(stump);
  }

  const bailGeo = new THREE.CylinderGeometry(0.012, 0.012, STUMP_SPACING_M * 0.96, 10);
  bailGeo.rotateZ(Math.PI / 2);
  for (const offset of [-0.5, 0.5]) {
    const bail = new THREE.Mesh(bailGeo, woodMaterial);
    bail.position.set(offset * STUMP_SPACING_M, STUMP_HEIGHT_M + 0.012, 0);
    bail.castShadow = true;
    group.add(bail);
  }

  return group;
}

function createOutfieldTexture(): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Alternating mown grass stripes matching real cricket outfield presentation
    const stripeCount = 24;
    const stripeWidth = size / stripeCount;
    for (let i = 0; i < stripeCount; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#2f7a38' : '#26692f';
      ctx.fillRect(i * stripeWidth, 0, stripeWidth + 1, size);
    }

    // Subtle organic grain
    for (let i = 0; i < 6000; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.04)';
      ctx.fillRect(x, y, 2, 2);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.anisotropy = 8;
  return tex;
}

function createPitchTexture(): THREE.CanvasTexture {
  const width = 256;
  const height = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#c9b38c';
    ctx.fillRect(0, 0, width, height);

    // Subtle worn rolling marks
    for (let i = 0; i < 2500; i++) {
      const x = Math.random() * width;
      const y = Math.random() * height;
      const alpha = 0.04 + Math.random() * 0.08;
      ctx.fillStyle = Math.random() > 0.5 ? `rgba(148,124,84,${alpha})` : `rgba(222,206,174,${alpha})`;
      ctx.fillRect(x, y, 2 + Math.random() * 4, 4 + Math.random() * 14);
    }

    // Crisp white crease lines
    ctx.fillStyle = 'rgba(248, 249, 250, 0.92)';
    const drawCreaseSet = (stumpY: number, dir: number) => {
      // Bowling crease
      ctx.fillRect(width * 0.1, stumpY - 3, width * 0.8, 6);
      // Popping crease (4 ft = 1.22 m ahead of stumps)
      const poppingY = stumpY + dir * 56;
      ctx.fillRect(0, poppingY - 4, width, 8);
      // Return creases
      ctx.fillRect(width * 0.1, stumpY - dir * 32, 6, dir * 102);
      ctx.fillRect(width * 0.9 - 6, stumpY - dir * 32, 6, dir * 102);
    };

    drawCreaseSet(118, 1);
    drawCreaseSet(height - 118, -1);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createCricketBallTexture(): THREE.CanvasTexture {
  const width = 512;
  const height = 256;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#8b151e';
    ctx.fillRect(0, 0, width, height);

    // Subtle leather sheen variation
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, 'rgba(0,0,0,0.22)');
    grad.addColorStop(0.5, 'rgba(255,90,90,0.08)');
    grad.addColorStop(1, 'rgba(0,0,0,0.22)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Central raised seam stitching
    ctx.fillStyle = '#f2ead8';
    const seamRows = [height * 0.45, height * 0.5, height * 0.55];
    for (const row of seamRows) {
      for (let x = 0; x < width; x += 14) {
        ctx.fillRect(x, row - 2, 7, 4);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildFoundationScene(initialShadowMapSize: number): FoundationSceneHandle {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#0c2138');
  scene.fog = new THREE.FogExp2('#16314c', 0.0055);

  // Hemisphere sky/ground ambient bounce
  const hemiLight = new THREE.HemisphereLight('#a9d2ff', '#1e4620', 0.9);
  scene.add(hemiLight);

  // Primary directional sun key light with soft shadows
  const sunLight = new THREE.DirectionalLight('#fff2da', 2.8);
  sunLight.position.set(28, 38, 22);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(initialShadowMapSize, initialShadowMapSize);
  sunLight.shadow.camera.near = 5;
  sunLight.shadow.camera.far = 110;
  const shadowExtent = 30;
  sunLight.shadow.camera.left = -shadowExtent;
  sunLight.shadow.camera.right = shadowExtent;
  sunLight.shadow.camera.top = shadowExtent;
  sunLight.shadow.camera.bottom = -shadowExtent;
  sunLight.shadow.bias = -0.0005;
  sunLight.shadow.normalBias = 0.02;
  scene.add(sunLight);

  // Cool rim fill from opposite side for depth separation
  const rimLight = new THREE.DirectionalLight('#6eb8ff', 0.85);
  rimLight.position.set(-24, 16, -26);
  scene.add(rimLight);

  // Sky horizon ring gradient backdrop
  const skyGeo = new THREE.SphereGeometry(180, 32, 20);
  const skyCanvas = document.createElement('canvas');
  skyCanvas.width = 16;
  skyCanvas.height = 256;
  const skyCtx = skyCanvas.getContext('2d');
  if (skyCtx) {
    const grad = skyCtx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0.0, '#071b36');
    grad.addColorStop(0.32, '#1d4f82');
    grad.addColorStop(0.52, '#6ca3d6');
    grad.addColorStop(0.62, '#c8dff2');
    grad.addColorStop(1.0, '#13283d');
    skyCtx.fillStyle = grad;
    skyCtx.fillRect(0, 0, 16, 256);
  }
  const skyTex = new THREE.CanvasTexture(skyCanvas);
  skyTex.colorSpace = THREE.SRGBColorSpace;
  const skyMat = new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  skyDome.name = 'sky_dome';
  scene.add(skyDome);

  // Circular grass outfield
  const outfieldTex = createOutfieldTexture();
  const outfieldGeo = new THREE.CircleGeometry(OUTFIELD_RADIUS_M, 96);
  outfieldGeo.rotateX(-Math.PI / 2);
  const outfieldMat = new THREE.MeshStandardMaterial({
    map: outfieldTex,
    roughness: 0.92,
    metalness: 0.0,
  });
  const outfield = new THREE.Mesh(outfieldGeo, outfieldMat);
  outfield.name = 'outfield';
  outfield.receiveShadow = true;
  scene.add(outfield);

  // Boundary cushion ring preview
  const boundaryGeo = new THREE.TorusGeometry(OUTFIELD_RADIUS_M - 3.5, 0.24, 10, 128);
  boundaryGeo.rotateX(Math.PI / 2);
  const boundaryMat = new THREE.MeshStandardMaterial({
    color: '#dce9f7',
    roughness: 0.55,
    metalness: 0.05,
  });
  const boundaryRope = new THREE.Mesh(boundaryGeo, boundaryMat);
  boundaryRope.name = 'boundary_rope';
  boundaryRope.position.y = 0.24;
  scene.add(boundaryRope);

  // 30-yard fielding circle markers (dashed white oval ring)
  const circleMat = new THREE.MeshBasicMaterial({ color: '#eef5fc', transparent: true, opacity: 0.72 });
  const markerGeo = new THREE.CircleGeometry(0.18, 12);
  markerGeo.rotateX(-Math.PI / 2);
  for (let i = 0; i < 48; i++) {
    const angle = (i / 48) * Math.PI * 2;
    const marker = new THREE.Mesh(markerGeo, circleMat);
    marker.position.set(Math.cos(angle) * 27.43, 0.015, Math.sin(angle) * 27.43);
    scene.add(marker);
  }

  // 22-yard cricket pitch strip
  const pitchTex = createPitchTexture();
  const pitchGeo = new THREE.PlaneGeometry(PITCH_WIDTH_M, PITCH_LENGTH_M + 4.4);
  pitchGeo.rotateX(-Math.PI / 2);
  const pitchMat = new THREE.MeshStandardMaterial({
    map: pitchTex,
    roughness: 0.96,
    metalness: 0.0,
  });
  const pitch = new THREE.Mesh(pitchGeo, pitchMat);
  pitch.name = 'cricket_pitch';
  pitch.position.y = 0.012;
  pitch.receiveShadow = true;
  scene.add(pitch);

  // Wickets at both ends
  const woodMat = new THREE.MeshStandardMaterial({
    color: '#d9b982',
    roughness: 0.55,
    metalness: 0.02,
  });
  const strikerStumps = createStumpSet(woodMat, 'striker_stumps', PITCH_LENGTH_M * 0.5);
  const bowlerStumps = createStumpSet(woodMat, 'bowler_stumps', -PITCH_LENGTH_M * 0.5);
  scene.add(strikerStumps, bowlerStumps);

  // Floating reference cricket ball to verify PBR shading & specular highlights
  const ballTex = createCricketBallTexture();
  const ballGeo = new THREE.SphereGeometry(0.32, 32, 24);
  const ballMat = new THREE.MeshStandardMaterial({
    map: ballTex,
    roughness: 0.28,
    metalness: 0.08,
  });
  const heroBall = new THREE.Mesh(ballGeo, ballMat);
  heroBall.name = 'phase1_reference_ball';
  heroBall.position.set(0, 1.35, 0);
  heroBall.castShadow = true;
  scene.add(heroBall);

  // Subtle ground ring under reference ball
  const haloGeo = new THREE.RingGeometry(0.55, 0.62, 48);
  haloGeo.rotateX(-Math.PI / 2);
  const haloMat = new THREE.MeshBasicMaterial({
    color: '#2de2a6',
    transparent: true,
    opacity: 0.55,
  });
  const halo = new THREE.Mesh(haloGeo, haloMat);
  halo.position.set(0, 0.025, 0);
  scene.add(halo);

  // Subtle calibration grid along pitch outskirts (low opacity)
  const grid = new THREE.GridHelper(60, 30, '#3ba6ff', '#1b476b');
  grid.position.y = 0.004;
  const gridMats = Array.isArray(grid.material) ? grid.material : [grid.material];
  for (const m of gridMats) {
    m.transparent = true;
    m.opacity = 0.14;
  }
  scene.add(grid);

  const disposables: Array<{ dispose(): void }> = [
    skyGeo,
    skyTex,
    skyMat,
    outfieldGeo,
    outfieldTex,
    outfieldMat,
    boundaryGeo,
    boundaryMat,
    circleMat,
    markerGeo,
    pitchGeo,
    pitchTex,
    pitchMat,
    woodMat,
    ballGeo,
    ballTex,
    ballMat,
    haloGeo,
    haloMat,
  ];

  return {
    scene,
    sunLight,
    update(elapsedSeconds: number, dt: number): void {
      heroBall.rotation.y += dt * 1.1;
      heroBall.rotation.x += dt * 0.35;
      heroBall.position.y = 1.25 + Math.sin(elapsedSeconds * 2.1) * 0.18;
      const pulse = 1 + Math.sin(elapsedSeconds * 2.1) * 0.08;
      halo.scale.set(pulse, 1, pulse);
    },
    setShadowMapSize(size: number): void {
      if (sunLight.shadow.mapSize.x === size && sunLight.shadow.mapSize.y === size) return;
      sunLight.shadow.mapSize.set(size, size);
      sunLight.shadow.map?.dispose();
      sunLight.shadow.map = null;
    },
    dispose(): void {
      const disposedSet = new Set<{ dispose(): void }>();
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj.geometry && !disposedSet.has(obj.geometry)) {
          disposedSet.add(obj.geometry);
          obj.geometry.dispose();
        }
      });
      for (const item of disposables) {
        if (!disposedSet.has(item)) {
          disposedSet.add(item);
          item.dispose();
        }
      }
    },
  };
}
