import * as THREE from 'three';
import type { CrowdReaction, TimeOfDayPreset } from '@/core/types';
import { createConfettiTexture, createSteamTexture } from '@/graphics/environmentTextures';
import { createParticleSoftTexture, createSeededRandom } from '@/graphics/proceduralTextures';
import { STADIUM_DIMS } from '@/stadium/constants';

export interface EnvironmentalEffectsHandle {
  group: THREE.Group;
  setSteamEnabled(enabled: boolean): void;
  setTimeOfDay(preset: TimeOfDayPreset): void;
  triggerCelebrationBurst(reaction: CrowdReaction): void;
  triggerPitchBounceDust(pos: THREE.Vector3): void;
  triggerBatImpactBurst(pos: THREE.Vector3, powerScalar: number): void;
  update(elapsedSeconds: number, dt: number): void;
  dispose(): void;
}

/**
 * Multi-emitter GPU-friendly environmental particle system:
 * 1. Pitch dust wisps rising delicately from bowler landing footmarks
 * 2. Volumetric steam / cool mist rising over the pavilion courtyard pool
 * 3. Celebration sparks & confetti bursts triggered by Cheer / Big Roar
 */
export function buildEnvironmentalEffects(): EnvironmentalEffectsHandle {
  const group = new THREE.Group();
  group.name = 'environmental_effects';

  const rand = createSeededRandom(99881);

  // 1. Pitch dust emitter (around both crease wear zones)
  const dustCount = 70;
  const dustPos = new Float32Array(dustCount * 3);
  const dustVel = new Float32Array(dustCount * 3);
  const dustLife = new Float32Array(dustCount);

  const resetDust = (i: number) => {
    const end = rand() > 0.5 ? 1 : -1;
    dustPos[i * 3] = (rand() - 0.5) * 2.8;
    dustPos[i * 3 + 1] = 0.08 + rand() * 0.25;
    dustPos[i * 3 + 2] = end * (6.2 + rand() * 3.5);
    dustVel[i * 3] = (rand() - 0.5) * 0.55;
    dustVel[i * 3 + 1] = 0.14 + rand() * 0.22;
    dustVel[i * 3 + 2] = (rand() - 0.5) * 0.45;
    dustLife[i] = 1.5 + rand() * 2.5;
  };
  for (let i = 0; i < dustCount; i++) resetDust(i);

  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dustTex = createParticleSoftTexture();
  const dustMat = new THREE.PointsMaterial({
    map: dustTex,
    color: '#d9c39b',
    size: 0.65,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const dustPoints = new THREE.Points(dustGeo, dustMat);
  dustPoints.name = 'pitch_dust_particles';
  group.add(dustPoints);

  // 2. Volumetric steam / cool mist rising over the pavilion reflection pool
  const steamGroup = new THREE.Group();
  steamGroup.name = 'volumetric_steam_sprites';
  const steamTex = createSteamTexture();
  const steamSprites: Array<{
    sprite: THREE.Sprite;
    baseX: number;
    baseZ: number;
    phase: number;
    speed: number;
  }> = [];

  const poolZ = -STADIUM_DIMS.fieldRadiusZ - 14.5 - 20.5;
  for (let i = 0; i < 16; i++) {
    const mat = new THREE.SpriteMaterial({
      map: steamTex,
      color: '#dceeff',
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    const bx = (rand() - 0.5) * 22;
    const bz = poolZ + (rand() - 0.5) * 6.5;
    sprite.position.set(bx, 1.2 + rand() * 2.4, bz);
    const s = 5.5 + rand() * 4.5;
    sprite.scale.set(s, s * 0.72, 1);
    steamGroup.add(sprite);
    steamSprites.push({
      sprite,
      baseX: bx,
      baseZ: bz,
      phase: rand() * Math.PI * 2,
      speed: 0.35 + rand() * 0.45,
    });
  }
  group.add(steamGroup);

  // 3. Celebration sparks & confetti burst (pooled InstancedMesh = 1 draw call!)
  const confettiCount = 320;
  const confettiGeo = new THREE.PlaneGeometry(0.42, 0.24);
  const confettiTex = createConfettiTexture();
  const confettiMat = new THREE.MeshBasicMaterial({
    map: confettiTex,
    color: '#ffffff',
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.95,
  });
  const confettiMesh = new THREE.InstancedMesh(confettiGeo, confettiMat, confettiCount);
  confettiMesh.name = 'celebration_confetti';
  confettiMesh.frustumCulled = false;

  // 4. Pooled gameplay impact / bounce dust burst (single Points draw call, zero per-frame alloc!)
  const impactCount = 48;
  const impPos = new Float32Array(impactCount * 3);
  const impVel = new Float32Array(impactCount * 3);
  const impLife = new Float32Array(impactCount);
  let impCursor = 0;
  for (let i = 0; i < impactCount; i++) {
    impPos[i * 3 + 1] = -50;
    impLife[i] = 0;
  }
  const impGeo = new THREE.BufferGeometry();
  impGeo.setAttribute('position', new THREE.BufferAttribute(impPos, 3));
  const impMat = new THREE.PointsMaterial({
    map: dustTex,
    color: '#efe0be',
    size: 0.34,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const impPoints = new THREE.Points(impGeo, impMat);
  impPoints.name = 'gameplay_impact_dust';
  impPoints.frustumCulled = false;
  group.add(impPoints);

  const confPos = new Float32Array(confettiCount * 3);
  const confVel = new Float32Array(confettiCount * 3);
  const confRot = new Float32Array(confettiCount * 3);
  const confLife = new Float32Array(confettiCount);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const confettiPalette = ['#2de2a6', '#ffd166', '#3ba6ff', '#ff5d6c', '#ffffff', '#f97316'];

  for (let i = 0; i < confettiCount; i++) {
    color.set(confettiPalette[i % confettiPalette.length]);
    confettiMesh.setColorAt(i, color);
    dummy.scale.set(0, 0, 0);
    dummy.updateMatrix();
    confettiMesh.setMatrixAt(i, dummy.matrix);
    confLife[i] = 0;
  }
  confettiMesh.instanceMatrix.needsUpdate = true;
  if (confettiMesh.instanceColor) confettiMesh.instanceColor.needsUpdate = true;
  group.add(confettiMesh);

  let steamEnabled = true;
  let isNight = false;
  let activeBurstCount = 0;

  return {
    group,
    setSteamEnabled(enabled: boolean): void {
      steamEnabled = enabled;
      steamGroup.visible = enabled;
    },
    setTimeOfDay(preset: TimeOfDayPreset): void {
      isNight = preset === 'night';
      dustMat.color.set(preset === 'night' ? '#c8d6e8' : '#d9c39b');
      dustMat.opacity = preset === 'night' ? 0.28 : 0.36;
    },
    triggerPitchBounceDust(pos: THREE.Vector3): void {
      impMat.color.set('#e6d2aa');
      for (let k = 0; k < 10; k++) {
        const i = impCursor % impactCount;
        impCursor++;
        const a = (k / 10) * Math.PI * 2 + rand() * 0.4;
        const spd = 0.65 + rand() * 1.1;
        impPos[i * 3] = pos.x;
        impPos[i * 3 + 1] = Math.max(0.06, pos.y);
        impPos[i * 3 + 2] = pos.z;
        impVel[i * 3] = Math.cos(a) * spd;
        impVel[i * 3 + 1] = 0.55 + rand() * 0.9;
        impVel[i * 3 + 2] = Math.sin(a) * spd;
        impLife[i] = 0.45 + rand() * 0.35;
      }
    },
    triggerBatImpactBurst(pos: THREE.Vector3, powerScalar: number): void {
      impMat.color.set(powerScalar >= 0.85 ? '#fff3a1' : '#e5e7eb');
      const count = Math.round(6 + powerScalar * 10);
      for (let k = 0; k < count; k++) {
        const i = impCursor % impactCount;
        impCursor++;
        impPos[i * 3] = pos.x;
        impPos[i * 3 + 1] = pos.y;
        impPos[i * 3 + 2] = pos.z;
        impVel[i * 3] = (rand() - 0.5) * 4.5 * powerScalar;
        impVel[i * 3 + 1] = (rand() - 0.15) * 3.8 * powerScalar;
        impVel[i * 3 + 2] = (rand() - 0.5) * 4.5 * powerScalar;
        impLife[i] = 0.24 + rand() * 0.22;
      }
    },
    triggerCelebrationBurst(reaction: CrowdReaction): void {
      if (reaction === 'ambient') return;
      const countToFire = reaction === 'celebration' ? confettiCount : Math.floor(confettiCount * 0.55);
      activeBurstCount = Math.max(activeBurstCount, countToFire);

      for (let i = 0; i < countToFire; i++) {
        // Launch bursts from four boundary cannon positions around the stadium bowl
        const angle = ((i % 8) / 8) * Math.PI * 2 + (rand() - 0.5) * 0.25;
        const r = STADIUM_DIMS.fieldRadiusX * 0.94;
        confPos[i * 3] = Math.cos(angle) * r;
        confPos[i * 3 + 1] = 2.0 + rand() * 3.0;
        confPos[i * 3 + 2] = Math.sin(angle) * r * (STADIUM_DIMS.fieldRadiusZ / STADIUM_DIMS.fieldRadiusX);

        const inwardSpeed = 6.5 + rand() * 14;
        confVel[i * 3] = -Math.cos(angle) * inwardSpeed + (rand() - 0.5) * 7;
        confVel[i * 3 + 1] = 14 + rand() * 16;
        confVel[i * 3 + 2] = -Math.sin(angle) * inwardSpeed + (rand() - 0.5) * 7;

        confRot[i * 3] = rand() * Math.PI;
        confRot[i * 3 + 1] = rand() * Math.PI;
        confRot[i * 3 + 2] = rand() * Math.PI;
        confLife[i] = 3.2 + rand() * 2.6;
      }
    },
    update(elapsedSeconds: number, dt: number): void {
      // 1. Update pitch dust
      for (let i = 0; i < dustCount; i++) {
        dustLife[i] -= dt;
        if (dustLife[i] <= 0) {
          resetDust(i);
        } else {
          dustPos[i * 3] += dustVel[i * 3] * dt;
          dustPos[i * 3 + 1] += dustVel[i * 3 + 1] * dt;
          dustPos[i * 3 + 2] += dustVel[i * 3 + 2] * dt;
        }
      }
      (dustGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;

      // 2. Update volumetric steam sprites
      if (steamEnabled) {
        const baseAlpha = isNight ? 0.28 : 0.16;
        for (const s of steamSprites) {
          const cycle = (elapsedSeconds * s.speed + s.phase) % 4.0;
          const t = cycle / 4.0;
          s.sprite.position.x = s.baseX + Math.sin(elapsedSeconds * 0.4 + s.phase) * 1.4;
          s.sprite.position.y = 0.8 + t * 4.2;
          s.sprite.position.z = s.baseZ + Math.cos(elapsedSeconds * 0.32 + s.phase) * 1.1;
          const mat = s.sprite.material as THREE.SpriteMaterial;
          mat.opacity = baseAlpha * Math.sin(t * Math.PI);
        }
      }

      // 3. Update confetti & celebration sparks
      if (activeBurstCount > 0) {
        let alive = 0;
        for (let i = 0; i < confettiCount; i++) {
          if (confLife[i] <= 0) {
            dummy.scale.set(0, 0, 0);
            dummy.updateMatrix();
            confettiMesh.setMatrixAt(i, dummy.matrix);
            continue;
          }
          alive++;
          confLife[i] -= dt;
          confVel[i * 3 + 1] -= 9.2 * dt; // gravity
          confVel[i * 3] *= 1 - 0.9 * dt; // air drag
          confVel[i * 3 + 2] *= 1 - 0.9 * dt;
          confPos[i * 3] += confVel[i * 3] * dt;
          confPos[i * 3 + 1] += confVel[i * 3 + 1] * dt;
          confPos[i * 3 + 2] += confVel[i * 3 + 2] * dt;
          if (confPos[i * 3 + 1] < 0.1) {
            confPos[i * 3 + 1] = 0.1;
            confVel[i * 3 + 1] = 0;
          }
          confRot[i * 3] += dt * 4.2;
          confRot[i * 3 + 1] += dt * 5.8;

          const s = Math.min(1, confLife[i] * 0.7);
          dummy.position.set(confPos[i * 3], confPos[i * 3 + 1], confPos[i * 3 + 2]);
          dummy.rotation.set(confRot[i * 3], confRot[i * 3 + 1], confRot[i * 3 + 2]);
          dummy.scale.set(s, s, s);
          dummy.updateMatrix();
          confettiMesh.setMatrixAt(i, dummy.matrix);
        }
        confettiMesh.instanceMatrix.needsUpdate = true;
        if (alive === 0) activeBurstCount = 0;
      }
      // 4. Update pooled gameplay bounce dust & bat-ball impact burst
      let impDirty = false;
      for (let i = 0; i < impactCount; i++) {
        if (impLife[i] <= 0) continue;
        impDirty = true;
        impLife[i] -= dt;
        if (impLife[i] <= 0) {
          impPos[i * 3 + 1] = -50;
          continue;
        }
        impVel[i * 3 + 1] -= 4.2 * dt;
        impPos[i * 3] += impVel[i * 3] * dt;
        impPos[i * 3 + 1] += impVel[i * 3 + 1] * dt;
        impPos[i * 3 + 2] += impVel[i * 3 + 2] * dt;
      }
      if (impDirty) {
        (impGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      }
    },
    dispose(): void {
      impGeo.dispose();
      impMat.dispose();
      dustGeo.dispose();
      dustMat.dispose();
      dustTex.dispose();
      steamTex.dispose();
      for (const s of steamSprites) {
        s.sprite.material.dispose();
      }
      confettiGeo.dispose();
      confettiMat.dispose();
      confettiTex.dispose();
    },
  };
}
