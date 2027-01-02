import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  DEFAULT_GRAPHICS_QUALITY,
  DEFAULT_TIME_OF_DAY,
  GRAPHICS_PRESETS,
} from '@/core/config';
import { EventBus } from '@/core/events';
import { localStore } from '@/core/storage';
import type {
  CrowdReaction,
  EngineCapabilities,
  GraphicsQuality,
  GraphicsSettings,
  MatchFormat,
  RendererPreference,
  RuntimeMetrics,
  StadiumCameraView,
  TimeOfDayPreset,
} from '@/core/types';
import { assetRegistry } from '@/assets/assetStore';
import type { CricketAnimationState } from '@/assets/types';
import { CrowdAudio, type CrowdAudioState } from '@/audio/CrowdAudio';
import {
  createPostProcessingManager,
  type PostProcessingHandle,
} from '@/graphics/PostProcessingManager';
import { buildStadiumScene, type StadiumSceneHandle } from '@/stadium/StadiumScene';
import type { GameplayUiState } from '@/gameplay/GameplayController';
import type { MatchScoreSnapshot } from '@/gameplay/MatchEngine';
import type { DifficultyLevel, FieldFormationId, GameControlMode } from '@/ai/types';
import type { ReplayCameraMode } from '@/replay/ReplaySystem';
import type { BattingShotType, BowlingStyle } from '@/physics/CricketBallPhysics';
import {
  buildBallPreviewScene,
  type BallPreviewSceneHandle,
} from '@/gameplay/BallPreviewScene';
import {
  buildBatPreviewScene,
  type BatPreviewSceneHandle,
} from '@/gameplay/BatPreviewScene';
import type { PlayerGender } from '@/players/physiques';
import { createRenderer, type UnifiedRenderer } from './createRenderer';

export interface EngineEvents {
  capabilities: EngineCapabilities;
  metrics: RuntimeMetrics;
  qualityChanged: GraphicsQuality;
  timeOfDayChanged: TimeOfDayPreset;
  cameraViewChanged: StadiumCameraView;
  kitFormatChanged: MatchFormat;
  squadGenderChanged: PlayerGender;
  postFxChanged: boolean;
  audioChanged: CrowdAudioState;
  scoreChanged: MatchScoreSnapshot;
  gameplayUiChanged: GameplayUiState;
}

interface CameraPresetPose {
  position: THREE.Vector3;
  target: THREE.Vector3;
}

const PREF_STORAGE_KEY = 'renderer-preference-v2';

const CAMERA_PRESETS: Record<StadiumCameraView, CameraPresetPose> = {
  field: {
    // Elevated behind-keeper broadcast batting view:
    // striker large & side-on, keeper visible at lower edge, bowler/umpire/non-striker far end, full stadium!
    position: new THREE.Vector3(0.85, 4.95, 24.4),
    target: new THREE.Vector3(0.0, -0.55, -13.0),
  },
  overview: {
    // High side-diagonal inside upper bowl rim (clears roof canopy & all 4 corner floodlight towers)
    position: new THREE.Vector3(62, 26.5, 16),
    target: new THREE.Vector3(0.0, 0.5, -2.0),
  },
  pavilion: {
    position: new THREE.Vector3(0, 16.5, -76),
    target: new THREE.Vector3(0, 1.6, 10),
  },
  bowler: {
    position: new THREE.Vector3(-0.35, 2.35, -22.8),
    target: new THREE.Vector3(0.0, 1.05, 10.5),
  },
  player: {
    // Tight close-up framing striker head-to-toe including shoes & contact shadow above bottom HUD
    position: new THREE.Vector3(1.95, 1.52, 5.55),
    target: new THREE.Vector3(-0.36, 0.72, 8.75),
  },
  batsman: {
    // Over-the-shoulder batsman eye-line showing bat blade, grip and incoming bowler above bottom HUD
    position: new THREE.Vector3(-0.52, 1.9, 11.9),
    target: new THREE.Vector3(0.0, 0.35, -10.5),
  },
  ball_track: {
    // Dynamic ball-tracking broadcast camera (follows live ball position in loop)
    position: new THREE.Vector3(4.5, 5.2, 16.5),
    target: new THREE.Vector3(0.0, 0.8, 0.0),
  },
  boundary: {
    // Sweeping boundary rope camera for dramatic 4s & 6s
    position: new THREE.Vector3(38.0, 7.5, -36.0),
    target: new THREE.Vector3(0.0, 1.2, 0.0),
  },
  ball: {
    position: new THREE.Vector3(0.0, 0.35, 3.05),
    target: new THREE.Vector3(0.0, 0.0, 0.0),
  },
  bat: {
    position: new THREE.Vector3(0.0, 0.92, 2.55),
    target: new THREE.Vector3(0.0, 0.72, 0.0),
  },
};

interface CameraTransition {
  startPos: THREE.Vector3;
  startTarget: THREE.Vector3;
  endPos: THREE.Vector3;
  endTarget: THREE.Vector3;
  elapsed: number;
  duration: number;
}

/**
 * Core rendering engine orchestrating the Three.js WebGPU/WebGL renderer,
 * OrbitControls, smooth stadium camera transitions, Morning/Afternoon/Night
 * lighting, crowd reactions, adaptive resolution, metrics reporting,
 * and lifecycle disposal.
 */
export class CricketEngine {
  readonly events = new EventBus<EngineEvents>();

  private readonly canvas: HTMLCanvasElement;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly audio = new CrowdAudio();
  private stadium: StadiumSceneHandle;
  private ballScene: BallPreviewSceneHandle | null = null;
  private batScene: BatPreviewSceneHandle | null = null;
  private skeletonOverlay = false;
  private controls: OrbitControls;
  private renderer: UnifiedRenderer | null = null;
  private postProcessing: PostProcessingHandle | null = null;
  private capabilities: EngineCapabilities | null = null;

  private graphics: GraphicsSettings = { ...GRAPHICS_PRESETS[DEFAULT_GRAPHICS_QUALITY] };
  private timeOfDay: TimeOfDayPreset = DEFAULT_TIME_OF_DAY;
  private kitFormat: MatchFormat = 'T20';
  private postFxEnabled = true;
  private currentView: StadiumCameraView = 'field';
  private transition: CameraTransition | null = null;
  private preferWebGPU = true;

  private rafId: number | null = null;
  private lastTimestamp = 0;
  private elapsedSeconds = 0;
  private matchActive = false;
  private showcaseMode = true;
  private frameAccumulator = 0;
  private frameCount = 0;
  private currentPixelRatio = 1;
  private adaptiveScale = 1.0;
  private adaptiveCooldown = 0;
  private adaptiveEnabled = true;
  private disposed = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.camera = new THREE.PerspectiveCamera(
      48,
      window.innerWidth / Math.max(window.innerHeight, 1),
      0.5,
      650,
    );
    this.camera.position.copy(CAMERA_PRESETS.field.position);

    this.stadium = buildStadiumScene(this.graphics, this.timeOfDay);
    this.stadium.onScoreChanged = (snap) => {
      this.events.emit('scoreChanged', snap);
    };
    this.stadium.onGameplayUiChanged = (state) => {
      this.events.emit('gameplayUiChanged', state);
    };
    this.stadium.onAutoCameraEvent = (kind) => {
      if (!this.matchActive) return;
      if (kind === 'hit_track') {
        this.setCameraView('ball_track', false);
      } else if (kind === 'boundary_cam') {
        this.setCameraView('boundary', false);
      } else if (kind === 'reset_field' && (this.currentView === 'ball_track' || this.currentView === 'boundary')) {
        this.setCameraView('field', false);
      }
    };

    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.minDistance = 1.8;
    this.controls.maxDistance = 240;
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.controls.target.copy(CAMERA_PRESETS.field.target);
    this.controls.update();
    // Subtle cinematic stadium orbit while on the Home / Menu screens (zero extra renderers!)
    if (this.showcaseMode && !this.matchActive && !this.transition && this.currentView !== 'ball' && this.currentView !== 'bat') {
      const ang = this.elapsedSeconds * 0.085;
      this.camera.position.set(
        Math.sin(ang) * 44,
        15.5 + Math.sin(this.elapsedSeconds * 0.22) * 1.4,
        Math.cos(ang) * 48,
      );
      this.controls.target.set(0, 2.2, -4);
      this.camera.lookAt(0, 2.2, -4);
    }

    // User dragging or zooming cancels automatic camera transition immediately
    this.controls.addEventListener('start', this.handleUserCameraStart);
  }

  async initialize(): Promise<EngineCapabilities> {
    await assetRegistry.initialize();

    // Bump storage key default to night broadcast on first load after visual upgrade
    const saved = await localStore.get<RendererPreference>(PREF_STORAGE_KEY);
    if (saved) {
      this.preferWebGPU = saved.preferWebGPU;
      if (saved.graphics && GRAPHICS_PRESETS[saved.graphics.quality]) {
        this.graphics = { ...GRAPHICS_PRESETS[saved.graphics.quality] };
        this.stadium.applyGraphicsSettings(this.graphics);
      }
      if (saved.timeOfDay && ['morning', 'afternoon', 'night'].includes(saved.timeOfDay)) {
        this.timeOfDay = saved.timeOfDay;
        this.stadium.setTimeOfDay(this.timeOfDay, true);
      }
    }

    const caps = await this.rebuildRenderer();

    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('pointerdown', this.handleFirstGesture, { once: true });
    document.addEventListener('visibilitychange', this.handleVisibilityChange);

    this.events.emit('audioChanged', this.audio.getState());

    this.lastTimestamp = performance.now();
    this.rafId = requestAnimationFrame(this.loop);

    return caps;
  }

  getQuality(): GraphicsQuality {
    return this.graphics.quality;
  }

  getTimeOfDay(): TimeOfDayPreset {
    return this.timeOfDay;
  }

  getCameraView(): StadiumCameraView {
    return this.currentView;
  }

  getKitFormat(): MatchFormat {
    return this.kitFormat;
  }

  setKitFormat(format: MatchFormat): void {
    this.kitFormat = format;
    this.stadium.setKitFormat(format);
    this.ballScene?.setKitFormat(format);
    this.events.emit('kitFormatChanged', format);
  }

  applyMatchTeams(
    battingTeamId: string,
    bowlingTeamId: string,
    format: MatchFormat,
    bowlingStyle?: BowlingStyle,
  ): void {
    this.kitFormat = format;
    this.stadium.setKitFormat(format);
    this.stadium.setMatchTeams(battingTeamId, bowlingTeamId);
    if (bowlingStyle) {
      this.stadium.gameplay.setBowlingStyle(bowlingStyle);
    }
    this.ballScene?.setKitFormat(format);
    this.events.emit('kitFormatChanged', format);
  }

  isSkeletonOverlayVisible(): boolean {
    return this.skeletonOverlay;
  }

  getSquadGender(): PlayerGender {
    return this.stadium.getSquadGender();
  }

  setSquadGender(gender: PlayerGender): void {
    this.stadium.setSquadGender(gender);
    this.events.emit('squadGenderChanged', gender);
  }

  triggerAnimationState(state: CricketAnimationState): void {
    this.stadium.triggerAnimationState(state);
  }

  startMatch(): void {
    this.showcaseMode = false;
    this.matchActive = true;
    this.setCameraView('field', false);
    this.stadium.gameplay.startMatch();
  }

  setShowcaseMode(active: boolean): void {
    this.showcaseMode = active;
    if (active) {
      this.matchActive = false;
      this.transition = null;
      this.stadium.gameplay.stopHighlightReplay();
    }
  }

  returnToHome(): void {
    this.matchActive = false;
    this.showcaseMode = true;
    this.stadium.gameplay.stopHighlightReplay();
    this.stadium.gameplay.setControlMode('human_bat_ai_bowl');
    this.transition = null;
  }

  startPracticeMode(): void {
    this.showcaseMode = false;
    this.matchActive = true;
    this.stadium.gameplay.setControlMode('human_bat_ai_bowl');
    this.setCameraView('field', false);
    this.stadium.gameplay.startMatch();
  }

  startSecondInningsOrRestart(): void {
    this.matchActive = true;
    const status = this.stadium.gameplay.match.getSnapshot().status;
    if (status === 'innings_break') {
      this.stadium.gameplay.startSecondInnings();
    } else {
      this.stadium.gameplay.startMatch();
    }
  }

  bowlNextBall(): void {
    this.matchActive = true;
    this.stadium.gameplay.bowlNextBall(false);
  }

  startWarmUpBall(): void {
    this.matchActive = true;
    this.stadium.gameplay.startWarmUpBall();
  }

  startBowlCountdown(): void {
    this.matchActive = true;
    this.stadium.gameplay.startBowlCountdown();
  }

  toggleLoftedMode(): boolean {
    return this.stadium.gameplay.toggleLoftedMode();
  }

  playDirectedShot(dirX: number, dirY: number, speedNorm = 0.85): BattingShotType {
    return this.stadium.gameplay.playDirectedShot(dirX, dirY, speedNorm);
  }

  setOrbitEnabled(enabled: boolean): void {
    this.controls.enabled = enabled;
  }

  playShot(shot: BattingShotType): void {
    this.stadium.gameplay.playShot(shot);
  }

  toggleBowlingStyle(): BowlingStyle {
    return this.stadium.gameplay.toggleBowlingStyle();
  }

  getBowlingStyle(): BowlingStyle {
    return this.stadium.gameplay.getBowlingStyle();
  }

  getScoreSnapshot(): MatchScoreSnapshot {
    return this.stadium.gameplay.match.getSnapshot();
  }

  setDifficulty(level: DifficultyLevel): void {
    this.stadium.gameplay.setDifficulty(level);
  }

  setControlMode(mode: GameControlMode): void {
    this.stadium.gameplay.setControlMode(mode);
  }

  setFieldFormation(formation: FieldFormationId): void {
    this.stadium.gameplay.setFieldFormation(formation);
  }

  declareTestInnings(): boolean {
    return this.stadium.gameplay.declareTestInnings();
  }

  getCommentaryFeed() {
    return this.stadium.gameplay.commentary.getFeed(40);
  }

  toggleCommentaryMute(): boolean {
    return this.stadium.gameplay.toggleCommentaryMute();
  }

  getReplayHighlights() {
    return this.stadium.gameplay.replay.getHighlights();
  }

  startHighlightReplay(id: string, speed: number, cam: ReplayCameraMode): void {
    this.stadium.gameplay.startHighlightReplay(id, speed, cam);
  }

  stopHighlightReplay(): void {
    this.stadium.gameplay.stopHighlightReplay();
  }

  toggleBattingDebug(): boolean {
    return this.stadium.gameplay.toggleBattingDebug();
  }

  isPostFxEnabled(): boolean {
    return this.postFxEnabled;
  }

  togglePostFx(): void {
    this.postFxEnabled = !this.postFxEnabled;
    this.syncPostProcessing();
    this.events.emit('postFxChanged', this.postFxEnabled);
  }

  toggleSkeletonOverlay(): boolean {
    this.skeletonOverlay = !this.skeletonOverlay;
    this.stadium.setSkeletonVisible(this.skeletonOverlay);
    return this.skeletonOverlay;
  }

  getCapabilities(): EngineCapabilities | null {
    return this.capabilities;
  }

  private syncPostProcessing(): void {
    // Only run the expensive full-scene planar Reflector when camera is actually near the pavilion!
    const allowPlanar =
      Boolean(this.renderer && !this.renderer.isWebGPURenderer) &&
      this.graphics.enablePlanarReflection &&
      this.currentView === 'pavilion';
    this.stadium.setPlanarReflectionActive(allowPlanar);
    this.postProcessing?.updateState({
      graphics: this.graphics,
      timeOfDay: this.timeOfDay,
      cameraView: this.currentView,
      postFxEnabled: this.postFxEnabled,
    });
  }

  async setQuality(quality: GraphicsQuality): Promise<void> {
    const preset = GRAPHICS_PRESETS[quality];
    this.graphics = { ...preset };
    this.adaptiveScale = 1.0;

    if (this.renderer) {
      this.renderer.shadowMap.enabled = preset.shadowsEnabled;
      this.renderer.toneMappingExposure = this.stadium.getTargetExposure();
      this.stadium.applyGraphicsSettings(this.graphics);
      this.applyViewportAndResolution();
    } else {
      this.stadium.applyGraphicsSettings(this.graphics);
    }

    this.events.emit('qualityChanged', quality);
    this.syncPostProcessing();
    await this.persistPreferences();
  }

  async setTimeOfDay(preset: TimeOfDayPreset): Promise<void> {
    this.timeOfDay = preset;
    this.stadium.setTimeOfDay(preset, false);
    this.syncPostProcessing();
    this.events.emit('timeOfDayChanged', preset);
    await this.persistPreferences();
  }

  setCameraView(view: StadiumCameraView, instant = false): void {
    const pose = CAMERA_PRESETS[view];
    this.currentView = view;
    if (view === 'ball' && !this.ballScene) {
      // Open Ball Inspection showing classic crimson Test Red by default (or live format)
      this.ballScene = buildBallPreviewScene('TEST');
    }
    if (view === 'bat' && !this.batScene) {
      this.batScene = buildBatPreviewScene();
    }
    this.syncPostProcessing();
    this.events.emit('cameraViewChanged', view);

    if (instant) {
      this.transition = null;
      this.camera.position.copy(pose.position);
      this.controls.target.copy(pose.target);
      this.controls.update();
    // Subtle cinematic stadium orbit while on the Home / Menu screens (zero extra renderers!)
    if (this.showcaseMode && !this.matchActive && !this.transition && this.currentView !== 'ball' && this.currentView !== 'bat') {
      const ang = this.elapsedSeconds * 0.085;
      this.camera.position.set(
        Math.sin(ang) * 44,
        15.5 + Math.sin(this.elapsedSeconds * 0.22) * 1.4,
        Math.cos(ang) * 48,
      );
      this.controls.target.set(0, 2.2, -4);
      this.camera.lookAt(0, 2.2, -4);
    }
      return;
    }

    this.transition = {
      startPos: this.camera.position.clone(),
      startTarget: this.controls.target.clone(),
      endPos: pose.position.clone(),
      endTarget: pose.target.clone(),
      elapsed: 0,
      duration: 0.95,
    };
  }

  triggerCrowdReaction(reaction: CrowdReaction): void {
    this.stadium.triggerCrowdReaction(reaction);
    void this.audio.enable().then((ok) => {
      if (ok) {
        this.audio.triggerReaction(reaction);
      }
      this.events.emit('audioChanged', this.audio.getState());
    });
  }

  getAudioState(): CrowdAudioState {
    return this.audio.getState();
  }

  async toggleAudio(): Promise<void> {
    const state = this.audio.getState();
    if (!state.enabled) {
      await this.audio.enable();
      this.audio.setMuted(false);
      this.stadium.gameplay.setSfxEnabled(true);
    } else {
      this.audio.setMuted(!state.muted);
      this.stadium.gameplay.setSfxEnabled(state.muted);
    }
    this.events.emit('audioChanged', this.audio.getState());
  }

  setAudioVolume(volume: number): void {
    this.audio.setVolume(volume);
    this.stadium.gameplay.setSfxVolume(volume);
    if (!this.audio.getState().enabled) {
      void this.audio.enable().then(() => {
        this.events.emit('audioChanged', this.audio.getState());
      });
      return;
    }
    this.events.emit('audioChanged', this.audio.getState());
  }

  async toggleBackend(): Promise<EngineCapabilities> {
    this.preferWebGPU = !this.preferWebGPU;
    const caps = await this.rebuildRenderer();
    await this.persistPreferences();
    return caps;
  }

  resetCamera(): void {
    this.setCameraView('field', false);
  }

  private async persistPreferences(): Promise<void> {
    await localStore.set<RendererPreference>(PREF_STORAGE_KEY, {
      preferWebGPU: this.preferWebGPU,
      graphics: this.graphics,
      timeOfDay: this.timeOfDay,
    });
  }

  private async rebuildRenderer(): Promise<EngineCapabilities> {
    if (this.postProcessing) {
      this.postProcessing.dispose();
      this.postProcessing = null;
    }
    if (this.renderer) {
      this.renderer.dispose();
      this.renderer = null;
    }

    const { renderer, capabilities } = await createRenderer({
      canvas: this.canvas,
      graphics: this.graphics,
      preferWebGPU: this.preferWebGPU,
    });

    this.renderer = renderer;
    this.capabilities = capabilities;
    this.postProcessing = createPostProcessingManager(
      renderer,
      this.stadium.scene,
      this.camera,
      renderer.rawWebGLRenderer,
    );
    this.adaptiveScale = 1.0;
    this.applyViewportAndResolution();
    this.syncPostProcessing();
    this.events.emit('capabilities', capabilities);
    return capabilities;
  }

  getAdaptiveStatus(): { enabled: boolean; active: boolean; scale: number; label: string } {
    const active = this.adaptiveEnabled && this.adaptiveScale < 0.99;
    const presetName = this.graphics.quality.toUpperCase();
    const label = active
      ? `${presetName} | ADAPTIVE PERFORMANCE ACTIVE (${Math.round(this.adaptiveScale * 100)}%)`
      : this.adaptiveEnabled
        ? `${presetName} | ADAPTIVE STANDBY`
        : `${presetName} | ADAPTIVE OFF`;
    return { enabled: this.adaptiveEnabled, active, scale: this.adaptiveScale, label };
  }

  toggleAdaptivePerformance(): boolean {
    this.adaptiveEnabled = !this.adaptiveEnabled;
    if (!this.adaptiveEnabled) {
      this.adaptiveScale = 1.0;
      this.applyViewportAndResolution();
    }
    return this.adaptiveEnabled;
  }

  private applyViewportAndResolution(): void {
    if (!this.renderer) return;
    const width = Math.max(window.innerWidth, 1);
    const height = Math.max(window.innerHeight, 1);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();

    const baseDpr = Math.min(window.devicePixelRatio || 1, this.graphics.pixelRatioCap);
    this.currentPixelRatio = Math.max(0.75, baseDpr * this.adaptiveScale);
    this.renderer.setPixelRatio(this.currentPixelRatio);
    this.renderer.setSize(width, height, false);
    this.postProcessing?.resize(width, height, this.currentPixelRatio);
  }

  private readonly handleUserCameraStart = (): void => {
    this.transition = null;
  };

  private readonly handleFirstGesture = (): void => {
    if (!this.audio.getState().enabled) {
      void this.audio.enable().then(() => {
        this.events.emit('audioChanged', this.audio.getState());
      });
    }
  };

  private readonly handleResize = (): void => {
    this.applyViewportAndResolution();
  };

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) {
      return;
    }
    const key = event.key.toLowerCase();
    if (key === 'r') this.resetCamera();
    else if (key === '1') this.setCameraView('field');
    else if (key === '2') this.setCameraView('overview');
    else if (key === '3') this.setCameraView('pavilion');
    else if (key === '4') this.setCameraView('bowler');
    else if (key === '5') this.setCameraView('player');
    else if (key === '6') this.setCameraView('batsman');
    else if (key === '7') this.setCameraView('ball_track');
    else if (key === '8') this.setCameraView('ball');
    else if (key === '9') this.setCameraView('bat');
    else if (key === ' ') {
      if (!this.matchActive) return;
      event.preventDefault();
      this.bowlNextBall();
    } else if (key === 'q') { if (this.matchActive) this.playShot('defensive'); }
    else if (key === 'w') { if (this.matchActive) this.playShot('straight_drive'); }
    else if (key === 'e') { if (this.matchActive) this.playShot('cover_drive'); }
    else if (key === 's') { if (this.matchActive) this.playShot('pull_shot'); }
    else if (key === 'd') { if (this.matchActive) this.playShot('cut_shot'); }
    else if (key === 'x') { if (this.matchActive) this.playShot('leave'); }
    else if (key === 'z') { if (this.matchActive) this.playShot('duck'); }
    else if (key === 'l') { if (this.matchActive) this.toggleLoftedMode(); }
    else if (key === 'm') void this.setTimeOfDay('morning');
    else if (key === 'a') {
      if (this.matchActive) this.playShot('on_drive');
      else void this.setTimeOfDay('afternoon');
    } else if (key === 'n') void this.setTimeOfDay('night');
    else if (key === 'p') this.togglePostFx();
    else if (key === 'c') this.triggerCrowdReaction('cheer');
    else if (key === 'v') {
      if (this.matchActive) this.playShot('sweep');
      else this.triggerCrowdReaction('celebration');
    } else if (key === 'u') void this.toggleAudio();
  };

  private readonly handleVisibilityChange = (): void => {
    if (!document.hidden) {
      this.lastTimestamp = performance.now();
    }
  };

  private readonly loop = (timestamp: number): void => {
    if (this.disposed) return;

    const rawDt = (timestamp - this.lastTimestamp) / 1000;
    this.lastTimestamp = timestamp;
    const dt = Math.min(Math.max(rawDt, 0), 0.1);
    this.elapsedSeconds += dt;

    if (this.transition) {
      this.transition.elapsed += dt;
      const u = Math.min(1, this.transition.elapsed / this.transition.duration);
      // Smooth cubic ease-in-out
      const ease = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
      this.camera.position.lerpVectors(this.transition.startPos, this.transition.endPos, ease);
      this.controls.target.lerpVectors(
        this.transition.startTarget,
        this.transition.endTarget,
        ease,
      );
      if (u >= 1) {
        this.transition = null;
      }
    }

    this.controls.update();
    // Subtle cinematic stadium orbit while on the Home / Menu screens (zero extra renderers!)
    if (this.showcaseMode && !this.matchActive && !this.transition && this.currentView !== 'ball' && this.currentView !== 'bat') {
      const ang = this.elapsedSeconds * 0.085;
      this.camera.position.set(
        Math.sin(ang) * 44,
        15.5 + Math.sin(this.elapsedSeconds * 0.22) * 1.4,
        Math.cos(ang) * 48,
      );
      this.controls.target.set(0, 2.2, -4);
      this.camera.lookAt(0, 2.2, -4);
    }
    const isBall = this.currentView === 'ball' && this.ballScene !== null;
    const isBat = this.currentView === 'bat' && this.batScene !== null;
    if (isBall) {
      this.ballScene!.update(this.elapsedSeconds, dt);
    } else if (isBat) {
      this.batScene!.update(this.elapsedSeconds, dt);
    } else {
      this.stadium.update(this.elapsedSeconds, dt);
      // Smooth dynamic tracking for Ball-Tracking and Boundary cameras when a ball is active
      if (!this.transition && this.stadium.gameplay.isBallActive()) {
        const bp = this.stadium.gameplay.getBallWorldPosition();
        if (this.currentView === 'ball_track') {
          const desiredTarget = new THREE.Vector3(bp.x, Math.max(0.5, bp.y), bp.z);
          const desiredPos = new THREE.Vector3(
            bp.x * 0.55 + 4.8,
            Math.max(3.6, bp.y + 3.2),
            bp.z + 11.5,
          );
          this.controls.target.lerp(desiredTarget, Math.min(1, dt * 6));
          this.camera.position.lerp(desiredPos, Math.min(1, dt * 3.5));
        } else if (this.currentView === 'boundary') {
          const desiredTarget = new THREE.Vector3(bp.x, Math.max(0.8, bp.y), bp.z);
          this.controls.target.lerp(desiredTarget, Math.min(1, dt * 5));
        }
      }
    }
    this.audio.update(dt);

    if (this.renderer) {
      this.renderer.toneMappingExposure = isBall || isBat ? 1.08 : this.stadium.getTargetExposure();
      const activeScene = isBall
        ? this.ballScene!.scene
        : isBat
          ? this.batScene!.scene
          : this.stadium.scene;
      if (this.postProcessing) {
        this.postProcessing.render(activeScene);
      } else {
        this.renderer.render(activeScene, this.camera);
      }
    }

    this.frameCount += 1;
    this.frameAccumulator += rawDt;

    if (this.frameAccumulator >= 0.5 && this.renderer) {
      const avgFrameSec = this.frameAccumulator / Math.max(this.frameCount, 1);
      const fps = avgFrameSec > 0 ? 1 / avgFrameSec : 0;

      if (this.adaptiveEnabled && this.graphics.adaptiveResolution) {
        this.adaptiveCooldown = Math.max(0, this.adaptiveCooldown - this.frameAccumulator);
        if (this.adaptiveCooldown <= 0) {
          if (fps < 42 && this.adaptiveScale > 0.72) {
            this.adaptiveScale = Math.max(0.72, this.adaptiveScale - 0.08);
            this.adaptiveCooldown = 2.5;
            this.applyViewportAndResolution();
          } else if (fps > 56 && this.adaptiveScale < 1.0) {
            this.adaptiveScale = Math.min(1.0, this.adaptiveScale + 0.04);
            this.adaptiveCooldown = 3.0;
            this.applyViewportAndResolution();
          }
        }
      }

      const frameMetrics = this.renderer.getFrameMetrics();
      const postStats = this.postProcessing?.getLastSceneStats();
      const drawCalls = postStats && postStats.drawCalls > 0 ? postStats.drawCalls : frameMetrics.drawCalls;
      const triangles = postStats && postStats.triangles > 0 ? postStats.triangles : frameMetrics.triangles;
      this.events.emit('metrics', {
        fps,
        frameTimeMs: avgFrameSec * 1000,
        drawCalls,
        triangles,
        geometries: frameMetrics.geometries,
        textures: frameMetrics.textures,
        pixelRatio: this.currentPixelRatio,
        elapsedSeconds: this.elapsedSeconds,
        crowdCount: this.stadium.getCrowdCount(),
      });

      this.frameCount = 0;
      this.frameAccumulator = 0;
    }

    this.rafId = requestAnimationFrame(this.loop);
  };

  dispose(): void {
    this.disposed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.controls.removeEventListener('start', this.handleUserCameraStart);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('pointerdown', this.handleFirstGesture);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    this.audio.dispose();
    this.controls.dispose();
    this.postProcessing?.dispose();
    this.postProcessing = null;
    this.ballScene?.dispose();
    this.ballScene = null;
    this.batScene?.dispose();
    this.batScene = null;
    this.stadium.dispose();
    this.renderer?.dispose();
    this.renderer = null;
    this.events.clear();
  }
}
