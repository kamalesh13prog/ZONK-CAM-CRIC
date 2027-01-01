import * as THREE from 'three';
import type { CricketAnimationState } from '@/assets/types';
import { MatchSfx } from '@/audio/MatchSfx';
import type { CrowdReaction, MatchFormat } from '@/core/types';
import { createCricketBallMesh, type CricketBallHandle } from '@/gameplay/createCricketBall';
import {
  MatchEngine,
  type BallEventRecord,
  type MatchScoreSnapshot,
} from '@/gameplay/MatchEngine';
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

export type DeliveryPhase =
  | 'idle'
  | 'bowler_runup'
  | 'ball_in_flight'
  | 'ball_hit'
  | 'result';

export interface GameplayUiState {
  phase: DeliveryPhase;
  bowlingStyle: BowlingStyle;
  deliveryLabel: string;
  speedKmh: number;
  timingProgress: number; // 0..1 as ball approaches crease (sweet spot ~0.78)
  timingGrade: TimingGrade | null;
  calloutText: string;
  calloutKind: 'neutral' | 'good' | 'four' | 'six' | 'wicket' | 'extra';
  score: MatchScoreSnapshot;
  ballPos: THREE.Vector3;
  ballActive: boolean;
  ballHitToBoundary: boolean;
}

export interface GameplayHooks {
  triggerBatterShot: (shot: CricketAnimationState) => void;
  triggerBowlerAction: (style: BowlingStyle) => void;
  setBowlerPositionZ: (z: number, running?: boolean, speedScale?: number) => void;
  resetBowlerPosition: () => void;
  triggerFielderReaction: () => void;
  triggerKeeperCatch: () => void;
  triggerStumpsShatter: () => void;
  resetStumps: () => void;
  triggerCrowdReaction: (reaction: CrowdReaction) => void;
  onScoreChanged: (snapshot: MatchScoreSnapshot) => void;
  onUiStateChanged: (state: GameplayUiState) => void;
  onAutoCameraEvent?: (kind: 'hit_track' | 'boundary_cam' | 'reset_field') => void;
}

const TRAIL_MAX_POINTS = 34;

const SHOT_TO_ANIM: Record<BattingShotType, CricketAnimationState> = {
  defensive: 'front_foot_defence',
  straight_drive: 'straight_drive',
  cover_drive: 'cover_drive',
  pull_shot: 'pull_shot',
  cut_shot: 'cut_shot',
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

  private readonly hooks: GameplayHooks;
  private readonly ballHandle: CricketBallHandle;
  private readonly trailLine: THREE.Line;
  private readonly trailPositions: Float32Array;
  private readonly bounceRing: THREE.Mesh;
  private readonly bounceRingMat: THREE.MeshBasicMaterial;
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

  setSfxEnabled(enabled: boolean): void {
    this.sfx.setEnabled(enabled);
  }

  setSfxVolume(volume: number): void {
    this.sfx.setVolume(volume);
  }

  startMatch(): void {
    this.match.startMatch();
    this.resetBallToIdle();
    this.hooks.onScoreChanged(this.match.getSnapshot());
    this.emitUi();
    this.bowlNextBall();
  }

  startSecondInnings(): void {
    this.match.startSecondInnings();
    this.resetBallToIdle();
    this.hooks.onScoreChanged(this.match.getSnapshot());
    this.lastCallout = '2ND INNINGS · CHASE BEGINS';
    this.lastCalloutKind = 'good';
    this.emitUi();
    this.bowlNextBall();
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
    this.clearTrail();
    this.hooks.resetStumps();
    this.hooks.resetBowlerPosition();
  }

  bowlNextBall(): void {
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

    this.hooks.resetStumps();
    this.clearTrail();
    this.shotAttemptedThisBall = false;
    this.ballHitToBoundary = false;
    this.lastTimingGrade = null;
    this.lastCallout = '';
    this.lastCalloutKind = 'neutral';
    this.releaseTriggered = false;

    const delivery = this.physics.planDelivery(this.bowlingStyle);
    this.currentDelivery = delivery;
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
    this.hooks.setBowlerPositionZ(
      this.runupStartZ,
      true,
      delivery.preset.style === 'pace' ? 1.5 : 0.85,
    );
    this.hooks.onAutoCameraEvent?.('reset_field');
    this.emitUi();
  }

  playShot(shot: BattingShotType): void {
    // Always trigger the realistic batsman stroke animation immediately for responsiveness!
    this.hooks.triggerBatterShot(SHOT_TO_ANIM[shot]);

    if (this.phase !== 'ball_in_flight' || this.shotAttemptedThisBall) {
      return;
    }

    this.shotAttemptedThisBall = true;
    const strike = this.physics.evaluateBatStrike(shot);
    if (!strike || strike.grade === 'MISS') {
      this.lastTimingGrade = 'MISS';
      this.lastCallout = 'SWING & MISS!';
      this.lastCalloutKind = 'neutral';
      this.emitUi();
      return;
    }

    this.lastTimingGrade = strike.grade;
    this.sfx.playBatHit(strike.powerScalar);
    this.bounceRingMat.opacity = 0;

    // Visual impact flash at contact point
    this.impactFlash.position.copy(this.physics.position);
    this.impactFlashTimer = 0.22;
    this.impactFlashMat.opacity = 0.9;

    this.phase = 'ball_hit';
    this.phaseTimer = 0;
    this.shotPendingTimeout = 4.2;
    this.hooks.triggerFielderReaction();

    const powerText =
      strike.grade === 'PERFECT'
        ? `PERFECT · ${strike.exitSpeedKmh} KM/H`
        : `${strike.grade} · ${strike.exitSpeedKmh} KM/H`;
    this.lastCallout = shot === 'defensive' ? 'SOLID DEFENCE' : powerText;
    this.lastCalloutKind = strike.grade === 'PERFECT' ? 'good' : 'neutral';

    if (strike.grade === 'PERFECT' && shot !== 'defensive') {
      this.hooks.triggerCrowdReaction('cheer');
      this.hooks.onAutoCameraEvent?.('hit_track');
    }
    this.emitUi();
  }

  private resolveEvent(rec: BallEventRecord): void {
    this.phase = 'result';
    this.phaseTimer = 0;
    this.bounceRingMat.opacity = 0;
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

      if (u >= 0.72 && !this.releaseTriggered) {
        this.releaseTriggered = true;
        this.hooks.triggerBowlerAction(this.currentDelivery.preset.style);
      }
      if (u >= 1) {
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

    if (this.phase === 'ball_in_flight' || this.phase === 'ball_hit') {
      this.phaseTimer += dt;
      const events = this.physics.step(dt);

      this.ballHandle.group.position.copy(this.physics.position);
      this.ballHandle.group.rotateOnAxis(
        this.physics.spinAxis,
        this.physics.spinSpeedRad * Math.min(dt, 0.05),
      );
      this.pushTrailPoint(this.physics.position);

      if (events.bouncedPitch) {
        this.sfx.playBounce(true);
        this.bounceRingMat.opacity = 0;
      } else if (events.bouncedOutfield) {
        this.sfx.playBounce(false);
      }

      if (events.hitStumps) {
        this.sfx.playWicket();
        this.hooks.triggerStumpsShatter();
        this.hooks.triggerKeeperCatch();
        const rec = this.match.recordWicket('BOWLED!', this.currentDelivery?.isNoBall);
        this.resolveEvent(rec);
        return;
      }

      if (events.crossedBoundary) {
        this.ballHitToBoundary = true;
        const isSix = !this.physics.hasBouncedSinceHit;
        const rec = this.match.recordRuns(isSix ? 6 : 4, this.currentDelivery?.isNoBall);
        this.resolveEvent(rec);
        return;
      }

      if (this.phase === 'ball_in_flight' && events.passedCrease) {
        this.hooks.triggerKeeperCatch();
        const isWide =
          Math.abs(this.physics.position.x) > 0.88 && !this.currentDelivery?.isNoBall;
        const rec = this.currentDelivery?.isNoBall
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
          const runs = this.physics.estimateFieldedRuns();
          const rec = this.match.recordRuns(runs, this.currentDelivery?.isNoBall);
          this.resolveEvent(rec);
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
      // Keep ball softly hidden after 1.6s
      if (this.phaseTimer > 1.8 && this.ballHandle.group.visible) {
        this.ballHandle.group.visible = false;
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
      calloutText: this.lastCallout,
      calloutKind: this.lastCalloutKind,
      score: this.match.getSnapshot(),
      ballPos: this.physics.position.clone(),
      ballActive: this.isBallActive(),
      ballHitToBoundary: this.ballHitToBoundary,
    });
  }

  dispose(): void {
    this.sfx.dispose();
    this.ballHandle.dispose();
    this.trailLine.geometry.dispose();
    (this.trailLine.material as THREE.Material).dispose();
    this.bounceRing.geometry.dispose();
    this.bounceRingMat.dispose();
    this.impactFlash.geometry.dispose();
    this.impactFlashMat.dispose();
  }
}
