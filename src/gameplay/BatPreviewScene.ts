import * as THREE from 'three';
import { assetRegistry } from '@/assets/assetStore';
import {
  disposeObject3D,
  normalizeCricketBatAsset,
  parseGltfFromBuffer,
} from '@/assets/gltfAssetLoader';
import { createParticleSoftTexture, createSeededRandom } from '@/graphics/proceduralTextures';
import { createCricketBallMesh, type CricketBallHandle } from './createCricketBall';
import { createCricketBatMesh, type CricketBatHandle } from './createCricketBat';

export interface BatPreviewSceneHandle {
  scene: THREE.Scene;
  update(elapsedSeconds: number, dt: number): void;
  dispose(): void;
}

/**
 * Macro studio close-up scene showcasing:
 *  - Real uploaded MRF Cricket Bat GLB (loads cleanly over the sculpted English willow frame-0 stand-in)
 *  - BOTH match balls resting cleanly beside the toe: Test Red (left) & Limited-Overs White (right)
 *  - Softbox key/rim lighting, soft contact shadows, and drifting atmospheric dust motes
 */
export function buildBatPreviewScene(): BatPreviewSceneHandle {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#0a0f16');

  const hemi = new THREE.HemisphereLight('#f2f6ff', '#262b33', 0.95);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight('#fff8ec', 2.9);
  keyLight.position.set(2.4, 3.8, 2.8);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.near = 0.5;
  keyLight.shadow.camera.far = 12;
  keyLight.shadow.camera.left = -1.8;
  keyLight.shadow.camera.right = 1.8;
  keyLight.shadow.camera.top = 2.2;
  keyLight.shadow.camera.bottom = -1.0;
  keyLight.shadow.bias = -0.0005;
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight('#dbeafe', 1.15);
  fillLight.position.set(-2.6, 1.8, 1.8);
  scene.add(fillLight);

  const rimLight = new THREE.DirectionalLight('#ffe8c4', 1.7);
  rimLight.position.set(-1.5, 2.4, -3.2);
  scene.add(rimLight);

  const floorGeo = new THREE.CircleGeometry(2.9, 56);
  const floorMat = new THREE.MeshStandardMaterial({
    color: '#141b24',
    roughness: 0.86,
    metalness: 0.08,
  });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.005;
  floor.receiveShadow = true;
  scene.add(floor);

  const stage = new THREE.Group();
  scene.add(stage);

  // Instant frame-0 sculpted bat while real 17.6 MB MRF GLB streams in
  let fallbackBat: CricketBatHandle | null = createCricketBatMesh(1.6);
  fallbackBat.group.rotation.y = Math.PI + 0.16;
  stage.add(fallbackBat.group);

  let activeGlbBat: THREE.Group | null = null;
  let disposed = false;

  const loadAssignedBat = async () => {
    const batId = assetRegistry.getAssignments().equipment.bat;
    if (!batId) return;
    const buffer = await assetRegistry.loadBinary(batId);
    if (!buffer || disposed) return;
    try {
      const loaded = await parseGltfFromBuffer(buffer, 'equipment');
      if (disposed) return;
      const normalized = normalizeCricketBatAsset(loaded.scene, 1.6, false);
      if (fallbackBat) {
        stage.remove(fallbackBat.group);
        fallbackBat.dispose();
        fallbackBat = null;
      }
      activeGlbBat = normalized;
      stage.add(activeGlbBat);
    } catch (err) {
      console.warn('[ZONK] Could not load assigned MRF bat GLB in preview:', err);
    }
  };
  void loadAssignedBat();

  const redBall: CricketBallHandle = createCricketBallMesh(0.115, 'red', 48);
  redBall.group.position.set(-0.34, 0.115, 0.2);
  stage.add(redBall.group);

  const whiteBall: CricketBallHandle = createCricketBallMesh(0.115, 'white', 48);
  whiteBall.group.position.set(0.34, 0.115, 0.24);
  whiteBall.group.rotation.y = Math.PI * 0.35;
  stage.add(whiteBall.group);

  const dustCount = 54;
  const rand = createSeededRandom(4441);
  const dustPos = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++) {
    dustPos[i * 3] = (rand() - 0.5) * 3.8;
    dustPos[i * 3 + 1] = 0.08 + rand() * 2.1;
    dustPos[i * 3 + 2] = (rand() - 0.5) * 3.0;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dustTex = createParticleSoftTexture();
  const dustMat = new THREE.PointsMaterial({
    map: dustTex,
    color: '#e2ecff',
    size: 0.036,
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
  });
  const dust = new THREE.Points(dustGeo, dustMat);
  scene.add(dust);

  return {
    scene,
    update(elapsedSeconds: number, dt: number): void {
      if (activeGlbBat) activeGlbBat.rotation.y += dt * 0.36;
      else if (fallbackBat) fallbackBat.group.rotation.y += dt * 0.36;
      whiteBall.group.rotation.y += dt * 0.52;
      redBall.group.rotation.y -= dt * 0.45;
      dust.rotation.y = elapsedSeconds * 0.04;
    },
    dispose(): void {
      disposed = true;
      if (fallbackBat) {
        fallbackBat.dispose();
        fallbackBat = null;
      }
      if (activeGlbBat) {
        stage.remove(activeGlbBat);
        disposeObject3D(activeGlbBat);
        activeGlbBat = null;
      }
      redBall.dispose();
      whiteBall.dispose();
      floorGeo.dispose();
      floorMat.dispose();
      dustGeo.dispose();
      dustMat.dispose();
      dustTex.dispose();
    },
  };
}
