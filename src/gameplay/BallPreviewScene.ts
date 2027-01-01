import * as THREE from 'three';
import type { MatchFormat } from '@/core/types';
import { createParticleSoftTexture, createSeededRandom } from '@/graphics/proceduralTextures';
import { createCricketBallMesh, type CricketBallHandle } from './createCricketBall';

export interface BallPreviewSceneHandle {
  scene: THREE.Scene;
  setKitFormat(format: MatchFormat): void;
  update(elapsedSeconds: number, dt: number): void;
  dispose(): void;
}

/**
 * Dual macro studio close-up showcasing BOTH match cricket balls side-by-side:
 *  - Left: Glossy crimson Test Red ball (classic cream-linen 6-row seam)
 *  - Right: Crisp ivory T20/ODI White ball (high-contrast forest/slate 6-row seam)
 * Includes softbox lighting, soft shadows, displacement/AO/bump leather maps, and ambient dust motes.
 */
export function buildBallPreviewScene(_initialFormat: MatchFormat = 'TEST'): BallPreviewSceneHandle {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#070a0f');

  const hemi = new THREE.HemisphereLight('#dce8ff', '#1b1417', 0.48);
  scene.add(hemi);

  // Twin softbox keylights replicating glossy studio specular highlights
  const keyTop = new THREE.DirectionalLight('#fff8ee', 3.2);
  keyTop.position.set(1.8, 4.6, 3.0);
  keyTop.castShadow = true;
  keyTop.shadow.mapSize.set(1024, 1024);
  keyTop.shadow.camera.near = 0.5;
  keyTop.shadow.camera.far = 14;
  keyTop.shadow.camera.left = -2.2;
  keyTop.shadow.camera.right = 2.2;
  keyTop.shadow.camera.top = 2.0;
  keyTop.shadow.camera.bottom = -1.6;
  keyTop.shadow.bias = -0.0005;
  scene.add(keyTop);

  const keyFront = new THREE.PointLight('#ffffff', 18, 14, 1.35);
  keyFront.position.set(-0.4, 1.5, 3.4);
  scene.add(keyFront);

  const rimCool = new THREE.DirectionalLight('#a5d4ff', 1.4);
  rimCool.position.set(-3.2, 2.4, -2.5);
  scene.add(rimCool);

  // Studio pedestal receiving soft contact shadows
  const floorGeo = new THREE.CircleGeometry(3.2, 56);
  const floorMat = new THREE.MeshStandardMaterial({
    color: '#111722',
    roughness: 0.86,
    metalness: 0.08,
  });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.56;
  floor.receiveShadow = true;
  scene.add(floor);

  const ballRadius = 0.56;
  const redBall: CricketBallHandle = createCricketBallMesh(ballRadius, 'red', 72);
  redBall.group.position.set(-0.76, 0.0, 0.0);
  scene.add(redBall.group);

  const whiteBall: CricketBallHandle = createCricketBallMesh(ballRadius, 'white', 72);
  whiteBall.group.position.set(0.76, 0.0, 0.0);
  whiteBall.group.rotation.y = Math.PI * 0.45;
  scene.add(whiteBall.group);

  // Subtle floating studio dust motes
  const dustCount = 48;
  const rand = createSeededRandom(2027);
  const dustPos = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++) {
    dustPos[i * 3] = (rand() - 0.5) * 4.5;
    dustPos[i * 3 + 1] = -0.4 + rand() * 2.2;
    dustPos[i * 3 + 2] = (rand() - 0.5) * 3.0;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dustTex = createParticleSoftTexture();
  const dustMat = new THREE.PointsMaterial({
    map: dustTex,
    color: '#dbeafe',
    size: 0.045,
    transparent: true,
    opacity: 0.35,
    depthWrite: false,
  });
  const dust = new THREE.Points(dustGeo, dustMat);
  scene.add(dust);

  return {
    scene,
    setKitFormat(format: MatchFormat): void {
      // Gently spotlight the active match format ball forward without hiding the other
      if (format === 'TEST') {
        redBall.group.position.z = 0.22;
        whiteBall.group.position.z = -0.18;
      } else {
        whiteBall.group.position.z = 0.22;
        redBall.group.position.z = -0.18;
      }
    },
    update(elapsedSeconds: number, dt: number): void {
      redBall.group.rotation.y += dt * 0.42;
      redBall.group.rotation.x += dt * 0.12;
      whiteBall.group.rotation.y -= dt * 0.38;
      whiteBall.group.rotation.x += dt * 0.11;
      dust.rotation.y = elapsedSeconds * 0.03;
    },
    dispose(): void {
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
