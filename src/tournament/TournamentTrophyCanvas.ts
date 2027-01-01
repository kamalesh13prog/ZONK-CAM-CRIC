import * as THREE from 'three';

/**
 * Lightweight original procedural Three.js Championship Trophy + gold/emerald
 * confetti celebration stage. Runs inside the Trophy Ceremony modal canvas and
 * disposes cleanly on close without ever recreating the main stadium renderer.
 */
export interface TrophyStageHandle {
  dispose: () => void;
}

export function mountTrophyStage(container: HTMLElement): TrophyStageHandle {
  const width = Math.max(container.clientWidth || 320, 220);
  const height = Math.max(container.clientHeight || 220, 180);

  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
  } catch {
    // Graceful fallback if WebGL context slots are exhausted
    container.innerHTML = `<div class="trn-trophy-big">🏆</div>`;
    return { dispose: () => {} };
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.25;
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.display = 'block';
  container.innerHTML = '';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 40);
  camera.position.set(0, 1.55, 5.2);
  camera.lookAt(0, 1.05, 0);

  // Studio celebratory lighting
  scene.add(new THREE.AmbientLight(0xdbeafe, 0.55));
  const key = new THREE.DirectionalLight(0xfff1c1, 2.8);
  key.position.set(3.5, 5.5, 4.5);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x34d399, 1.6);
  rim.position.set(-4, 2.8, -3);
  scene.add(rim);
  const fill = new THREE.PointLight(0xfacc15, 2.0, 10);
  fill.position.set(0, 2.4, 2.6);
  scene.add(fill);

  // Materials
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xf7c948,
    metalness: 0.92,
    roughness: 0.18,
  });
  const baseMat = new THREE.MeshStandardMaterial({
    color: 0x0b1624,
    metalness: 0.35,
    roughness: 0.42,
  });
  const emeraldMat = new THREE.MeshStandardMaterial({
    color: 0x10b981,
    emissive: 0x044e34,
    emissiveIntensity: 0.55,
    metalness: 0.65,
    roughness: 0.25,
  });

  const trophy = new THREE.Group();

  // Tiered pedestal base
  const base1 = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.76, 0.26, 36), baseMat);
  base1.position.y = 0.13;
  trophy.add(base1);

  const trimRing = new THREE.Mesh(new THREE.CylinderGeometry(0.695, 0.695, 0.045, 36), goldMat);
  trimRing.position.y = 0.24;
  trophy.add(trimRing);

  const base2 = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.62, 0.22, 36), goldMat);
  base2.position.y = 0.37;
  trophy.add(base2);

  // Emblem plaque
  const plaque = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.14, 0.04), emeraldMat);
  plaque.position.set(0, 0.14, 0.7);
  trophy.add(plaque);

  // Stem & sculpted championship cup (LatheGeometry)
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.18, 0.46, 28), goldMat);
  stem.position.y = 0.71;
  trophy.add(stem);

  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.04, 14, 32), goldMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 0.88;
  trophy.add(collar);

  const cupProfile = [
    new THREE.Vector2(0.08, 0.0),
    new THREE.Vector2(0.24, 0.1),
    new THREE.Vector2(0.36, 0.3),
    new THREE.Vector2(0.46, 0.62),
    new THREE.Vector2(0.56, 0.94),
    new THREE.Vector2(0.6, 1.06),
    new THREE.Vector2(0.54, 1.06),
    new THREE.Vector2(0.45, 0.72),
    new THREE.Vector2(0.32, 0.35),
    new THREE.Vector2(0.08, 0.08),
  ];
  const cup = new THREE.Mesh(new THREE.LatheGeometry(cupProfile, 40), goldMat);
  cup.position.y = 0.92;
  trophy.add(cup);

  // Twin sweeping handles
  for (const side of [-1, 1]) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.46, 1.72, 0),
      new THREE.Vector3(side * 0.84, 1.66, 0),
      new THREE.Vector3(side * 0.88, 1.28, 0),
      new THREE.Vector3(side * 0.38, 1.14, 0),
    ]);
    const handle = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.045, 10, false), goldMat);
    trophy.add(handle);
  }

  // Crowned miniature cricket ball atop an inner ring
  const seamBall = new THREE.Mesh(
    new THREE.SphereGeometry(0.16, 20, 20),
    new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      metalness: 0.25,
      roughness: 0.32,
    }),
  );
  seamBall.position.y = 2.18;
  trophy.add(seamBall);

  const halo = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.022, 10, 32), goldMat);
  halo.rotation.x = Math.PI / 2;
  halo.position.y = 2.18;
  trophy.add(halo);

  scene.add(trophy);

  // Animated confetti particles (gold, emerald, white)
  const confettiCount = 96;
  const confettiGeo = new THREE.PlaneGeometry(0.09, 0.055);
  const confettiColors = [0xfacc15, 0x10b981, 0xffffff, 0x38bdf8, 0xf59e0b];
  const confettiMeshes: Array<{
    mesh: THREE.Mesh;
    vy: number;
    vx: number;
    rx: number;
    ry: number;
  }> = [];

  for (let i = 0; i < confettiCount; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: confettiColors[i % confettiColors.length],
      side: THREE.DoubleSide,
    });
    const m = new THREE.Mesh(confettiGeo, mat);
    m.position.set(
      (Math.random() - 0.5) * 4.8,
      Math.random() * 3.6 - 0.4,
      (Math.random() - 0.5) * 2.8,
    );
    scene.add(m);
    confettiMeshes.push({
      mesh: m,
      vy: 0.45 + Math.random() * 0.65,
      vx: (Math.random() - 0.5) * 0.35,
      rx: (Math.random() - 0.5) * 4.5,
      ry: (Math.random() - 0.5) * 4.5,
    });
  }

  let rafId = 0;
  let disposed = false;
  let prev = performance.now();

  const animate = (now: number) => {
    if (disposed) return;
    const dt = Math.min(0.05, (now - prev) / 1000);
    prev = now;

    trophy.rotation.y += dt * 0.85;
    trophy.position.y = Math.sin(now * 0.0022) * 0.05;

    for (const c of confettiMeshes) {
      c.mesh.position.y -= c.vy * dt;
      c.mesh.position.x += c.vx * dt;
      c.mesh.rotation.x += c.rx * dt;
      c.mesh.rotation.y += c.ry * dt;
      if (c.mesh.position.y < -0.6) {
        c.mesh.position.y = 3.1 + Math.random() * 0.6;
        c.mesh.position.x = (Math.random() - 0.5) * 4.8;
      }
    }

    renderer.render(scene, camera);
    rafId = requestAnimationFrame(animate);
  };
  rafId = requestAnimationFrame(animate);

  return {
    dispose: () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry?.dispose();
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material?.dispose();
        }
      });
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
