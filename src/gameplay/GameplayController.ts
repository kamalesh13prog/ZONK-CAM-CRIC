import * as THREE from 'three';
import type { CricketAnimationState } from '@/assets/types';
import { MatchSfx } from '@/audio/MatchSfx';
import { chooseAiBattingShot } from '@/ai/BattingAI';
import { BowlingAI } from '@/ai/BowlingAI';
import { evaluateFieldingOutcome, FIELD_FORMATIONS } from '@/ai/FieldingAI';
import { evaluateMatchStrategy } from '@/ai/MatchStrategyAI';
import { buildPlayerSkillProfile } from '@/ai/PlayerSkillProfiler';
import {
  DIFFICULTY_PRESETS,
  type DifficultyLevel,
  type FieldFormationId,
  type GameControlMode,
} from '@/ai/types';
import { CommentaryEngine } from '@/commentary/CommentaryEngine';
import type { CrowdReaction, MatchFormat } from '@/core/types';
import { createCricketBallMesh, type CricketBallHandle } from '@/gameplay/createCricketBall';
import {
  MatchEngine,
  type BallEventRecord,
  type MatchScoreSnapshot,
} from '@/gameplay/MatchEngine';
import {
  DEFAULT_BAT_HALF_EXTENTS,
  testSweptBatBallContact,
  type BatTransformSample,
} from '@/physics/BatBallCollider';
import { BattingDebugOverlay } from '@/physics/BattingDebugOverlay';
import {
  BALL_RADIUS,
  BOWLER_RELEASE_Z,
  CricketBallPhysics,
  PITCH_SURFACE_Y,
  type ActiveDelivery,
  type BattingShotType,
  type BowlingStyle,
  type TimingGrade,
} from '@/physics/CricketBallPhysics';
import { ReplaySystem, type ReplayCameraMode } from '@/replay/ReplaySystem';
import { squadManager } from '@/teams/SquadManager';

export type DeliveryPhase =
  | 'idle'
  | 'bowler_runup'
  | 'ball_in_flight'
  | 'ball_hit'
  | 'result';

export interface ShotTelemetry {
  shotName: string;
  distanceM: number;
  swingSpeedKmh: number;
  exitSpeedKmh: number;
  timingGrade: TimingGrade | null;
  resultLabel: string;
  warmUp: boolean;
}

export interface GameplayUiState {
  phase: DeliveryPhase;
  bowlingStyle: BowlingStyle;
  deliveryLabel: string;
  speedKmh: number;
  timingProgress: number; // 0..1 as ball approaches crease (sweet spot ~0.88)
  timingGrade: TimingGrade | null;
  countdownSeconds: number; // 0 = inactive, 3/2/1 = player-started countdown
  loftedMode: boolean;
  warmUpActive: boolean;
  warmUpDone: boolean;
  chosenShotDirDeg: number | null; // arrow angle for Field-Map radar (0 = straight, + = off, - = leg)
  lastShotTelemetry: ShotTelemetry | null;
  calloutText: string;
  calloutKind: 'neutral' | 'good' | 'four' | 'six' | 'wicket' | 'extra';
  score: MatchScoreSnapshot;
  ballPos: THREE.Vector3;
  ballActive: boolean;
  ballHitToBoundary: boolean;
  difficulty: DifficultyLevel;
  controlMode: GameControlMode;
  fieldFormation: FieldFormationId;
  strategyPhase: string;
  commentaryLine: string;
  commentaryMuted: boolean;
  replayActive: boolean;
  highlightCount: number;
}

export interface GameplayHooks {
  triggerBatterShot: (shot: CricketAnimationState) => void;
  triggerBowlerAction: (style: BowlingStyle) => void;
  setBowlerPositionZ: (z: number, running?: boolean, speedScale?: number) => void;
  resetBowlerPosition: () => void;
  walkBowlerBackToMark?: () => void;
  setBowlerBallInHandVisible?: (visible: boolean) => void;
  updateNonStrikerBackup?: (progress01: number) => void;
  triggerFielderReaction: (ballX?: number, ballZ?: number, isBoundary?: boolean) => void;
  triggerKeeperCatch: () => void;
  updateKeeperTrack?: (ballX: number, isSpin: boolean) => void;
  triggerBatterRunBurst?: (runs: number) => void;
  triggerUmpireSignal?: (signal: 'none' | 'wide' | 'no_ball' | 'four' | 'six' | 'out') => void;
  onFieldFormationChanged?: (formation: FieldFormationId) => void;
  getStrikerBatWorldState?: () => BatTransformSample | null;
  triggerStumpsShatter: () => void;
  resetStumps: () => void;
  triggerCrowdReaction: (reaction: CrowdReaction) => void;
  onPitchBounceFx?: (pos: THREE.Vector3) => void;
  onBatImpactFx?: (pos: THREE.Vector3, powerScalar: number) => void;
  onScoreChanged: (snapshot: MatchScoreSnapshot) => void;
  onUiStateChanged: (state: GameplayUiState) => void;
  onAutoCameraEvent?: (kind: 'hit_track' | 'boundary_cam' | 'reset_field') => void;
}

const TRAIL_MAX_POINTS = 34;

const SHOT_TO_ANIM: Record<BattingShotType, CricketAnimationState> = {
  defensive: 'front_foot_defence',
  leave: 'batting_stance',
  duck: 'duck',
  straight_drive: 'straight_drive',
  cover_drive: 'cover_drive',
  on_drive: 'straight_drive',
  pull_shot: 'pull_shot',
  hook_shot: 'hook_shot',
  cut_shot: 'cut_shot',
  square_cut: 'cut_shot',
  sweep: 'sweep',
  reverse_sweep: 'reverse_sweep',
  lofted_drive: 'lofted_shot',
  lofted_cover: 'lofted_shot',
};

const SHOT_DISPLAY_NAMES: Record<BattingShotType, string> = {
  defensive: 'DEFEND',
  leave: 'LEAVE',
  duck: 'DUCK',
  straight_drive: 'STRAIGHT DRIVE',
  cover_drive: 'COVER DRIVE',
  on_drive: 'ON DRIVE',
  pull_shot: 'PULL SHOT',
  hook_shot: 'HOOK SHOT',
  cut_shot: 'CUT SHOT',
  square_cut: 'SQUARE CUT',
  sweep: 'SWEEP',
  reverse_sweep: 'REVERSE SWEEP',
  lofted_drive: 'LOFTED STRAIGHT',
  lofted_cover: 'LOFTED COVER',
};

const SHOT_DIR_DEG: Record<BattingShotType, number> = {
  defensive: 0,
  leave: 0,
  duck: 0,
  straight_drive: 0,
  lofted_drive: 0,
  cover_drive: 42,
  lofted_cover: 42,
  cut_shot: 78,
  square_cut: 92,
  reverse_sweep: 105,
  on_drive: -38,
  pull_shot: -72,
  hook_shot: -102,
  sweep: -88,
};

/**
 * Phase 2 Live Cricket Gameplay Controller orchestrating:
 *  - Realistic fast & spin bowling run-ups and deliveries
 *  - Sub-stepped 3D ball physics with swing, seam, bounce, dip, spin & ball trail
 *  - Pitch bounce target marker for judging line & length
 *  - Timing-based batting shots (defend, straight, cover, pull, cut)
 *  - Automatic runs, boundaries (4/6), bowled wickets, wides, no-balls & free hits
 *  - Scoreboard, crowd, stump-shatter, and procedural SFX synchronization
 */
export class GameplayController {
  readonly group = new THREE.Group();
  readonly physics = new CricketBallPhysics();
  readonly match: MatchEngine;
  readonly sfx = new MatchSfx();
  readonly bowlingAi = new BowlingAI();
  readonly commentary = new CommentaryEngine();
  readonly replay = new ReplaySystem();
  readonly debugOverlay = new BattingDebugOverlay();

  private readonly prevBallPos = new THREE.Vector3(0, 1.9, BOWLER_RELEASE_Z);
  private prevBatSample: BatTransformSample = {
    center: new THREE.Vector3(-0.08, 0.9, 8.2),
    quaternion: new THREE.Quaternion(),
    halfExtents: DEFAULT_BAT_HALF_EXTENTS.clone(),
    faceNormal: new THREE.Vector3(0, 0, -1),
  };
  private currBatSample: BatTransformSample = {
    center: new THREE.Vector3(-0.08, 0.9, 8.2),
    quaternion: new THREE.Quaternion(),
    halfExtents: DEFAULT_BAT_HALF_EXTENTS.clone(),
    faceNormal: new THREE.Vector3(0, 0, -1),
  };

  private difficulty: DifficultyLevel = 'NORMAL';
  private controlMode: GameControlMode = 'human_bat_ai_bowl';
  private fieldFormation: FieldFormationId = 'powerplay';
  private lastStrategyPhase = 'T20 Powerplay';
  private aiBatterTargetOffsetZ = 0;
  private aiBatterChosenShot: BattingShotType | 'leave' = 'defensive';
  private lastStrikeWasEdge = false;
  private lastStrikeWasLofted = false;
  private maxHitHeightY = 0;
  private aiAutoBowlTimer = 0;
  private ballSquashTimer = 0;
  private lastBatterMilestone50 = new Set<string>();
  private lastBatterMilestone100 = new Set<string>();

  private readonly hooks: GameplayHooks;
  private readonly ballHandle: CricketBallHandle;
  private readonly trailLine: THREE.Line;
  private readonly trailPositions: Float32Array;
  private readonly bounceRing: THREE.Mesh;
  private readonly bounceRingMat: THREE.MeshBasicMaterial;
  private readonly timingRing: THREE.Mesh;
  private readonly timingRingMat: THREE.MeshBasicMaterial;
  private readonly impactFlash: THREE.Mesh;
  private readonly impactFlashMat: THREE.MeshBasicMaterial;

  private phase: DeliveryPhase = 'idle';
  private bowlingStyle: BowlingStyle = 'pace';
  private currentDelivery: ActiveDelivery | null = null;
  private phaseTimer = 0;
  private runupStartZ = -18.5;
  private releaseTriggered = false;
  private impactFlashTimer = 0;
  private trailCount = 0;
  private lastCallout = '';
  private lastCalloutKind: GameplayUiState['calloutKind'] = 'neutral';
  private lastTimingGrade: TimingGrade | null = null;
  private shotAttemptedThisBall = false;
  private shotPendingTimeout = 0;
  private ballHitToBoundary = false;
  private uiEmitAccum = 0;

  // Phase P1 Batting Core state
  private loftedMode = false;
  private warmUpPending = true;
  private warmUpActive = false;
  private warmUpDone = false;
  private countdownTimer = 0; // >0 counts down 3..2..1 -> bowls
  private lastShownCountdownInt = 0;
  private chosenShotDirDeg: number | null = null;
  private contactOriginPos = new THREE.Vector3(0, 0.9, 8.2);
  private lastShotTelemetry: ShotTelemetry | null = null;

  constructor(initialFormat: MatchFormat, hooks: GameplayHooks) {
    this.hooks = hooks;
    this.match = new MatchEngine(initialFormat);
    this.group.name = 'cricket_gameplay_layer';

    // Real PBR cricket ball (white for T20/ODI, red for TEST!)
    this.ballHandle = createCricketBallMesh(BALL_RADIUS, initialFormat === 'TEST' ? 'red' : 'white', 32);
    this.ballHandle.group.visible = false;
    this.group.add(this.ballHandle.group);

    // Subtle crisp trajectory trail ribbon
    this.trailPositions = new Float32Array(TRAIL_MAX_POINTS * 3);
    const trailGeo = new THREE.BufferGeometry();
    trailGeo.setAttribute('position', new THREE.BufferAttribute(this.trailPositions, 3));
    trailGeo.setDrawRange(0, 0);
    const trailMat = new THREE.LineBasicMaterial({
      color: initialFormat === 'TEST' ? '#ff9e9e' : '#e6ffb8',
      transparent: true,
      opacity: 0.72,
    });
    this.trailLine = new THREE.Line(trailGeo, trailMat);
    this.trailLine.name = 'ball_trajectory_trail';
    this.trailLine.frustumCulled = false;
    this.group.add(this.trailLine);

    // Pitch bounce marker ring (shows approximate line & length as bowler runs in)
    const ringGeo = new THREE.RingGeometry(0.11, 0.165, 28);
    ringGeo.rotateX(-Math.PI / 2);
    this.bounceRingMat = new THREE.MeshBasicMaterial({
      color: '#b8ff38',
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    });
    this.bounceRing = new THREE.Mesh(ringGeo, this.bounceRingMat);
    this.bounceRing.name = 'pitch_bounce_marker';
    this.bounceRing.position.set(0, PITCH_SURFACE_Y + 0.006, 3.0);
    this.group.add(this.bounceRing);

    // Closing 3D timing ring over popping crease so player reads EXACT swing window!
    const tRingGeo = new THREE.RingGeometry(0.18, 0.22, 36);
    tRingGeo.rotateX(-Math.PI / 2);
    this.timingRingMat = new THREE.MeshBasicMaterial({
      color: '#bef239',
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    });
    this.timingRing = new THREE.Mesh(tRingGeo, this.timingRingMat);
    this.timingRing.name = 'batting_timing_ring';
    this.timingRing.position.set(0, PITCH_SURFACE_Y + 0.015, 7.95);
    this.group.add(this.timingRing);

    // Subtle crisp bat-ball impact spark ring
    const flashGeo = new THREE.SphereGeometry(0.11, 14, 10);
    this.impactFlashMat = new THREE.MeshBasicMaterial({
      color: '#fff6b3',
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    });
    this.impactFlash = new THREE.Mesh(flashGeo, this.impactFlashMat);
    this.impactFlash.name = 'bat_ball_impact_flash';
    this.group.add(this.impactFlash);
    this.group.add(this.debugOverlay.group);
  }

  toggleBattingDebug(): boolean {
    return this.debugOverlay.toggle();
  }

  isBattingDebugEnabled(): boolean {
    return this.debugOverlay.isEnabled();
  }

  setFormat(format: MatchFormat): void {
    this.match.setFormat(format);
    this.ballHandle.setVariant(format === 'TEST' ? 'red' : 'white');
    (this.trailLine.material as THREE.LineBasicMaterial).color.set(
      format === 'TEST' ? '#ff9e9e' : '#e6ffb8',
    );
    this.resetBallToIdle();
    this.hooks.onScoreChanged(this.match.getSnapshot());
    this.emitUi();
  }

  setTeams(battingTeamCode: string, bowlingTeamCode: string): void {
    this.match.setTeams(battingTeamCode, bowlingTeamCode);
    this.hooks.onScoreChanged(this.match.getSnapshot());
    this.emitUi();
  }

  setBowlingStyle(style: BowlingStyle): void {
    this.bowlingStyle = style;
    this.emitUi();
  }

  toggleBowlingStyle(): BowlingStyle {
    this.bowlingStyle = this.bowlingStyle === 'pace' ? 'spin' : 'pace';
    this.emitUi();
    return this.bowlingStyle;
  }

  getBowlingStyle(): BowlingStyle {
    return this.bowlingStyle;
  }

  setDifficulty(level: DifficultyLevel): void {
    this.difficulty = level;
    this.emitUi();
  }

  getDifficulty(): DifficultyLevel {
    return this.difficulty;
  }

  setControlMode(mode: GameControlMode): void {
    this.controlMode = mode;
    this.emitUi();
  }

  getControlMode(): GameControlMode {
    return this.controlMode;
  }

  setFieldFormation(id: FieldFormationId): void {
    if (!FIELD_FORMATIONS[id]) return;
    this.fieldFormation = id;
    this.hooks.onFieldFormationChanged?.(id);
    this.emitUi();
  }

  getFieldFormation(): FieldFormationId {
    return this.fieldFormation;
  }

  toggleCommentaryMute(): boolean {
    const next = !this.commentary.isMuted();
    this.commentary.setMuted(next);
    this.emitUi();
    return next;
  }

  declareTestInnings(): boolean {
    const ok = this.match.declareInnings();
    if (ok) {
      this.commentary.emit('innings_break', { summary: 'Innings declared!' });
      this.hooks.onScoreChanged(this.match.getSnapshot());
      this.emitUi();
    }
    return ok;
  }

  startHighlightReplay(id: string, speed: number, cam: ReplayCameraMode): void {
    this.replay.setSpeed(speed);
    this.replay.setCameraMode(cam);
    const clip = this.replay.startReplay(id);
    if (clip) {
      this.ballHandle.group.visible = true;
      this.clearTrail();
      this.hooks.onAutoCameraEvent?.(cam === 'boundary' ? 'boundary_cam' : 'hit_track');
      this.emitUi();
    }
  }

  stopHighlightReplay(): void {
    this.replay.stopReplay();
    this.ballHandle.group.visible = false;
    this.hooks.onAutoCameraEvent?.('reset_field');
    this.emitUi();
  }

  private syncRealPlayersToMatch(): void {
    const onPitch = squadManager.getActiveOnPitchInfo();
    this.match.setActivePlayers(
      { id: onPitch.striker?.id ?? 'striker', name: onPitch.striker?.fullName ?? 'Striker' },
      { id: onPitch.nonstriker?.id ?? 'nonstriker', name: onPitch.nonstriker?.fullName ?? 'Non-Striker' },
      { id: onPitch.bowler?.id ?? 'bowler', name: onPitch.bowler?.fullName ?? 'Bowler' },
    );
  }

  setSfxEnabled(enabled: boolean): void {
    this.sfx.setEnabled(enabled);
  }

  setSfxVolume(volume: number): void {
    this.sfx.setVolume(volume);
  }

  setLoftedMode(enabled: boolean): void {
    this.loftedMode = enabled;
    this.emitUi();
  }

  toggleLoftedMode(): boolean {
    this.loftedMode = !this.loftedMode;
    this.emitUi();
    return this.loftedMode;
  }

  isLoftedMode(): boolean {
    return this.loftedMode;
  }

  startWarmUpBall(): void {
    if (this.phase === 'bowler_runup' || this.phase === 'ball_in_flight' || this.phase === 'ball_hit') {
      return;
    }
    this.countdownTimer = 0;
    this.warmUpPending = true;
    this.bowlNextBall(true);
  }

  /** Player-started 3-2-1 bowling countdown (never auto-runs unprompted!). */
  startBowlCountdown(): void {
    if (this.phase === 'bowler_runup' || this.phase === 'ball_in_flight' || this.phase === 'ball_hit') {
      return;
    }
    this.countdownTimer = 3.0;
    this.lastShownCountdownInt = 3;
    this.lastCallout = '';
    this.lastCalloutKind = 'neutral';
    this.emitUi();
  }

  cancelBowlCountdown(): void {
    this.countdownTimer = 0;
    this.lastShownCountdownInt = 0;
    this.emitUi();
  }

  /**
   * Maps a normalized 2D input vector (from Webcam swing OR Swipe drag) + live ball
   * line/length + LOFTED toggle deterministically into a cricket shot!
   * dirX: -1 (leg side / left) .. +1 (off side / right)
   * dirY: -1 (forward / down pitch) .. +1 (back / upward pull/hook/duck)
   */
  resolveDirectionalShot(dirX: number, dirY: number, loftedOverride?: boolean): BattingShotType {
    const isLofted = loftedOverride ?? this.loftedMode;
    const mag = Math.hypot(dirX, dirY);
    if (mag < 0.16) return 'defensive';

    const nx = dirX / mag;
    const ny = dirY / mag;
    const ball = this.physics.position;
    const shortBall = this.currentDelivery ? this.currentDelivery.bounceTarget.z < 1.2 : false;
    const veryShort = this.currentDelivery ? this.currentDelivery.bounceTarget.z < -0.6 : false;

    // Strong downward/evasive gesture on bouncer -> duck; tiny vertical raise -> leave
    if (veryShort && ny > 0.72 && Math.abs(nx) < 0.35 && ball.y > 1.25) {
      return 'duck';
    }
    if (ny > 0.86 && Math.abs(nx) < 0.25 && mag < 0.42) {
      return 'leave';
    }

    // Off-side shots (nx > 0.28)
    if (nx > 0.28) {
      if (ny < -0.35) return isLofted ? 'lofted_cover' : 'cover_drive';
      if (ny > 0.25 || shortBall) return 'cut_shot';
      return isLofted ? 'lofted_cover' : 'cover_drive';
    }
    // Leg-side shots (nx < -0.28)
    if (nx < -0.28) {
      if (shortBall && ny > 0.35) return 'hook_shot';
      if (shortBall) return 'pull_shot';
      if (ny < -0.35) return 'on_drive';
      return this.currentDelivery?.preset.style === 'spin' ? 'sweep' : 'pull_shot';
    }
    // Straight corridor
    return isLofted ? 'lofted_drive' : 'straight_drive';
  }

  playDirectedShot(
    dirX: number,
    dirY: number,
    speedNorm = 0.85,
    loftedOverride?: boolean,
  ): BattingShotType {
    const shot = this.resolveDirectionalShot(dirX, dirY, loftedOverride);
    const speedMult = THREE.MathUtils.clamp(0.62 + speedNorm * 0.7, 0.62, 1.32);
    this.playShot(shot, speedMult);
    return shot;
  }

  startMatch(): void {
    this.replay.stopReplay();
    this.bowlingAi.reset();
    this.commentary.clear();
    this.lastBatterMilestone50.clear();
    this.lastBatterMilestone100.clear();
    this.warmUpPending = true;
    this.warmUpActive = false;
    this.warmUpDone = false;
    this.countdownTimer = 0;
    this.lastShotTelemetry = null;
    this.syncRealPlayersToMatch();
    this.match.startMatch();
    this.resetBallToIdle();
    const snap = this.match.getSnapshot();
    this.commentary.emit('match_start', { bowler: snap.bowlerName, overTag: snap.oversText });
    this.lastCallout = 'READY · WARM-UP OR BOWL';
    this.lastCalloutKind = 'good';
    this.hooks.onScoreChanged(snap);
    this.emitUi();
  }

  startSecondInnings(): void {
    this.match.startSecondInnings(true);
    this.syncRealPlayersToMatch();
    this.resetBallToIdle();
    this.countdownTimer = 0;
    const snap = this.match.getSnapshot();
    this.commentary.emit('innings_break', {
      summary: `Innings ${snap.innings} begins${snap.targetRuns ? ` · Target ${snap.targetRuns}` : ''}`,
      overTag: snap.oversText,
    });
    this.hooks.onScoreChanged(snap);
    this.lastCallout = `INNINGS ${snap.innings} · PRESS BOWL`;
    this.lastCalloutKind = 'good';
    this.emitUi();
  }

  private clearTrail(): void {
    this.trailCount = 0;
    this.trailLine.geometry.setDrawRange(0, 0);
  }

  private pushTrailPoint(pos: THREE.Vector3): void {
    if (this.trailCount < TRAIL_MAX_POINTS) {
      const i = this.trailCount * 3;
      this.trailPositions[i] = pos.x;
      this.trailPositions[i + 1] = pos.y;
      this.trailPositions[i + 2] = pos.z;
      this.trailCount++;
    } else {
      this.trailPositions.copyWithin(0, 3);
      const i = (TRAIL_MAX_POINTS - 1) * 3;
      this.trailPositions[i] = pos.x;
      this.trailPositions[i + 1] = pos.y;
      this.trailPositions[i + 2] = pos.z;
    }
    this.trailLine.geometry.attributes.position.needsUpdate = true;
    this.trailLine.geometry.setDrawRange(0, this.trailCount);
  }

  private resetBallToIdle(): void {
    this.phase = 'idle';
    this.phaseTimer = 0;
    this.releaseTriggered = false;
    this.shotAttemptedThisBall = false;
    this.ballHitToBoundary = false;
    this.lastTimingGrade = null;
    this.ballHandle.group.visible = false;
    this.bounceRingMat.opacity = 0;
    this.timingRingMat.opacity = 0;
    this.countdownTimer = 0;
    this.clearTrail();
    this.hooks.resetStumps();
    this.hooks.resetBowlerPosition();
  }

  bowlNextBall(asWarmUp = false): void {
    this.countdownTimer = 0;
    const snap = this.match.getSnapshot();
    if (snap.status === 'ready') {
      this.match.startMatch();
    } else if (snap.status === 'innings_break') {
      this.startSecondInnings();
      return;
    } else if (snap.status === 'finished') {
      this.match.resetMatch();
    }

    if (this.phase === 'bowler_runup' || this.phase === 'ball_in_flight' || this.phase === 'ball_hit') {
      return;
    }

    this.warmUpActive = asWarmUp;
    if (!asWarmUp && this.warmUpPending) {
      this.warmUpPending = false;
    }

    this.hooks.resetStumps();
    this.clearTrail();
    this.debugOverlay.clearContact();
    this.shotAttemptedThisBall = false;
    this.ballHitToBoundary = false;
    this.lastStrikeWasEdge = false;
    this.lastStrikeWasLofted = false;
    this.maxHitHeightY = 0;
    this.lastTimingGrade = null;
    this.chosenShotDirDeg = null;
    this.lastCallout = asWarmUp ? 'WARM-UP BALL' : '';
    this.lastCalloutKind = asWarmUp ? 'good' : 'neutral';
    this.releaseTriggered = false;
    this.syncRealPlayersToMatch();

    const curSnap = this.match.getSnapshot();
    const onPitch = squadManager.getActiveOnPitchInfo();
    const batterProfile = buildPlayerSkillProfile(onPitch.striker);
    const bowlerProfile = buildPlayerSkillProfile(onPitch.bowler);
    const diffCfg = DIFFICULTY_PRESETS[this.difficulty];
    const strategy = evaluateMatchStrategy({
      format: curSnap.format,
      innings: curSnap.innings,
      runs: curSnap.runs,
      wickets: curSnap.wickets,
      oversCompleted: curSnap.oversCompleted,
      ballsInOver: curSnap.ballsInOver,
      maxOvers: curSnap.maxOvers,
      targetRuns: curSnap.targetRuns,
      currentRunRate: curSnap.currentRunRate,
      requiredRunRate: curSnap.requiredRunRate,
      leadRuns: 0,
    });
    this.lastStrategyPhase = strategy.phaseName;
    if (this.controlMode !== 'ai_bat_human_bowl') {
      this.fieldFormation = strategy.recommendedField;
      this.hooks.onFieldFormationChanged?.(this.fieldFormation);
    }

    const bowlPlan = this.bowlingAi.chooseDelivery(
      this.bowlingStyle,
      bowlerProfile,
      batterProfile,
      strategy,
      diffCfg,
    );
    const delivery = this.physics.planDelivery(
      this.bowlingStyle,
      bowlPlan.deliveryId,
      bowlPlan.accuracyJitterScale,
    );
    this.currentDelivery = delivery;

    // Precompute intelligent AI batting plan if AI is batting
    const batPlan = chooseAiBattingShot(delivery, batterProfile, strategy, diffCfg);
    this.aiBatterChosenShot = batPlan.shot;
    this.aiBatterTargetOffsetZ = batPlan.timingOffsetZ;

    this.replay.startRecording();
    this.runupStartZ = delivery.preset.style === 'pace' ? -18.2 : -13.1;
    this.phase = 'bowler_runup';
    this.phaseTimer = 0;

    // Show pitch length target ring softly so player reads line & length
    this.bounceRing.position.set(
      delivery.bounceTarget.x,
      PITCH_SURFACE_Y + 0.008,
      delivery.bounceTarget.z,
    );
    this.bounceRingMat.color.set(
      delivery.isWideTarget ? '#f5b942' : delivery.preset.style === 'spin' ? '#3ba6ff' : '#b8ff38',
    );
    this.bounceRingMat.opacity = 0.72;
    this.ballHandle.group.visible = false;
    this.hooks.setBowlerBallInHandVisible?.(true);
    this.hooks.setBowlerPositionZ(
      this.runupStartZ,
      true,
      delivery.preset.style === 'pace' ? 1.5 : 0.85,
    );
    this.hooks.onAutoCameraEvent?.('reset_field');
    this.emitUi();
  }

  playShot(rawShot: BattingShotType, swingSpeedMultiplier = 1.0): void {
    // Honour LOFTED toggle cleanly for straight & cover drives!
    let shot: BattingShotType = rawShot;
    if (this.loftedMode) {
      if (rawShot === 'straight_drive') shot = 'lofted_drive';
      else if (rawShot === 'cover_drive') shot = 'lofted_cover';
    }

    // Update Field-Map shot direction arrow immediately!
    this.chosenShotDirDeg = SHOT_DIR_DEG[shot];

    // Always trigger the realistic batsman stroke animation immediately for responsiveness!
    this.hooks.triggerBatterShot(SHOT_TO_ANIM[shot]);

    if (this.phase !== 'ball_in_flight' || this.shotAttemptedThisBall) {
      return;
    }

    if (shot === 'leave' || shot === 'duck') {
      this.shotAttemptedThisBall = true;
      this.lastTimingGrade = 'GOOD';
      this.lastCallout = shot === 'duck' ? 'DUCKED SAFELY' : 'LEFT ALONE';
      this.lastCalloutKind = 'good';
      this.lastShotTelemetry = {
        shotName: SHOT_DISPLAY_NAMES[shot],
        distanceM: 0,
        swingSpeedKmh: 0,
        exitSpeedKmh: 0,
        timingGrade: 'GOOD',
        resultLabel: shot === 'duck' ? 'Evaded bouncer' : 'Left outside stumps',
        warmUp: this.warmUpActive,
      };
      this.emitUi();
      return;
    }

    this.shotAttemptedThisBall = true;
    const onPitch = squadManager.getActiveOnPitchInfo();
    const batterProfile = buildPlayerSkillProfile(onPitch.striker);
    const liveBat = this.hooks.getStrikerBatWorldState?.() ?? this.currBatSample;
    const contact = testSweptBatBallContact(
      shot,
      this.prevBallPos,
      this.physics.position,
      this.physics.velocity,
      BALL_RADIUS,
      this.prevBatSample,
      liveBat,
      {
        power: batterProfile.power,
        timing: batterProfile.timing,
        technique: batterProfile.technique,
        defense: batterProfile.defense,
      },
      swingSpeedMultiplier,
    );
    this.debugOverlay.showContact(contact);

    if (!contact.hit) {
      this.lastTimingGrade = 'MISS';
      this.lastCallout =
        contact.grade === 'VERY_EARLY'
          ? 'VERY EARLY · MISS!'
          : contact.grade === 'VERY_LATE'
            ? 'VERY LATE · MISS!'
            : 'MISSED!';
      this.lastCalloutKind = 'neutral';
      this.lastShotTelemetry = {
        shotName: SHOT_DISPLAY_NAMES[shot],
        distanceM: 0,
        swingSpeedKmh: contact.swingSpeedKmh,
        exitSpeedKmh: 0,
        timingGrade: 'MISS',
        resultLabel: contact.grade === 'VERY_EARLY' ? 'Early swing' : 'Late / missed',
        warmUp: this.warmUpActive,
      };
      this.emitUi();
      return;
    }

    // Apply physical post-contact ball velocity computed from swept OBB collision!
    this.contactOriginPos.copy(contact.contactPoint);
    this.physics.velocity.copy(contact.exitVelocity);
    this.physics.wasHitByBat = true;
    this.physics.hasBouncedSinceHit = false;
    this.physics.spinSpeedRad = contact.isEdge ? 26 : 18;
    this.physics.spinAxis.set(-contact.exitVelocity.z, 0, contact.exitVelocity.x).normalize();

    this.lastStrikeWasEdge = contact.isEdge;
    this.lastStrikeWasLofted = contact.isLofted;
    this.maxHitHeightY = contact.contactPoint.y;
    const mappedGrade: TimingGrade =
      contact.grade === 'VERY_EARLY'
        ? 'EARLY'
        : contact.grade === 'VERY_LATE'
          ? 'LATE'
          : contact.grade;
    this.lastTimingGrade = mappedGrade;
    this.lastShotTelemetry = {
      shotName: SHOT_DISPLAY_NAMES[shot],
      distanceM: 0,
      swingSpeedKmh: contact.swingSpeedKmh,
      exitSpeedKmh: contact.exitSpeedKmh,
      timingGrade: mappedGrade,
      resultLabel: contact.isEdge ? contact.contactKind.replace('_', ' ') : 'In play…',
      warmUp: this.warmUpActive,
    };
    this.sfx.playBatHit(contact.powerScalar);
    this.bounceRingMat.opacity = 0;
    this.timingRingMat.opacity = 0;

    // Visual impact flash at real swept contact point
    this.impactFlash.position.copy(contact.contactPoint);
    this.impactFlashTimer = 0.22;
    this.impactFlashMat.opacity = 0.9;
    // Visual-only soft-body ball squash impulse (ZERO impact on authoritative physics/scoring!)
    this.ballSquashTimer = 0.14;
    this.hooks.onBatImpactFx?.(contact.contactPoint, contact.powerScalar);

    this.phase = 'ball_hit';
    this.phaseTimer = 0;
    this.shotPendingTimeout = 4.2;
    // Predict landing/interception point ~0.95s ahead so the nearest fielder sprints realistically!
    const predX = contact.contactPoint.x + contact.exitVelocity.x * 0.95;
    const predZ = contact.contactPoint.z + contact.exitVelocity.z * 0.95;
    this.hooks.triggerFielderReaction(predX, predZ, contact.exitSpeedKmh > 96);

    const powerText =
      contact.contactKind === 'THIN_EDGE' || contact.contactKind === 'THICK_EDGE'
        ? `${contact.contactKind.replace('_', ' ')}!`
        : contact.contactKind === 'SWEET_SPOT'
          ? `SWEET SPOT · ${contact.exitSpeedKmh} KM/H`
          : contact.contactKind === 'TOE_SPLICE'
            ? `MISTIMED · ${contact.exitSpeedKmh} KM/H`
            : `${contact.grade} · ${contact.exitSpeedKmh} KM/H`;
    this.lastCallout = shot === 'defensive' && !contact.isEdge ? 'SOLID DEFENCE' : powerText;
    this.lastCalloutKind = contact.isEdge ? 'extra' : contact.grade === 'PERFECT' ? 'good' : 'neutral';

    if (contact.grade === 'PERFECT' && shot !== 'defensive') {
      this.hooks.triggerCrowdReaction('cheer');
      this.hooks.onAutoCameraEvent?.('hit_track');
    }
    this.emitUi();
  }

  private resolveEvent(rec: BallEventRecord): void {
    this.phase = 'result';
    this.phaseTimer = 0;
    this.bounceRingMat.opacity = 0;
    this.timingRingMat.opacity = 0;

    // Update shot distance & result in telemetry from REAL Euclidean physics travel!
    if (this.lastShotTelemetry && this.physics.wasHitByBat) {
      const dist = Math.hypot(
        this.physics.position.x - this.contactOriginPos.x,
        this.physics.position.z - this.contactOriginPos.z,
      );
      this.lastShotTelemetry = {
        ...this.lastShotTelemetry,
        distanceM: Math.round(dist * 10) / 10,
        resultLabel: this.warmUpActive ? `WARM-UP · ${rec.label}` : rec.label,
      };
    }

    if (this.warmUpActive) {
      this.warmUpActive = false;
      this.warmUpDone = true;
      this.lastCallout = `WARM-UP · ${rec.label}`;
      this.lastCalloutKind = rec.kind === 'six' ? 'six' : rec.kind === 'four' ? 'four' : 'good';
      this.emitUi();
      return;
    }

    this.lastCallout = rec.label;

    if (rec.kind === 'six') {
      this.lastCalloutKind = 'six';
      this.hooks.triggerCrowdReaction('celebration');
      this.hooks.onAutoCameraEvent?.('boundary_cam');
    } else if (rec.kind === 'four') {
      this.lastCalloutKind = 'four';
      this.hooks.triggerCrowdReaction('cheer');
      this.hooks.onAutoCameraEvent?.('boundary_cam');
    } else if (rec.kind === 'wicket') {
      this.lastCalloutKind = 'wicket';
      this.hooks.triggerCrowdReaction('celebration');
    } else if (rec.kind === 'wide' || rec.kind === 'no_ball') {
      this.lastCalloutKind = 'extra';
    } else {
      this.lastCalloutKind = rec.runs > 0 ? 'good' : 'neutral';
    }

    const snap = this.match.getSnapshot();
    const delLabel = this.currentDelivery?.preset.label ?? 'delivery';
    const cCtx = {
      batter: snap.strikerName,
      bowler: snap.bowlerName,
      delivery: delLabel,
      runs: rec.runs,
      rrr: snap.requiredRunRate,
      overTag: snap.oversText,
    };

    if (rec.kind === 'six') {
      this.commentary.emit('six', cCtx);
      this.hooks.triggerUmpireSignal?.('six');
      this.replay.saveHighlight('six', 'SIX! MAXIMUM!', snap.oversText, delLabel, snap.strikerName, snap.bowlerName);
    } else if (rec.kind === 'four') {
      this.commentary.emit('four', cCtx);
      this.hooks.triggerUmpireSignal?.('four');
      this.replay.saveHighlight('four', 'FOUR! BOUNDARY!', snap.oversText, delLabel, snap.strikerName, snap.bowlerName);
    } else if (rec.kind === 'wicket') {
      const wType = /caught/i.test(rec.label) ? 'catch' : /run\s*out/i.test(rec.label) ? 'run_out' : 'wicket';
      this.commentary.emit(wType, cCtx);
      this.hooks.triggerUmpireSignal?.('out');
      this.replay.saveHighlight(wType, rec.label, snap.oversText, delLabel, snap.strikerName, snap.bowlerName);
    } else if (rec.kind === 'wide') {
      this.commentary.emit('wide', cCtx);
      this.hooks.triggerUmpireSignal?.('wide');
    } else if (rec.kind === 'no_ball') {
      this.commentary.emit('no_ball', cCtx);
      this.hooks.triggerUmpireSignal?.('no_ball');
    } else if (rec.runs === 0) {
      this.commentary.emit('dot', cCtx);
    } else if (rec.runs === 1) {
      this.commentary.emit('single', cCtx);
      this.hooks.triggerBatterRunBurst?.(1);
    } else if (rec.runs === 2) {
      this.commentary.emit('double', cCtx);
      this.hooks.triggerBatterRunBurst?.(2);
    } else {
      this.commentary.emit('three', cCtx);
      this.hooks.triggerBatterRunBurst?.(3);
    }

    // Check milestones (50, 100) & match result commentary
    for (const row of snap.battingCard) {
      if (row.runs >= 100 && !this.lastBatterMilestone100.has(row.playerId)) {
        this.lastBatterMilestone100.add(row.playerId);
        this.commentary.emit('century', { batter: row.name, overTag: snap.oversText });
      } else if (row.runs >= 50 && !this.lastBatterMilestone50.has(row.playerId)) {
        this.lastBatterMilestone50.add(row.playerId);
        this.commentary.emit('fifty', { batter: row.name, overTag: snap.oversText });
      }
    }
    if (snap.status === 'finished') {
      this.commentary.emit('match_result', { summary: snap.resultText, overTag: snap.oversText });
    } else if (snap.status === 'innings_break') {
      this.commentary.emit('innings_break', { summary: snap.resultText, overTag: snap.oversText });
    }

    this.hooks.onScoreChanged(snap);
    this.emitUi();
  }

  getBallWorldPosition(): THREE.Vector3 {
    return this.physics.position;
  }

  isBallActive(): boolean {
    return this.phase === 'ball_in_flight' || this.phase === 'ball_hit';
  }

  update(dt: number): void {
    // Handle Replay Mode playback cleanly without modifying live MatchEngine state!
    if (this.replay.isActive()) {
      const rp = this.replay.tick(dt);
      if (rp) {
        this.ballHandle.group.visible = true;
        this.ballHandle.group.position.set(rp.x, rp.y, rp.z);
        this.pushTrailPoint(this.ballHandle.group.position);
      }
      return;
    }

    // Player-started "Bowling in 3 / 2 / 1" countdown (never auto-runs unprompted!)
    if (this.countdownTimer > 0 && this.phase !== 'bowler_runup' && this.phase !== 'ball_in_flight' && this.phase !== 'ball_hit') {
      this.countdownTimer = Math.max(0, this.countdownTimer - dt);
      const secInt = Math.ceil(this.countdownTimer);
      if (secInt !== this.lastShownCountdownInt && secInt > 0) {
        this.lastShownCountdownInt = secInt;
        this.emitUi();
      }
      if (this.countdownTimer <= 0) {
        this.lastShownCountdownInt = 0;
        this.bowlNextBall(false);
      }
      return;
    }

    // Fade bat-ball impact flash
    if (this.impactFlashTimer > 0) {
      this.impactFlashTimer = Math.max(0, this.impactFlashTimer - dt);
      const u = this.impactFlashTimer / 0.22;
      this.impactFlashMat.opacity = u * 0.85;
      const s = 1.0 + (1 - u) * 2.2;
      this.impactFlash.scale.setScalar(s);
    }

    if (this.phase === 'bowler_runup' && this.currentDelivery) {
      this.phaseTimer += dt;
      const isPace = this.currentDelivery.preset.style === 'pace';
      const runupDur = isPace ? 1.25 : 0.95;
      const u = Math.min(1, this.phaseTimer / runupDur);
      const targetZ = BOWLER_RELEASE_Z - 0.35;
      const curZ = THREE.MathUtils.lerp(this.runupStartZ, targetZ, u);
      this.hooks.setBowlerPositionZ(curZ, false, isPace ? 1.5 : 0.85);
      this.hooks.updateNonStrikerBackup?.(u);

      if (u >= 0.72 && !this.releaseTriggered) {
        this.releaseTriggered = true;
        this.hooks.triggerBowlerAction(this.currentDelivery.preset.style);
      }
      if (u >= 1) {
        this.hooks.setBowlerBallInHandVisible?.(false);
        this.physics.releaseBall(this.currentDelivery);
        this.ballHandle.group.visible = true;
        this.ballHandle.group.position.copy(this.physics.position);
        this.pushTrailPoint(this.physics.position);
        this.phase = 'ball_in_flight';
        this.phaseTimer = 0;
        this.emitUi();
      }
      return;
    }

    // Sample real 3D bat world transform every frame for swept OBB collision + debug overlay
    const liveBat = this.hooks.getStrikerBatWorldState?.();
    if (liveBat) {
      this.prevBatSample.center.copy(this.currBatSample.center);
      this.prevBatSample.quaternion.copy(this.currBatSample.quaternion);
      this.prevBatSample.halfExtents.copy(this.currBatSample.halfExtents);
      this.prevBatSample.faceNormal.copy(this.currBatSample.faceNormal);
      this.currBatSample.center.copy(liveBat.center);
      this.currBatSample.quaternion.copy(liveBat.quaternion);
      this.currBatSample.halfExtents.copy(liveBat.halfExtents);
      this.currBatSample.faceNormal.copy(liveBat.faceNormal);
      this.debugOverlay.updateBat(this.currBatSample);
    }

    if (this.phase === 'ball_in_flight' || this.phase === 'ball_hit') {
      this.phaseTimer += dt;
      this.prevBallPos.copy(this.physics.position);
      const events = this.physics.step(dt);
      this.replay.sampleBallPosition(this.physics.position.x, this.physics.position.y, this.physics.position.z, dt);
      if (this.physics.position.y > this.maxHitHeightY) {
        this.maxHitHeightY = this.physics.position.y;
      }

      // Autonomous AI Batting trigger (in AI-bat modes)
      if (
        this.phase === 'ball_in_flight' &&
        !this.shotAttemptedThisBall &&
        (this.controlMode === 'ai_bat_human_bowl' || this.controlMode === 'ai_vs_ai')
      ) {
        const triggerZ = 7.85 + this.aiBatterTargetOffsetZ;
        if (this.physics.position.z >= triggerZ) {
          if (this.aiBatterChosenShot === 'leave') {
            this.shotAttemptedThisBall = true;
            this.lastCallout = 'LEFT ALONE';
            this.lastCalloutKind = 'neutral';
          } else {
            this.playShot(this.aiBatterChosenShot);
          }
        }
      }

      this.ballHandle.group.position.copy(this.physics.position);
      // Animate closing 3D timing ring over popping crease during ball flight!
      if (this.phase === 'ball_in_flight') {
        const tp = THREE.MathUtils.clamp(
          (this.physics.position.z - BOWLER_RELEASE_Z) / (7.95 - BOWLER_RELEASE_Z),
          0,
          1,
        );
        const ringScale = THREE.MathUtils.lerp(4.6, 0.85, tp);
        this.timingRing.position.set(
          this.physics.position.x * 0.35,
          PITCH_SURFACE_Y + 0.015,
          7.95,
        );
        this.timingRing.scale.setScalar(ringScale);
        const inSweetSpot = tp >= 0.78 && tp <= 0.98;
        this.timingRingMat.color.set(inSweetSpot ? '#bef239' : tp > 0.98 ? '#fb7185' : '#38bdf8');
        this.timingRingMat.opacity = inSweetSpot ? 0.92 : 0.62;
      } else {
        this.timingRingMat.opacity = 0;
      }
      this.ballHandle.group.rotateOnAxis(
        this.physics.spinAxis,
        this.physics.spinSpeedRad * Math.min(dt, 0.05),
      );
      // Visual-only soft-body squash-and-stretch on impact + subtle high-speed motion elongation
      if (this.ballSquashTimer > 0) {
        this.ballSquashTimer = Math.max(0, this.ballSquashTimer - dt);
        const u = this.ballSquashTimer / 0.14;
        const squash = Math.sin(u * Math.PI * 2.5) * 0.24 * u;
        this.ballHandle.group.scale.set(1 + squash, 1 - squash * 0.85, 1 + squash);
      } else {
        const speedKmh = this.physics.velocity.length() * 3.6;
        const stretch = speedKmh > 105 ? Math.min(0.18, (speedKmh - 105) / 280) : 0;
        this.ballHandle.group.scale.set(1 - stretch * 0.35, 1 - stretch * 0.35, 1 + stretch);
      }
      this.pushTrailPoint(this.physics.position);

      if (events.bouncedPitch) {
        this.sfx.playBounce(true);
        this.hooks.onPitchBounceFx?.(this.physics.position);
        this.bounceRingMat.opacity = 0;
      } else if (events.bouncedOutfield) {
        this.sfx.playBounce(false);
        this.hooks.onPitchBounceFx?.(this.physics.position);
      }

      if (events.hitStumps) {
        this.sfx.playWicket();
        this.hooks.triggerStumpsShatter();
        this.hooks.triggerKeeperCatch();
        const rec = this.warmUpActive
          ? ({ kind: 'wicket', runs: 0, label: 'BOWLED!' } as BallEventRecord)
          : this.match.recordWicket('BOWLED!', this.currentDelivery?.isNoBall);
        this.resolveEvent(rec);
        return;
      }

      if (events.crossedBoundary) {
        this.ballHitToBoundary = true;
        const isSix = !this.physics.hasBouncedSinceHit;
        const rec = this.warmUpActive
          ? ({ kind: isSix ? 'six' : 'four', runs: isSix ? 6 : 4, label: isSix ? 'SIX!' : 'FOUR!' } as BallEventRecord)
          : this.match.recordRuns(isSix ? 6 : 4, this.currentDelivery?.isNoBall);
        this.resolveEvent(rec);
        return;
      }

      if (this.phase === 'ball_in_flight') {
        this.hooks.updateKeeperTrack?.(
          this.physics.position.x,
          this.currentDelivery?.preset.style === 'spin',
        );
      }
      if (this.phase === 'ball_in_flight' && events.passedCrease) {
        this.hooks.triggerKeeperCatch();
        const strikerRec = squadManager.getActiveOnPitchInfo().striker;
        const isLeftHanded = Boolean(strikerRec && /left/i.test(strikerRec.battingStyle));
        const isWide = this.physics.isDeliveryWide(isLeftHanded);
        const rec = this.warmUpActive
          ? ({ kind: isWide ? 'wide' : 'dot', runs: 0, label: isWide ? 'WIDE' : 'DOT BALL' } as BallEventRecord)
          : this.currentDelivery?.isNoBall
            ? this.match.recordNoBall(0)
            : isWide
              ? this.match.recordWide()
              : this.match.recordRuns(0, false);
        this.resolveEvent(rec);
        return;
      }

      if (this.phase === 'ball_hit') {
        this.shotPendingTimeout -= dt;
        if (this.physics.isStopped() || this.shotPendingTimeout <= 0) {
          const onPitch = squadManager.getActiveOnPitchInfo();
          const fldProfile = buildPlayerSkillProfile(onPitch.keeper);
          const fld = evaluateFieldingOutcome(
            this.physics.position.x,
            this.physics.position.z,
            this.maxHitHeightY,
            this.lastStrikeWasLofted && !this.physics.hasBouncedSinceHit,
            false,
            this.lastStrikeWasEdge,
            this.fieldFormation,
            fldProfile,
            DIFFICULTY_PRESETS[this.difficulty],
          );
          if (this.warmUpActive) {
            const label = fld.caught ? `CAUGHT (${fld.nearestRole})!` : fld.runs === 0 ? 'DOT BALL' : `${fld.runs} RUN${fld.runs > 1 ? 'S' : ''}`;
            this.resolveEvent({ kind: fld.caught ? 'wicket' : fld.runs > 0 ? 'runs' : 'dot', runs: fld.runs, label } as BallEventRecord);
          } else if (fld.caught) {
            this.sfx.playWicket();
            const rec = this.match.recordWicket(`CAUGHT (${fld.nearestRole})!`, this.currentDelivery?.isNoBall);
            this.resolveEvent(rec);
          } else if (fld.runOut) {
            this.sfx.playWicket();
            const rec = this.match.recordWicket(`RUN OUT (${fld.nearestRole})!`, this.currentDelivery?.isNoBall);
            this.resolveEvent(rec);
          } else {
            const rec = this.match.recordRuns(fld.runs, this.currentDelivery?.isNoBall);
            this.resolveEvent(rec);
          }
          return;
        }
      }

      this.uiEmitAccum += dt;
      if (this.uiEmitAccum >= 0.05) {
        this.uiEmitAccum = 0;
        this.emitUi();
      }
      return;
    }

    if (this.phase === 'result') {
      this.phaseTimer += dt;
      // Smoothly walk bowler back to mark instead of teleporting between deliveries!
      if (this.phaseTimer > 0.65 && this.phaseTimer - dt <= 0.65) {
        this.hooks.walkBowlerBackToMark?.();
      }
      // Keep ball softly hidden after 1.6s
      if (this.phaseTimer > 1.8 && this.ballHandle.group.visible) {
        this.ballHandle.group.visible = false;
      }
      // In AI vs AI watch mode, auto-bowl the next delivery smoothly
      if (this.controlMode === 'ai_vs_ai' && this.match.getSnapshot().status === 'playing') {
        this.aiAutoBowlTimer += dt;
        if (this.aiAutoBowlTimer >= 2.2) {
          this.aiAutoBowlTimer = 0;
          this.bowlNextBall();
        }
      }
    }
  }

  private emitUi(): void {
    const prog =
      this.phase === 'ball_in_flight'
        ? THREE.MathUtils.clamp(
            (this.physics.position.z - BOWLER_RELEASE_Z) / (8.4 - BOWLER_RELEASE_Z),
            0,
            1,
          )
        : 0;

    this.hooks.onUiStateChanged({
      phase: this.phase,
      bowlingStyle: this.bowlingStyle,
      deliveryLabel: this.currentDelivery?.preset.label ?? (this.bowlingStyle === 'pace' ? 'Pace' : 'Spin'),
      speedKmh: this.currentDelivery ? Math.round(this.currentDelivery.speedKmh) : 0,
      timingProgress: prog,
      timingGrade: this.lastTimingGrade,
      countdownSeconds: this.countdownTimer > 0 ? Math.ceil(this.countdownTimer) : 0,
      loftedMode: this.loftedMode,
      warmUpActive: this.warmUpActive,
      warmUpDone: this.warmUpDone,
      chosenShotDirDeg: this.chosenShotDirDeg,
      lastShotTelemetry: this.lastShotTelemetry,
      calloutText: this.lastCallout,
      calloutKind: this.lastCalloutKind,
      score: this.match.getSnapshot(),
      ballPos: this.physics.position.clone(),
      ballActive: this.isBallActive(),
      ballHitToBoundary: this.ballHitToBoundary,
      difficulty: this.difficulty,
      controlMode: this.controlMode,
      fieldFormation: this.fieldFormation,
      strategyPhase: this.lastStrategyPhase,
      commentaryLine: this.commentary.getLatest()?.text ?? '',
      commentaryMuted: this.commentary.isMuted(),
      replayActive: this.replay.isActive(),
      highlightCount: this.replay.getHighlights().length,
    });
  }

  dispose(): void {
    this.debugOverlay.dispose();
    this.sfx.dispose();
    this.ballHandle.dispose();
    this.trailLine.geometry.dispose();
    (this.trailLine.material as THREE.Material).dispose();
    this.bounceRing.geometry.dispose();
    this.bounceRingMat.dispose();
    this.timingRing.geometry.dispose();
    this.timingRingMat.dispose();
    this.impactFlash.geometry.dispose();
    this.impactFlashMat.dispose();
  }
}
