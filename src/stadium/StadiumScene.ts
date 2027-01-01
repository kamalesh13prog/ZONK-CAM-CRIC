import * as THREE from 'three';
import type { CricketAnimationState } from '@/assets/types';
import type { CrowdReaction, GraphicsSettings, MatchFormat, TimeOfDayPreset } from '@/core/types';
import { buildStadiumEnvironment } from '@/environment/StadiumEnvironment';
import { LIGHTING_PRESETS } from '@/environment/lightingPresets';
import { buildEnvironmentalEffects } from '@/graphics/EnvironmentalEffects';
import { buildPitchPlayers } from '@/players/PitchPlayersManager';
import type { PlayerGender } from '@/players/physiques';
import { buildStadiumAssetSlots } from './StadiumAssetSlots';
import { buildStadiumCrowd } from './buildCrowd';
import { buildCricketField } from './buildField';
import { buildStadiumStructure } from './buildStadiumStructure';

export interface StadiumSceneHandle {
  scene: THREE.Scene;
  sunLight: THREE.DirectionalLight;
  getTimeOfDay(): TimeOfDayPreset;
  setTimeOfDay(preset: TimeOfDayPreset, immediate?: boolean): void;
  getKitFormat(): MatchFormat;
  setKitFormat(format: MatchFormat): void;
  getSquadGender(): PlayerGender;
  setSquadGender(gender: PlayerGender): void;
  triggerAnimationState(state: CricketAnimationState): void;
  setSkeletonVisible(visible: boolean): void;
  hasActivePlayers(): boolean;
  getTargetExposure(): number;
  getCrowdCount(): number;
  triggerCrowdReaction(reaction: CrowdReaction): void;
  applyGraphicsSettings(settings: GraphicsSettings): void;
  setPlanarReflectionActive(active: boolean): void;
  setShadowMapSize(size: number): void;
  update(elapsedSeconds: number, dt: number): void;
  dispose(): void;
}

/**
 * Composes the complete Phase 2 International Cricket Stadium scene:
 * - Oval cricket field, PBR grass, displaced pitch, creases, stumps & grass tufts
 * - Multi-tier stadium bowls, roofs, pavilion, sight screens, scoreboards, LED boards & floodlights
 * - Instanced animated spectator crowd with cheer/celebration wave
 * - Morning / Afternoon / Night atmosphere, fog, particles & dynamic lighting
 */
export function buildStadiumScene(
  initialGraphics: GraphicsSettings,
  initialTimeOfDay: TimeOfDayPreset,
): StadiumSceneHandle {
  const scene = new THREE.Scene();

  const environment = buildStadiumEnvironment(
    scene,
    initialTimeOfDay,
    initialGraphics.shadowMapSize,
    initialGraphics.particleCount,
  );

  const field = buildCricketField(initialGraphics.grassTuftCount);
  scene.add(field.group);

  const structure = buildStadiumStructure(initialTimeOfDay);
  structure.setBoardScrollEnabled(initialGraphics.enableScrollBoards);
  structure.setVolumetricsEnabled(initialGraphics.enableFloodlightVolumetrics);
  scene.add(structure.group);

  const crowd = buildStadiumCrowd(initialGraphics.crowdCount);
  crowd.setTimeOfDay(initialTimeOfDay);
  scene.add(crowd.group);

  // GLB-driven pitch players + cinematic softbox lighting (zero placeholder geometry)
  const players = buildPitchPlayers('T20');
  players.setTimeOfDay(initialTimeOfDay);
  scene.add(players.group);

  // Optional custom stadium / environment GLB slot overrides
  const customSlots = buildStadiumAssetSlots();
  scene.add(customSlots.group);

  // Phase 3: Multi-emitter environmental particles (pitch dust, volumetric steam, celebration confetti)
  const fx = buildEnvironmentalEffects();
  fx.setSteamEnabled(initialGraphics.enableVolumetricSteam);
  fx.setTimeOfDay(initialTimeOfDay);
  scene.add(fx.group);

  // Ensure initial preset scalars apply immediately on frame 0
  const initCfg = LIGHTING_PRESETS[initialTimeOfDay];
  structure.applyLightingScalars({
    floodlightsActive: initCfg.floodlightsActive,
    floodlightLightIntensity: initCfg.floodlightLightIntensity,
    floodlightFlareOpacity: initCfg.floodlightFlareOpacity,
    floodlightBeamOpacity: initCfg.floodlightBeamOpacity,
    pavilionEmissiveIntensity: initCfg.pavilionEmissiveIntensity,
    seatingGlowIntensity: initCfg.seatingGlowIntensity,
    scoreboardEmissiveIntensity: initCfg.scoreboardEmissiveIntensity,
    adBoardEmissiveIntensity: initCfg.adBoardEmissiveIntensity,
  });

  return {
    scene,
    sunLight: environment.sunLight,
    getTimeOfDay(): TimeOfDayPreset {
      return environment.getPreset();
    },
    setTimeOfDay(preset: TimeOfDayPreset, immediate = false): void {
      environment.setPreset(preset, immediate);
      structure.setTimeOfDayVisuals(preset);
      crowd.setTimeOfDay(preset);
      players.setTimeOfDay(preset);
      fx.setTimeOfDay(preset);
      if (immediate) {
        const cfg = LIGHTING_PRESETS[preset];
        structure.applyLightingScalars({
          floodlightsActive: cfg.floodlightsActive,
          floodlightLightIntensity: cfg.floodlightLightIntensity,
          floodlightFlareOpacity: cfg.floodlightFlareOpacity,
          floodlightBeamOpacity: cfg.floodlightBeamOpacity,
          pavilionEmissiveIntensity: cfg.pavilionEmissiveIntensity,
          seatingGlowIntensity: cfg.seatingGlowIntensity,
          scoreboardEmissiveIntensity: cfg.scoreboardEmissiveIntensity,
          adBoardEmissiveIntensity: cfg.adBoardEmissiveIntensity,
        });
      }
    },
    getKitFormat(): MatchFormat {
      return players.getKitFormat();
    },
    setKitFormat(format: MatchFormat): void {
      players.setKitFormat(format);
    },
    getSquadGender(): PlayerGender {
      return players.getSquadGender();
    },
    setSquadGender(gender: PlayerGender): void {
      players.setSquadGender(gender);
    },
    triggerAnimationState(state: CricketAnimationState): void {
      players.triggerAnimationState(state);
    },
    setSkeletonVisible(visible: boolean): void {
      players.setSkeletonVisible(visible);
    },
    hasActivePlayers(): boolean {
      return players.hasActivePlayers();
    },
    getTargetExposure(): number {
      return environment.getTargetExposure();
    },
    getCrowdCount(): number {
      return crowd.getCount();
    },
    triggerCrowdReaction(reaction: CrowdReaction): void {
      crowd.triggerReaction(reaction);
      fx.triggerCelebrationBurst(reaction);
      if (reaction === 'celebration') {
        players.triggerCelebration();
      }
    },
    applyGraphicsSettings(settings: GraphicsSettings): void {
      environment.setShadowMapSize(settings.shadowMapSize);
      environment.setParticleCount(settings.particleCount);
      field.setGrassTuftCount(settings.grassTuftCount);
      crowd.setVisibleCount(settings.crowdCount);
      structure.setBoardScrollEnabled(settings.enableScrollBoards);
      structure.setVolumetricsEnabled(settings.enableFloodlightVolumetrics);
      fx.setSteamEnabled(settings.enableVolumetricSteam);
    },
    setPlanarReflectionActive(active: boolean): void {
      structure.setPlanarReflectionActive(active);
    },
    setShadowMapSize(size: number): void {
      environment.setShadowMapSize(size);
    },
    update(elapsedSeconds: number, dt: number): void {
      environment.update(elapsedSeconds, dt, (scalars) => {
        structure.applyLightingScalars(scalars);
      });
      field.update(elapsedSeconds);
      structure.update(elapsedSeconds, dt);
      crowd.update(elapsedSeconds, dt);
      players.update(elapsedSeconds, dt);
      fx.update(elapsedSeconds, dt);
    },
    dispose(): void {
      field.dispose();
      structure.dispose();
      crowd.dispose();
      players.dispose();
      customSlots.dispose();
      fx.dispose();
      environment.dispose();
    },
  };
}
