import * as THREE from 'three';
import type { TimeOfDayPreset } from '@/core/types';
import {
  createParticleSoftTexture,
  createSeededRandom,
  createSkyDomeTexture,
} from '@/graphics/proceduralTextures';
import { LIGHTING_PRESETS, type LightingPresetConfig } from './lightingPresets';

export interface EnvironmentHandle {
  sunLight: THREE.DirectionalLight;
  getPreset(): TimeOfDayPreset;
  setPreset(preset: TimeOfDayPreset, immediate?: boolean): void;
  setShadowMapSize(size: number): void;
  setParticleCount(count: number): void;
  getTargetExposure(): number;
  update(
    elapsedSeconds: number,
    dt: number,
    onApplyStadiumScalars: (scalars: {
      floodlightsActive: number;
      floodlightLightIntensity: number;
      floodlightFlareOpacity: number;
      floodlightBeamOpacity: number;
      pavilionEmissiveIntensity: number;
      seatingGlowIntensity: number;
      scoreboardEmissiveIntensity: number;
      adBoardEmissiveIntensity: number;
    }) => void,
  ): void;
  dispose(): void;
}

function lerpScalar(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Manages stadium atmosphere:
 * - Sky dome (swaps procedural textures cleanly per Morning / Afternoon / Night)
 * - Exponential horizon fog
 * - Sun/Moon shadow-casting key directional light
 * - Hemisphere sky/ground bounce & cool rim light
 * - Animated drifting atmospheric dust / floodlight haze particles
 * - Smooth cross-fade interpolation when switching lighting presets
 */
export function buildStadiumEnvironment(
  scene: THREE.Scene,
  initialPreset: TimeOfDayPreset,
  initialShadowMapSize: number,
  initialParticleCount: number,
): EnvironmentHandle {
  let activePreset: TimeOfDayPreset = initialPreset;
  const startCfg = LIGHTING_PRESETS[initialPreset];

  const fog = new THREE.FogExp2(startCfg.fogHex, startCfg.fogDensity);
  scene.background = new THREE.Color(startCfg.backgroundHex);
  scene.fog = fog;

  const hemiLight = new THREE.HemisphereLight(
    startCfg.hemiSkyHex,
    startCfg.hemiGroundHex,
    startCfg.hemiIntensity,
  );
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(startCfg.sunHex, startCfg.sunIntensity);
  sunLight.position.set(...startCfg.sunPos);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(initialShadowMapSize, initialShadowMapSize);
  sunLight.shadow.camera.near = 10;
  sunLight.shadow.camera.far = 260;
  const extent = 95;
  sunLight.shadow.camera.left = -extent;
  sunLight.shadow.camera.right = extent;
  sunLight.shadow.camera.top = extent;
  sunLight.shadow.camera.bottom = -extent;
  sunLight.shadow.bias = -0.0006;
  sunLight.shadow.normalBias = 0.035;
  scene.add(sunLight);

  const rimLight = new THREE.DirectionalLight(startCfg.rimHex, startCfg.rimIntensity);
  rimLight.position.set(...startCfg.rimPos);
  scene.add(rimLight);

  // Sky dome with pre-generated textures for instant preset switching
  const skyTextures: Record<TimeOfDayPreset, THREE.CanvasTexture> = {
    morning: createSkyDomeTexture('morning'),
    afternoon: createSkyDomeTexture('afternoon'),
    night: createSkyDomeTexture('night'),
  };
  const skyGeo = new THREE.SphereGeometry(280, 32, 20);
  const skyMat = new THREE.MeshBasicMaterial({
    map: skyTextures[initialPreset],
    side: THREE.BackSide,
    fog: false,
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  skyDome.name = 'sky_dome';
  scene.add(skyDome);

  // Animated atmospheric dust / floodlight haze particles
  const maxParticles = 420;
  const particlePositions = new Float32Array(maxParticles * 3);
  const particleVelocities = new Float32Array(maxParticles * 3);
  const rand = createSeededRandom(77001);

  for (let i = 0; i < maxParticles; i++) {
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(rand()) * 78;
    particlePositions[i * 3] = Math.cos(a) * r;
    particlePositions[i * 3 + 1] = 1.5 + rand() * 34;
    particlePositions[i * 3 + 2] = Math.sin(a) * r;

    particleVelocities[i * 3] = (rand() - 0.5) * 0.8;
    particleVelocities[i * 3 + 1] = (rand() - 0.5) * 0.25;
    particleVelocities[i * 3 + 2] = (rand() - 0.5) * 0.8;
  }

  const particleGeo = new THREE.BufferGeometry();
  particleGeo.setAttribute('position', new THREE.BufferAttribute(particlePositions, 3));
  particleGeo.setDrawRange(0, Math.min(maxParticles, initialParticleCount));

  const particleTex = createParticleSoftTexture();
  const particleMat = new THREE.PointsMaterial({
    map: particleTex,
    color: startCfg.particleHex,
    size: 0.72,
    transparent: true,
    opacity: startCfg.particleOpacity,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });
  const particles = new THREE.Points(particleGeo, particleMat);
  particles.name = 'atmospheric_particles';
  scene.add(particles);

  // Current interpolated scalars
  const cur: LightingPresetConfig = {
    ...startCfg,
    sunPos: [...startCfg.sunPos] as [number, number, number],
    rimPos: [...startCfg.rimPos] as [number, number, number],
  };

  const curBg = new THREE.Color(startCfg.backgroundHex);
  const curFog = new THREE.Color(startCfg.fogHex);
  const curSun = new THREE.Color(startCfg.sunHex);
  const curRim = new THREE.Color(startCfg.rimHex);
  const curHemiSky = new THREE.Color(startCfg.hemiSkyHex);
  const curHemiGround = new THREE.Color(startCfg.hemiGroundHex);
  const curParticle = new THREE.Color(startCfg.particleHex);

  const tgtBg = new THREE.Color(startCfg.backgroundHex);
  const tgtFog = new THREE.Color(startCfg.fogHex);
  const tgtSun = new THREE.Color(startCfg.sunHex);
  const tgtRim = new THREE.Color(startCfg.rimHex);
  const tgtHemiSky = new THREE.Color(startCfg.hemiSkyHex);
  const tgtHemiGround = new THREE.Color(startCfg.hemiGroundHex);
  const tgtParticle = new THREE.Color(startCfg.particleHex);

  const applyImmediate = (cfg: LightingPresetConfig) => {
    curBg.set(cfg.backgroundHex);
    curFog.set(cfg.fogHex);
    curSun.set(cfg.sunHex);
    curRim.set(cfg.rimHex);
    curHemiSky.set(cfg.hemiSkyHex);
    curHemiGround.set(cfg.hemiGroundHex);
    curParticle.set(cfg.particleHex);
    Object.assign(cur, {
      ...cfg,
      sunPos: [...cfg.sunPos] as [number, number, number],
      rimPos: [...cfg.rimPos] as [number, number, number],
    });
    (scene.background as THREE.Color).copy(curBg);
    fog.color.copy(curFog);
    fog.density = cfg.fogDensity;
    sunLight.color.copy(curSun);
    sunLight.intensity = cfg.sunIntensity;
    sunLight.position.set(...cfg.sunPos);
    rimLight.color.copy(curRim);
    rimLight.intensity = cfg.rimIntensity;
    rimLight.position.set(...cfg.rimPos);
    hemiLight.color.copy(curHemiSky);
    hemiLight.groundColor.copy(curHemiGround);
    hemiLight.intensity = cfg.hemiIntensity;
    particleMat.color.copy(curParticle);
    particleMat.opacity = cfg.particleOpacity;
  };

  return {
    sunLight,
    getPreset(): TimeOfDayPreset {
      return activePreset;
    },
    setPreset(preset: TimeOfDayPreset, immediate = false): void {
      activePreset = preset;
      const cfg = LIGHTING_PRESETS[preset];
      skyMat.map = skyTextures[preset];
      skyMat.needsUpdate = true;

      tgtBg.set(cfg.backgroundHex);
      tgtFog.set(cfg.fogHex);
      tgtSun.set(cfg.sunHex);
      tgtRim.set(cfg.rimHex);
      tgtHemiSky.set(cfg.hemiSkyHex);
      tgtHemiGround.set(cfg.hemiGroundHex);
      tgtParticle.set(cfg.particleHex);

      if (immediate) {
        applyImmediate(cfg);
      }
    },
    setShadowMapSize(size: number): void {
      if (sunLight.shadow.mapSize.x === size && sunLight.shadow.mapSize.y === size) return;
      sunLight.shadow.mapSize.set(size, size);
      sunLight.shadow.map?.dispose();
      sunLight.shadow.map = null;
    },
    setParticleCount(count: number): void {
      particleGeo.setDrawRange(0, Math.max(0, Math.min(maxParticles, count)));
    },
    getTargetExposure(): number {
      return cur.exposure;
    },
    update(_elapsedSeconds: number, dt: number, onApplyStadiumScalars): void {
      const cfg = LIGHTING_PRESETS[activePreset];
      const t = Math.min(1, dt * 3.8);

      curBg.lerp(tgtBg, t);
      curFog.lerp(tgtFog, t);
      curSun.lerp(tgtSun, t);
      curRim.lerp(tgtRim, t);
      curHemiSky.lerp(tgtHemiSky, t);
      curHemiGround.lerp(tgtHemiGround, t);
      curParticle.lerp(tgtParticle, t);

      cur.fogDensity = lerpScalar(cur.fogDensity, cfg.fogDensity, t);
      cur.sunIntensity = lerpScalar(cur.sunIntensity, cfg.sunIntensity, t);
      cur.rimIntensity = lerpScalar(cur.rimIntensity, cfg.rimIntensity, t);
      cur.hemiIntensity = lerpScalar(cur.hemiIntensity, cfg.hemiIntensity, t);
      cur.exposure = lerpScalar(cur.exposure, cfg.exposure, t);

      cur.sunPos[0] = lerpScalar(cur.sunPos[0], cfg.sunPos[0], t);
      cur.sunPos[1] = lerpScalar(cur.sunPos[1], cfg.sunPos[1], t);
      cur.sunPos[2] = lerpScalar(cur.sunPos[2], cfg.sunPos[2], t);

      cur.rimPos[0] = lerpScalar(cur.rimPos[0], cfg.rimPos[0], t);
      cur.rimPos[1] = lerpScalar(cur.rimPos[1], cfg.rimPos[1], t);
      cur.rimPos[2] = lerpScalar(cur.rimPos[2], cfg.rimPos[2], t);

      cur.floodlightsActive = lerpScalar(cur.floodlightsActive, cfg.floodlightsActive, t);
      cur.floodlightLightIntensity = lerpScalar(
        cur.floodlightLightIntensity,
        cfg.floodlightLightIntensity,
        t,
      );
      cur.floodlightFlareOpacity = lerpScalar(
        cur.floodlightFlareOpacity,
        cfg.floodlightFlareOpacity,
        t,
      );
      cur.floodlightBeamOpacity = lerpScalar(
        cur.floodlightBeamOpacity,
        cfg.floodlightBeamOpacity,
        t,
      );
      cur.pavilionEmissiveIntensity = lerpScalar(
        cur.pavilionEmissiveIntensity,
        cfg.pavilionEmissiveIntensity,
        t,
      );
      cur.seatingGlowIntensity = lerpScalar(
        cur.seatingGlowIntensity,
        cfg.seatingGlowIntensity,
        t,
      );
      cur.scoreboardEmissiveIntensity = lerpScalar(
        cur.scoreboardEmissiveIntensity,
        cfg.scoreboardEmissiveIntensity,
        t,
      );
      cur.adBoardEmissiveIntensity = lerpScalar(
        cur.adBoardEmissiveIntensity,
        cfg.adBoardEmissiveIntensity,
        t,
      );
      cur.particleOpacity = lerpScalar(cur.particleOpacity, cfg.particleOpacity, t);

      (scene.background as THREE.Color).copy(curBg);
      fog.color.copy(curFog);
      fog.density = cur.fogDensity;
      sunLight.color.copy(curSun);
      sunLight.intensity = cur.sunIntensity;
      sunLight.position.set(cur.sunPos[0], cur.sunPos[1], cur.sunPos[2]);
      rimLight.color.copy(curRim);
      rimLight.intensity = cur.rimIntensity;
      rimLight.position.set(cur.rimPos[0], cur.rimPos[1], cur.rimPos[2]);
      hemiLight.color.copy(curHemiSky);
      hemiLight.groundColor.copy(curHemiGround);
      hemiLight.intensity = cur.hemiIntensity;

      particleMat.color.copy(curParticle);
      particleMat.opacity = cur.particleOpacity;

      // Gentle drift of atmospheric dust / insects inside stadium bowl
      const posAttr = particleGeo.attributes.position as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const activeCount = particleGeo.drawRange.count;
      for (let i = 0; i < activeCount; i++) {
        const idx = i * 3;
        arr[idx] += particleVelocities[idx] * dt;
        arr[idx + 1] += particleVelocities[idx + 1] * dt;
        arr[idx + 2] += particleVelocities[idx + 2] * dt;

        if (arr[idx + 1] > 36) arr[idx + 1] = 2.0;
        if (arr[idx + 1] < 1.2) arr[idx + 1] = 32.0;
        if (Math.abs(arr[idx]) > 78) particleVelocities[idx] *= -1;
        if (Math.abs(arr[idx + 2]) > 78) particleVelocities[idx + 2] *= -1;
      }
      posAttr.needsUpdate = true;

      onApplyStadiumScalars({
        floodlightsActive: cur.floodlightsActive,
        floodlightLightIntensity: cur.floodlightLightIntensity,
        floodlightFlareOpacity: cur.floodlightFlareOpacity,
        floodlightBeamOpacity: cur.floodlightBeamOpacity,
        pavilionEmissiveIntensity: cur.pavilionEmissiveIntensity,
        seatingGlowIntensity: cur.seatingGlowIntensity,
        scoreboardEmissiveIntensity: cur.scoreboardEmissiveIntensity,
        adBoardEmissiveIntensity: cur.adBoardEmissiveIntensity,
      });
    },
    dispose(): void {
      skyGeo.dispose();
      skyMat.dispose();
      skyTextures.morning.dispose();
      skyTextures.afternoon.dispose();
      skyTextures.night.dispose();
      particleGeo.dispose();
      particleMat.dispose();
      particleTex.dispose();
    },
  };
}
