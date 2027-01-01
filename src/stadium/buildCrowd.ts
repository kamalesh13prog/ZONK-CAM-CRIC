import * as THREE from 'three';
import type { CrowdReaction, TimeOfDayPreset } from '@/core/types';
import { createParticleSoftTexture, createSeededRandom } from '@/graphics/proceduralTextures';
import { STADIUM_DIMS, isInsidePavilionGap } from './constants';

export interface CrowdHandle {
  group: THREE.Group;
  getCount(): number;
  setVisibleCount(count: number): void;
  setTimeOfDay(preset: TimeOfDayPreset): void;
  triggerReaction(reaction: CrowdReaction): void;
  update(elapsedSeconds: number, dt: number): void;
  dispose(): void;
}

interface SeatData {
  baseX: number;
  baseY: number;
  baseZ: number;
  yaw: number;
  phase: number;
  angle: number;
  amp: number;
  widthScale: number;
  heightScale: number;
  wavesArms: boolean;
}

interface FlagData {
  x: number;
  y: number;
  z: number;
  yaw: number;
  phase: number;
  speed: number;
}

/**
 * Merges an array of indexed BufferGeometries (matching position + normal attributes)
 * into one single draw-call geometry.
 */
function mergeSimpleGeometries(geometries: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let totalVerts = 0;
  let totalIdx = 0;
  for (const g of geometries) {
    totalVerts += g.attributes.position.count;
    totalIdx += g.index ? g.index.count : g.attributes.position.count;
  }

  const pos = new Float32Array(totalVerts * 3);
  const norm = new Float32Array(totalVerts * 3);
  const idx = new Uint32Array(totalIdx);

  let vOffset = 0;
  let iOffset = 0;
  for (const g of geometries) {
    const pArr = g.attributes.position.array as Float32Array;
    const nArr = g.attributes.normal.array as Float32Array;
    pos.set(pArr, vOffset * 3);
    norm.set(nArr, vOffset * 3);

    if (g.index) {
      const gIdx = g.index.array;
      for (let i = 0; i < gIdx.length; i++) {
        idx[iOffset + i] = gIdx[i] + vOffset;
      }
      iOffset += gIdx.length;
    } else {
      for (let i = 0; i < g.attributes.position.count; i++) {
        idx[iOffset + i] = vOffset + i;
      }
      iOffset += g.attributes.position.count;
    }
    vOffset += g.attributes.position.count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  merged.setIndex(new THREE.BufferAttribute(idx, 1));
  return merged;
}

/**
 * Sculpted seated torso with natural rounded shoulders & subtle collar silhouette.
 */
function createTorsoGeometry(): THREE.BufferGeometry {
  const chest = new THREE.CylinderGeometry(0.23, 0.19, 0.48, 7);
  chest.scale(1.12, 1, 0.68);
  chest.translate(0, 0.34, 0);

  const shoulderL = new THREE.SphereGeometry(0.11, 6, 5);
  shoulderL.translate(-0.24, 0.48, 0);

  const shoulderR = new THREE.SphereGeometry(0.11, 6, 5);
  shoulderR.translate(0.24, 0.48, 0);

  const lap = new THREE.BoxGeometry(0.42, 0.16, 0.34);
  lap.translate(0, 0.08, 0.09);

  return mergeSimpleGeometries([chest, shoulderL, shoulderR, lap]);
}

/** Rounded low-poly head geometry (colored independently with natural skin tones). */
function createHeadGeometry(): THREE.BufferGeometry {
  const head = new THREE.SphereGeometry(0.125, 7, 6);
  head.scale(0.95, 1.08, 0.95);
  head.translate(0, 0.72, 0.01);
  return head;
}

/** Pair of cheering arms (rendered as a separate instanced mesh so they raise during waves!). */
function createArmsGeometry(): THREE.BufferGeometry {
  const left = new THREE.CylinderGeometry(0.052, 0.044, 0.44, 5);
  left.translate(-0.28, 0.68, 0.02);
  left.rotateZ(0.24);

  const right = new THREE.CylinderGeometry(0.052, 0.044, 0.44, 5);
  right.translate(0.28, 0.68, 0.02);
  right.rotateZ(-0.24);

  return mergeSimpleGeometries([left, right]);
}

function createBannerTexture(text: string, bg: string, fg: string, accent: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, canvas.width, 12);
    ctx.fillRect(0, canvas.height - 12, canvas.width, 12);

    // Subtle fabric stripes
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    for (let x = 0; x < canvas.width; x += 64) {
      ctx.fillRect(x, 12, 24, canvas.height - 24);
    }

    ctx.fillStyle = fg;
    ctx.font = '900 54px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, canvas.width * 0.5, canvas.height * 0.53);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Supporter section palettes — authentic international match crowd colour blocking
const HOME_JERSEYS = ['#0b5ed7', '#1d4ed8', '#0284c7', '#14b8a6', '#e2e8f0', '#0369a1'];
const AWAY_JERSEYS = ['#eab308', '#f59e0b', '#16a34a', '#15803d', '#f8fafc', '#dc2626'];
const NEUTRAL_CLOTHES = ['#e2e8f0', '#94a3b8', '#334155', '#f97316', '#ef4444', '#6366f1', '#0d9488'];

const SKIN_TONES = [
  '#f1c27d',
  '#e0ac69',
  '#c68642',
  '#8d5524',
  '#ffdbac',
  '#d4a373',
  '#a56b46',
];

const FLAG_COLORS = ['#0b5ed7', '#facc15', '#ef4444', '#10b981', '#ffffff', '#f97316'];

/**
 * Builds an upgraded, broadcast-grade instanced international cricket crowd:
 * - Sculpted torso/shoulders/lap mesh (jersey team colour blocking!)
 * - Separate rounded head mesh (realistic diverse skin tones!)
 * - Separate cheering arms mesh that raises enthusiastically during cheers & waves!
 * - Waving supporter flags dotted around both tiers
 * - Draped fan banners along the mid-tier railing
 * - Sparkling phone/camera flash particles twinkling during celebrations & Night mode!
 * Total draw calls: only ~6 for up to 13,000 animated spectators + flags + banners + flashes.
 */
export function buildStadiumCrowd(initialVisibleCount: number): CrowdHandle {
  const group = new THREE.Group();
  group.name = 'stadium_crowd';

  const maxSeats = 13000;
  const torsoGeo = createTorsoGeometry();
  const headGeo = createHeadGeometry();
  const armsGeo = createArmsGeometry();

  const torsoMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.82,
    metalness: 0.0,
  });
  const headMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.72,
    metalness: 0.0,
  });
  const armsMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.78,
    metalness: 0.0,
  });

  const torsoMesh = new THREE.InstancedMesh(torsoGeo, torsoMat, maxSeats);
  torsoMesh.name = 'crowd_torsos';
  torsoMesh.frustumCulled = false;

  const headMesh = new THREE.InstancedMesh(headGeo, headMat, maxSeats);
  headMesh.name = 'crowd_heads';
  headMesh.frustumCulled = false;

  // About 32% of fans raise cheering arms overhead so draw cost stays tiny
  const maxArmSeats = 4200;
  const armsMesh = new THREE.InstancedMesh(armsGeo, armsMat, maxArmSeats);
  armsMesh.name = 'crowd_cheering_arms';
  armsMesh.frustumCulled = false;

  const rand = createSeededRandom(55123);
  const seats: SeatData[] = [];
  const armIndices: number[] = [];
  const flags: FlagData[] = [];
  const flashPositions: number[] = [];

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  let count = 0;
  let armCount = 0;

  const populateTier = (
    rows: number,
    innerRX: number,
    innerRZ: number,
    outerRX: number,
    outerRZ: number,
    baseY: number,
    topY: number,
    baseSpacing: number,
    targetCap: number,
    allowFlags: boolean,
  ) => {
    for (let r = 0; r < rows && count < targetCap; r++) {
      const t = (r + 0.5) / rows;
      const rx = innerRX + (outerRX - innerRX) * t;
      const rz = innerRZ + (outerRZ - innerRZ) * t;
      const y = baseY + (topY - baseY) * t + 0.08;

      const circumference = Math.PI * (rx + rz);
      const seatCountInRow = Math.floor(circumference / baseSpacing);

      for (let s = 0; s < seatCountInRow && count < targetCap; s++) {
        const angle = (s / seatCountInRow) * Math.PI * 2;
        if (isInsidePavilionGap(angle, 0.02)) continue;
        // Clear radial stair aisles
        if (s % 24 === 0 || s % 24 === 1) continue;
        // Realistic occasional empty seat
        if (rand() < 0.085) continue;

        const finalA = angle + (rand() - 0.5) * 0.004;
        const x = Math.cos(finalA) * rx;
        const z = Math.sin(finalA) * rz;
        const yaw = Math.atan2(-x, -z) + (rand() - 0.5) * 0.14;
        const hScale = 0.88 + rand() * 0.24;
        const wScale = 0.9 + rand() * 0.2;

        dummy.position.set(x, y, z);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(wScale, hScale, wScale);
        dummy.updateMatrix();

        torsoMesh.setMatrixAt(count, dummy.matrix);
        headMesh.setMatrixAt(count, dummy.matrix);

        // Realistic supporter zone colour blocking:
        // West/South side favors Home blue/teal, East side favors Away gold/green/red, mixed bands around seams
        const normalizedAngle = Math.sin(finalA * 1.1 + 0.4);
        let jerseyHex: string;
        if (normalizedAngle > 0.25 && rand() < 0.72) {
          jerseyHex = HOME_JERSEYS[Math.floor(rand() * HOME_JERSEYS.length)];
        } else if (normalizedAngle < -0.25 && rand() < 0.72) {
          jerseyHex = AWAY_JERSEYS[Math.floor(rand() * AWAY_JERSEYS.length)];
        } else {
          jerseyHex = NEUTRAL_CLOTHES[Math.floor(rand() * NEUTRAL_CLOTHES.length)];
        }

        color.set(jerseyHex);
        color.multiplyScalar(0.84 + rand() * 0.26);
        torsoMesh.setColorAt(count, color);

        // Distinct natural skin tone on every head
        color.set(SKIN_TONES[Math.floor(rand() * SKIN_TONES.length)]);
        color.multiplyScalar(0.9 + rand() * 0.18);
        headMesh.setColorAt(count, color);

        const wavesArms = armCount < maxArmSeats && rand() < 0.34;
        if (wavesArms) {
          // Hidden down by default until cheer/wave raises them
          dummy.scale.set(wScale, 0.01, wScale);
          dummy.updateMatrix();
          armsMesh.setMatrixAt(armCount, dummy.matrix);
          armsMesh.setColorAt(armCount, color);
          armIndices.push(count);
          armCount++;
        }

        seats.push({
          baseX: x,
          baseY: y,
          baseZ: z,
          yaw,
          phase: rand() * Math.PI * 2,
          angle: finalA,
          amp: 0.03 + rand() * 0.055,
          widthScale: wScale,
          heightScale: hScale,
          wavesArms,
        });

        // Scatter waving fan flags
        if (allowFlags && flags.length < 130 && r > 1 && rand() < 0.018) {
          flags.push({
            x,
            y: y + 0.95,
            z,
            yaw,
            phase: rand() * Math.PI * 2,
            speed: 2.2 + rand() * 2.1,
          });
        }

        // Candidate camera flash coordinates distributed around bowl
        if (flashPositions.length < 220 * 3 && rand() < 0.025) {
          flashPositions.push(x * 0.985, y + 0.9, z * 0.985);
        }

        count++;
      }
    }
  };

  populateTier(
    14,
    STADIUM_DIMS.lowerTierInnerX + 1.0,
    STADIUM_DIMS.lowerTierInnerZ + 1.0,
    STADIUM_DIMS.lowerTierOuterX - 0.8,
    STADIUM_DIMS.lowerTierOuterZ - 0.8,
    STADIUM_DIMS.lowerTierBaseY + 0.15,
    STADIUM_DIMS.lowerTierTopY - 0.15,
    0.92,
    Math.floor(maxSeats * 0.56),
    true,
  );

  populateTier(
    14,
    STADIUM_DIMS.upperTierInnerX + 1.0,
    STADIUM_DIMS.upperTierInnerZ + 1.0,
    STADIUM_DIMS.upperTierOuterX - 1.0,
    STADIUM_DIMS.upperTierOuterZ - 1.0,
    STADIUM_DIMS.upperTierBaseY + 0.15,
    STADIUM_DIMS.upperTierTopY - 0.15,
    1.15,
    maxSeats,
    true,
  );

  const populatedTotal = count;
  torsoMesh.count = Math.max(0, Math.min(populatedTotal, initialVisibleCount));
  headMesh.count = torsoMesh.count;
  armsMesh.count = armCount;

  torsoMesh.instanceMatrix.needsUpdate = true;
  headMesh.instanceMatrix.needsUpdate = true;
  armsMesh.instanceMatrix.needsUpdate = true;
  if (torsoMesh.instanceColor) torsoMesh.instanceColor.needsUpdate = true;
  if (headMesh.instanceColor) headMesh.instanceColor.needsUpdate = true;
  if (armsMesh.instanceColor) armsMesh.instanceColor.needsUpdate = true;

  group.add(torsoMesh, headMesh, armsMesh);

  // Waving supporter flags (1 instanced draw call!)
  const flagGeo = new THREE.PlaneGeometry(1.15, 0.72, 2, 1);
  flagGeo.translate(0.58, 0.35, 0);
  const flagMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.65,
    side: THREE.DoubleSide,
  });
  const flagMesh = new THREE.InstancedMesh(flagGeo, flagMat, Math.max(1, flags.length));
  flagMesh.name = 'crowd_flags';
  for (let i = 0; i < flags.length; i++) {
    const f = flags[i];
    dummy.position.set(f.x, f.y, f.z);
    dummy.rotation.set(0, f.yaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    flagMesh.setMatrixAt(i, dummy.matrix);
    color.set(FLAG_COLORS[i % FLAG_COLORS.length]);
    flagMesh.setColorAt(i, color);
  }
  flagMesh.instanceMatrix.needsUpdate = true;
  if (flagMesh.instanceColor) flagMesh.instanceColor.needsUpdate = true;
  group.add(flagMesh);

  // Draped supporter banners along lower-tier parapet railing
  const bannerSpecs = [
    { text: 'ZONK CAM 3D', bg: '#0c274a', fg: '#2de2a6', accent: '#ffffff', angle: 0.55 },
    { text: 'HOWZAT!!', bg: '#7f1d1d', fg: '#fde047', accent: '#ffffff', angle: 1.57 },
    { text: 'MAX SIXES', bg: '#064e3b', fg: '#ffffff', accent: '#2de2a6', angle: 2.55 },
    { text: 'GO TEAM!', bg: '#1e3a8a', fg: '#facc15', accent: '#ffffff', angle: -2.42 },
    { text: 'WORLD CRICKET', bg: '#312e81', fg: '#ffffff', accent: '#38bdf8', angle: -0.68 },
  ];
  const bannerDisposables: Array<{ dispose(): void }> = [];
  const bannerGeo = new THREE.PlaneGeometry(11.5, 2.1);
  bannerDisposables.push(bannerGeo);

  for (const b of bannerSpecs) {
    const tex = createBannerTexture(b.text, b.bg, b.fg, b.accent);
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.72,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(bannerGeo, mat);
    const rx = STADIUM_DIMS.lowerTierInnerX - 0.12;
    const rz = STADIUM_DIMS.lowerTierInnerZ - 0.12;
    mesh.position.set(Math.cos(b.angle) * rx, STADIUM_DIMS.lowerTierBaseY + 0.55, Math.sin(b.angle) * rz);
    mesh.lookAt(0, STADIUM_DIMS.lowerTierBaseY + 0.55, 0);
    group.add(mesh);
    bannerDisposables.push(tex, mat);
  }

  // Sparkling stadium phone/camera flashes (dramatic at Night & during celebrations!)
  const flashCount = Math.floor(flashPositions.length / 3);
  const flashGeo = new THREE.BufferGeometry();
  const flashPosArr = new Float32Array(flashPositions);
  flashGeo.setAttribute('position', new THREE.BufferAttribute(flashPosArr, 3));
  const flashTex = createParticleSoftTexture();
  const flashMat = new THREE.PointsMaterial({
    map: flashTex,
    color: '#ffffff',
    size: 1.9,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const flashes = new THREE.Points(flashGeo, flashMat);
  flashes.name = 'crowd_camera_flashes';
  group.add(flashes);

  let activeReaction: CrowdReaction = 'ambient';
  let reactionTimer = 0;
  let waveEnergy = 0;
  let isNight = false;
  let frameParity = 0;

  const torsoMatrixArr = torsoMesh.instanceMatrix.array as Float32Array;
  const headMatrixArr = headMesh.instanceMatrix.array as Float32Array;
  const flagDummy = new THREE.Object3D();
  const armDummy = new THREE.Object3D();

  return {
    group,
    getCount(): number {
      return torsoMesh.count;
    },
    setVisibleCount(requested: number): void {
      const clamped = Math.max(0, Math.min(populatedTotal, requested));
      torsoMesh.count = clamped;
      headMesh.count = clamped;
    },
    setTimeOfDay(preset: TimeOfDayPreset): void {
      isNight = preset === 'night';
    },
    triggerReaction(reaction: CrowdReaction): void {
      activeReaction = reaction;
      reactionTimer = reaction === 'celebration' ? 5.6 : reaction === 'cheer' ? 3.2 : 0;
    },
    update(elapsedSeconds: number, dt: number): void {
      frameParity = (frameParity + 1) & 1;
      if (reactionTimer > 0) {
        reactionTimer -= dt;
        if (reactionTimer <= 0) {
          activeReaction = 'ambient';
          reactionTimer = 0;
        }
      }

      const targetEnergy =
        activeReaction === 'celebration' ? 1.0 : activeReaction === 'cheer' ? 0.68 : 0.0;
      waveEnergy += (targetEnergy - waveEnergy) * Math.min(1, dt * 4.5);

      const visible = torsoMesh.count;
      const cheerWaveSpeed = elapsedSeconds * 3.8;
      const idleSpeed = elapsedSeconds * 2.1;

      // Throttle idle CPU matrix updates to 30Hz (full 60Hz during cheers/waves) to save FPS!
      if (waveEnergy > 0.02 || frameParity === 0) {
        for (let i = 0; i < visible; i++) {
          const s = seats[i];
          const ambientBounce = Math.max(0, Math.sin(idleSpeed + s.phase)) * s.amp;

          let reactionBounce = 0;
          if (waveEnergy > 0.01) {
            const wave = Math.sin(s.angle * 2.0 - cheerWaveSpeed);
            const jump = Math.max(0, Math.sin(elapsedSeconds * 9.5 + s.phase * 2.0));
            reactionBounce = (Math.max(0, wave) * 0.44 + jump * 0.36) * waveEnergy;
          }

          const newY = s.baseY + ambientBounce + reactionBounce;
          torsoMatrixArr[i * 16 + 13] = newY;
          headMatrixArr[i * 16 + 13] = newY;
        }

        torsoMesh.instanceMatrix.needsUpdate = true;
        headMesh.instanceMatrix.needsUpdate = true;
      }

      // Animate raised cheering arms overhead (full rate during cheers, 30Hz when idle)
      if (waveEnergy > 0.02 || frameParity === 1) {
        for (let i = 0; i < armIndices.length; i++) {
          const seatIdx = armIndices[i];
          if (seatIdx >= visible) {
            armDummy.scale.set(0, 0, 0);
            armDummy.updateMatrix();
            armsMesh.setMatrixAt(i, armDummy.matrix);
            continue;
          }
          const s = seats[seatIdx];
          const wave = Math.max(0, Math.sin(s.angle * 2.0 - cheerWaveSpeed));
          const showFactor = Math.max(
            0,
            waveEnergy * (0.45 + 0.55 * wave) + (Math.sin(elapsedSeconds * 1.4 + s.phase) > 0.92 ? 0.55 : 0),
          );

          if (showFactor < 0.08) {
            armDummy.scale.set(0, 0, 0);
          } else {
            const curY = torsoMatrixArr[seatIdx * 16 + 13];
            armDummy.position.set(s.baseX, curY, s.baseZ);
            armDummy.rotation.set(
              Math.sin(elapsedSeconds * 8.0 + s.phase) * 0.14 * showFactor,
              s.yaw,
              Math.sin(elapsedSeconds * 6.5 + s.phase) * 0.08 * showFactor,
            );
            armDummy.scale.set(s.widthScale, s.heightScale * Math.min(1.05, showFactor), s.widthScale);
          }
          armDummy.updateMatrix();
          armsMesh.setMatrixAt(i, armDummy.matrix);
        }
        armsMesh.instanceMatrix.needsUpdate = true;
      }

      // Flutter waving supporter flags around the oval
      const flagAmp = 0.25 + waveEnergy * 0.65;
      for (let i = 0; i < flags.length; i++) {
        const f = flags[i];
        flagDummy.position.set(f.x, f.y + Math.sin(elapsedSeconds * f.speed + f.phase) * 0.12 * (1 + waveEnergy), f.z);
        flagDummy.rotation.set(
          Math.sin(elapsedSeconds * f.speed * 1.6 + f.phase) * 0.18 * flagAmp,
          f.yaw + Math.sin(elapsedSeconds * f.speed + f.phase) * 0.65 * flagAmp,
          Math.cos(elapsedSeconds * f.speed * 1.2 + f.phase) * 0.22 * flagAmp,
        );
        flagDummy.scale.set(1 + waveEnergy * 0.22, 1 + waveEnergy * 0.22, 1);
        flagDummy.updateMatrix();
        flagMesh.setMatrixAt(i, flagDummy.matrix);
      }
      flagMesh.instanceMatrix.needsUpdate = true;

      // Twinkling camera/phone flashes (bright at Night and during big celebrations!)
      const baseFlash = isNight ? 0.55 : 0.0;
      const celebFlash = waveEnergy * (isNight ? 0.45 : 0.35);
      const twinkle = 0.55 + 0.45 * Math.sin(elapsedSeconds * 11.3);
      flashMat.opacity = Math.min(0.95, (baseFlash + celebFlash) * twinkle);
      if (flashCount > 0 && flashMat.opacity > 0.05) {
        // Randomly swap a few flash positions every frame to mimic shutter clicks
        for (let k = 0; k < 6; k++) {
          const idx = Math.floor(Math.random() * flashCount) * 3;
          flashPosArr[idx + 1] += (Math.random() - 0.5) * 0.12;
        }
        (flashGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      }
    },
    dispose(): void {
      torsoGeo.dispose();
      torsoMat.dispose();
      headGeo.dispose();
      headMat.dispose();
      armsGeo.dispose();
      armsMat.dispose();
      flagGeo.dispose();
      flagMat.dispose();
      flashGeo.dispose();
      flashMat.dispose();
      flashTex.dispose();
      for (const item of bannerDisposables) {
        item.dispose();
      }
    },
  };
}
