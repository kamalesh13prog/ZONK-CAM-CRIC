import * as THREE from 'three';
import { STADIUM_DIMS } from '@/stadium/constants';

export type BowlingStyle = 'pace' | 'spin';

export type DeliveryTypeId =
  | 'fast_seam'
  | 'outswinger'
  | 'inswinger'
  | 'yorker'
  | 'bouncer'
  | 'off_spin'
  | 'leg_spin'
  | 'googly';

export interface DeliveryPreset {
  id: DeliveryTypeId;
  label: string;
  style: BowlingStyle;
  speedKmhMin: number;
  speedKmhMax: number;
  /** Target pitch bounce X offset (meters from middle stump line; +X = off-side, -X = leg-side) */
  pitchTargetX: number;
  /** Target pitch bounce Z position (meters; stumps are at +10.06, full = 4..6, good = 1..4, short = -3..0) */
  pitchTargetZ: number;
  /** In-air Magnus swing acceleration (m/s^2, +X = curves toward off-side) */
  swingAccelX: number;
  /** Spin dip acceleration added to gravity before bounce (m/s^2) */
  dipAccelY: number;
  /** Lateral velocity kick after bounce (m/s, +X = turns toward off-side) */
  bounceDeviationX: number;
  /** Vertical restitution multiplier on pitch bounce */
  bounceRestitution: number;
  /** Spin RPM for visual ball rotation */
  spinRpm: number;
  /** Seam tilt angle (rad) */
  seamTilt: number;
}

export const DELIVERY_PRESETS: Record<DeliveryTypeId, DeliveryPreset> = {
  fast_seam: {
    id: 'fast_seam',
    label: 'Fast Seam',
    style: 'pace',
    speedKmhMin: 141,
    speedKmhMax: 148,
    pitchTargetX: 0.14,
    pitchTargetZ: 2.6,
    swingAccelX: 0.25,
    dipAccelY: 0,
    bounceDeviationX: 0.85,
    bounceRestitution: 0.64,
    spinRpm: 800,
    seamTilt: 0.18,
  },
  outswinger: {
    id: 'outswinger',
    label: 'Outswinger',
    style: 'pace',
    speedKmhMin: 133,
    speedKmhMax: 140,
    pitchTargetX: 0.06,
    pitchTargetZ: 4.1,
    swingAccelX: 3.1,
    dipAccelY: 0,
    bounceDeviationX: 0.5,
    bounceRestitution: 0.6,
    spinRpm: 920,
    seamTilt: 0.34,
  },
  inswinger: {
    id: 'inswinger',
    label: 'Inswinger',
    style: 'pace',
    speedKmhMin: 135,
    speedKmhMax: 142,
    pitchTargetX: 0.32,
    pitchTargetZ: 4.4,
    swingAccelX: -3.2,
    dipAccelY: 0,
    bounceDeviationX: -0.45,
    bounceRestitution: 0.6,
    spinRpm: 920,
    seamTilt: -0.34,
  },
  yorker: {
    id: 'yorker',
    label: 'Yorker',
    style: 'pace',
    speedKmhMin: 139,
    speedKmhMax: 146,
    pitchTargetX: 0.02,
    pitchTargetZ: 8.35,
    swingAccelX: -1.1,
    dipAccelY: 0,
    bounceDeviationX: 0.15,
    bounceRestitution: 0.5,
    spinRpm: 1000,
    seamTilt: -0.1,
  },
  bouncer: {
    id: 'bouncer',
    label: 'Bouncer',
    style: 'pace',
    speedKmhMin: 142,
    speedKmhMax: 149,
    pitchTargetX: 0.04,
    pitchTargetZ: -2.2,
    swingAccelX: 0.15,
    dipAccelY: 0,
    bounceDeviationX: 0.4,
    bounceRestitution: 0.72,
    spinRpm: 760,
    seamTilt: 0.08,
  },
  off_spin: {
    id: 'off_spin',
    label: 'Off-Spin',
    style: 'spin',
    speedKmhMin: 82,
    speedKmhMax: 90,
    pitchTargetX: 0.52,
    pitchTargetZ: 4.9,
    swingAccelX: 0.4,
    dipAccelY: 1.8,
    bounceDeviationX: -3.4,
    bounceRestitution: 0.68,
    spinRpm: 2450,
    seamTilt: -0.65,
  },
  leg_spin: {
    id: 'leg_spin',
    label: 'Leg-Spin',
    style: 'spin',
    speedKmhMin: 79,
    speedKmhMax: 86,
    pitchTargetX: -0.38,
    pitchTargetZ: 5.1,
    swingAccelX: -0.5,
    dipAccelY: 2.1,
    bounceDeviationX: 3.8,
    bounceRestitution: 0.7,
    spinRpm: 2700,
    seamTilt: 0.72,
  },
  googly: {
    id: 'googly',
    label: 'Googly',
    style: 'spin',
    speedKmhMin: 84,
    speedKmhMax: 92,
    pitchTargetX: 0.44,
    pitchTargetZ: 5.2,
    swingAccelX: 0.35,
    dipAccelY: 1.9,
    bounceDeviationX: -3.1,
    bounceRestitution: 0.69,
    spinRpm: 2550,
    seamTilt: -0.55,
  },
};

export const PACE_DELIVERIES: DeliveryTypeId[] = [
  'fast_seam',
  'outswinger',
  'inswinger',
  'yorker',
  'bouncer',
];

export const SPIN_DELIVERIES: DeliveryTypeId[] = ['off_spin', 'leg_spin', 'googly'];

export type BattingShotType =
  | 'defensive'
  | 'straight_drive'
  | 'cover_drive'
  | 'pull_shot'
  | 'cut_shot';

export type TimingGrade = 'PERFECT' | 'GOOD' | 'EARLY' | 'LATE' | 'MISS';

export interface ActiveDelivery {
  preset: DeliveryPreset;
  speedKmh: number;
  releasePos: THREE.Vector3;
  bounceTarget: THREE.Vector3;
  isNoBall: boolean;
  isWideTarget: boolean;
}

export interface BallSimulationEvents {
  bouncedPitch: boolean;
  bouncedOutfield: boolean;
  hitStumps: boolean;
  crossedBoundary: boolean;
  passedCrease: boolean;
}

export const BALL_RADIUS = 0.0365;
export const PITCH_SURFACE_Y = 0.055;
export const STRIKER_STUMPS_Z = STADIUM_DIMS.pitchLength * 0.5; // +10.06
export const BOWLER_RELEASE_Z = -STADIUM_DIMS.pitchLength * 0.5 + 0.1; // -9.96
export const BATTING_CREASE_Z = 8.85;
export const BOUNDARY_RX = STADIUM_DIMS.fieldRadiusX - STADIUM_DIMS.boundaryInset;
export const BOUNDARY_RZ = STADIUM_DIMS.fieldRadiusZ - STADIUM_DIMS.boundaryInset;

const GRAVITY = 9.81;

/**
 * Real-time 3D cricket ball physics solver (sub-stepped internally at ~240 Hz
 * for accurate bounce, stump, and boundary detection even on lower frame rates).
 */
export class CricketBallPhysics {
  readonly position = new THREE.Vector3(0, 1.9, BOWLER_RELEASE_Z);
  readonly velocity = new THREE.Vector3(0, 0, 0);
  readonly spinAxis = new THREE.Vector3(1, 0, 0);
  spinSpeedRad = 0;

  hasBouncedSinceRelease = false;
  hasBouncedSinceHit = false;
  wasHitByBat = false;
  isDead = false;
  activeDelivery: ActiveDelivery | null = null;

  private readonly tmpPrev = new THREE.Vector3();

  planDelivery(style: BowlingStyle, forcedId?: DeliveryTypeId): ActiveDelivery {
    const pool = style === 'pace' ? PACE_DELIVERIES : SPIN_DELIVERIES;
    const id = forcedId ?? pool[Math.floor(Math.random() * pool.length)];
    const preset = DELIVERY_PRESETS[id];

    const speedKmh = THREE.MathUtils.lerp(preset.speedKmhMin, preset.speedKmhMax, Math.random());
    const isNoBall = Math.random() < 0.055;
    const isWideTarget = !isNoBall && Math.random() < 0.07;

    const releaseX = preset.style === 'pace' ? -0.46 : -0.34;
    const releaseY = preset.style === 'pace' ? 2.06 : 1.96;
    const releaseZ = isNoBall ? BOWLER_RELEASE_Z + 0.55 : BOWLER_RELEASE_Z;

    const jitterX = (Math.random() - 0.5) * 0.22;
    const jitterZ = (Math.random() - 0.5) * 0.9;
    const wideOffsetX = isWideTarget ? (Math.random() > 0.5 ? 1.05 : -1.05) : 0;

    return {
      preset,
      speedKmh,
      releasePos: new THREE.Vector3(releaseX, releaseY, releaseZ),
      bounceTarget: new THREE.Vector3(
        preset.pitchTargetX + jitterX + wideOffsetX,
        PITCH_SURFACE_Y + BALL_RADIUS,
        THREE.MathUtils.clamp(preset.pitchTargetZ + jitterZ, -3.5, 8.8),
      ),
      isNoBall,
      isWideTarget,
    };
  }

  releaseBall(delivery: ActiveDelivery): void {
    this.activeDelivery = delivery;
    this.position.copy(delivery.releasePos);
    this.hasBouncedSinceRelease = false;
    this.hasBouncedSinceHit = false;
    this.wasHitByBat = false;
    this.isDead = false;

    const speedMs = delivery.speedKmh / 3.6;
    const dz = delivery.bounceTarget.z - delivery.releasePos.z;
    const dx = delivery.bounceTarget.x - delivery.releasePos.x;
    const horizDist = Math.hypot(dx, dz);
    const flightTime = Math.max(0.22, horizDist / (speedMs * 0.96));

    // Compensate for in-air swing and gravity/dip so ball pitches faithfully at bounceTarget!
    const effGravity = GRAVITY + delivery.preset.dipAccelY;
    const vy =
      (delivery.bounceTarget.y - delivery.releasePos.y + 0.5 * effGravity * flightTime * flightTime) /
      flightTime;
    const vx = (dx - 0.5 * delivery.preset.swingAccelX * flightTime * flightTime) / flightTime;
    const vz = dz / flightTime;

    this.velocity.set(vx, vy, vz);
    this.spinAxis.set(
      Math.cos(delivery.preset.seamTilt),
      Math.sin(delivery.preset.seamTilt) * 0.65,
      Math.sin(delivery.preset.seamTilt) * 0.45,
    ).normalize();
    this.spinSpeedRad = (delivery.preset.spinRpm * Math.PI * 2) / 60;
  }

  /**
   * Computes timing quality and realistic 3D shot velocity when the batsman swings.
   * Returns null if the ball is too far away from the hitting zone to strike.
   */
  evaluateBatStrike(
    shot: BattingShotType,
  ): { grade: TimingGrade; exitSpeedKmh: number; powerScalar: number } | null {
    if (this.wasHitByBat || this.isDead || !this.activeDelivery) return null;

    // Distance along pitch to ideal impact plane (slightly ahead of popping crease)
    const idealImpactZ = shot === 'pull_shot' || shot === 'cut_shot' ? 8.1 : 7.8;
    const deltaZ = this.position.z - idealImpactZ;

    // Allow realistic swing window across ~3.2m of approach
    if (deltaZ < -2.35 || deltaZ > 1.7) {
      return { grade: 'MISS', exitSpeedKmh: 0, powerScalar: 0 };
    }

    // Wide balls far off the body are harder to middle
    const horizOffset = Math.abs(this.position.x + 0.12);
    if (horizOffset > 1.18) {
      return { grade: 'MISS', exitSpeedKmh: 0, powerScalar: 0 };
    }

    const absDelta = Math.abs(deltaZ);
    let grade: TimingGrade;
    let powerScalar: number;

    if (absDelta <= 0.42 && horizOffset <= 0.92) {
      grade = 'PERFECT';
      powerScalar = 1.0;
    } else if (absDelta <= 0.88) {
      grade = 'GOOD';
      powerScalar = 0.78;
    } else if (deltaZ < 0) {
      grade = 'EARLY';
      powerScalar = 0.46;
    } else {
      grade = 'LATE';
      powerScalar = 0.42;
    }

    // Slightly penalize extreme height mismatch for ground drives vs pull/cut
    if (shot === 'defensive') {
      this.velocity.set(
        (Math.random() - 0.5) * 2.2,
        1.4 + Math.random() * 1.1,
        -(2.8 + Math.random() * 1.8),
      );
      this.wasHitByBat = true;
      this.hasBouncedSinceHit = false;
      return { grade: grade === 'EARLY' || grade === 'LATE' ? 'GOOD' : grade, exitSpeedKmh: 16, powerScalar: 0.25 };
    }

    const baseSpeedByShot: Record<Exclude<BattingShotType, 'defensive'>, number> = {
      straight_drive: 32.5,
      cover_drive: 31.5,
      pull_shot: 34.5,
      cut_shot: 29.5,
    };
    const loftByShot: Record<Exclude<BattingShotType, 'defensive'>, [number, number]> = {
      straight_drive: [5.4, 14.5],
      cover_drive: [3.8, 11.2],
      pull_shot: [8.4, 16.5],
      cut_shot: [3.0, 8.2],
    };
    // Angles in stadium space: -Z is straight back down the pitch toward bowler/pavilion, +X is off-side/cover, -X is leg-side/mid-wicket
    const azimuthByShot: Record<Exclude<BattingShotType, 'defensive'>, [number, number]> = {
      straight_drive: [-0.22, 0.22],
      cover_drive: [0.46, 0.92],
      pull_shot: [-1.18, -0.58],
      cut_shot: [1.08, 1.56],
    };

    const [azMin, azMax] = azimuthByShot[shot];
    const jitter = grade === 'EARLY' ? -0.18 : grade === 'LATE' ? 0.22 : 0;
    const azimuth = THREE.MathUtils.lerp(azMin, azMax, Math.random()) + jitter;

    const speed = baseSpeedByShot[shot] * THREE.MathUtils.lerp(0.56, 1.12, powerScalar);
    const [vyMin, vyMax] = loftByShot[shot];
    // Perfect timing unlocks clearing the boundary rope for a Six!
    const liftFactor =
      grade === 'PERFECT'
        ? 0.72 + Math.random() * 0.36
        : grade === 'GOOD'
          ? 0.25 + Math.random() * 0.42
          : 0.12 + Math.random() * 0.22;
    const vy = THREE.MathUtils.lerp(vyMin, vyMax, liftFactor);

    const vx = Math.sin(azimuth) * speed;
    const vz = -Math.cos(azimuth) * speed;

    this.velocity.set(vx, vy, vz);
    this.wasHitByBat = true;
    this.hasBouncedSinceHit = false;
    this.spinSpeedRad = 18;
    this.spinAxis.set(-vz, 0, vx).normalize();

    return {
      grade,
      exitSpeedKmh: Math.round(Math.hypot(vx, vy, vz) * 3.6),
      powerScalar,
    };
  }

  /** Advance ball physics using fixed small sub-steps for accurate bounce/wicket collisions. */
  step(dt: number): BallSimulationEvents {
    const events: BallSimulationEvents = {
      bouncedPitch: false,
      bouncedOutfield: false,
      hitStumps: false,
      crossedBoundary: false,
      passedCrease: false,
    };
    if (this.isDead || dt <= 0) return events;

    const subSteps = Math.max(1, Math.ceil(dt / (1 / 240)));
    const subDt = dt / subSteps;

    for (let i = 0; i < subSteps; i++) {
      this.tmpPrev.copy(this.position);

      // Forces: gravity + optional pre-bounce swing & spin dip + realistic quadratic air drag
      const dragCoeff = this.wasHitByBat ? 0.0042 : 0.0065;
      const speed = this.velocity.length();
      this.velocity.x += -dragCoeff * speed * this.velocity.x * subDt;
      this.velocity.y += (-GRAVITY - dragCoeff * speed * this.velocity.y) * subDt;
      this.velocity.z += -dragCoeff * speed * this.velocity.z * subDt;

      if (!this.wasHitByBat && !this.hasBouncedSinceRelease && this.activeDelivery) {
        this.velocity.x += this.activeDelivery.preset.swingAccelX * subDt;
        this.velocity.y -= this.activeDelivery.preset.dipAccelY * subDt;
      }

      this.position.addScaledVector(this.velocity, subDt);

      // Ground bounce (pitch strip vs lush outfield grass)
      const onPitch =
        Math.abs(this.position.x) <= STADIUM_DIMS.pitchWidth * 0.55 &&
        Math.abs(this.position.z) <= STADIUM_DIMS.pitchLength * 0.5 + STADIUM_DIMS.pitchStripPaddingZ;
      const groundY = (onPitch ? PITCH_SURFACE_Y : 0.0) + BALL_RADIUS;

      if (this.position.y <= groundY && this.velocity.y < 0) {
        this.position.y = groundY;
        const restitution =
          !this.wasHitByBat && this.activeDelivery && onPitch
            ? this.activeDelivery.preset.bounceRestitution
            : onPitch
              ? 0.52
              : 0.44;
        this.velocity.y = -this.velocity.y * restitution;

        if (Math.abs(this.velocity.y) < 0.35) {
          this.velocity.y = 0;
        }

        if (!this.wasHitByBat && !this.hasBouncedSinceRelease && onPitch && this.activeDelivery) {
          this.hasBouncedSinceRelease = true;
          events.bouncedPitch = true;
          // Apply realistic seam movement / spin turn off the pitch!
          this.velocity.x += this.activeDelivery.preset.bounceDeviationX;
          this.velocity.z *= this.activeDelivery.preset.style === 'spin' ? 0.88 : 0.94;
        } else {
          if (this.wasHitByBat && !this.hasBouncedSinceHit) {
            this.hasBouncedSinceHit = true;
          }
          if (Math.abs(this.velocity.y) > 0.7) {
            events.bouncedOutfield = true;
          }
          // Outfield grass rolling friction (fast international outfield)
          const grassDrag = onPitch ? 0.96 : 0.94;
          this.velocity.x *= grassDrag;
          this.velocity.z *= grassDrag;
        }
      }

      // Rolling drag when skimming the grass
      if (this.position.y <= groundY + 0.015 && this.velocity.y === 0) {
        const rollFriction = onPitch ? 0.45 : 0.65;
        const decay = Math.max(0, 1 - rollFriction * subDt);
        this.velocity.x *= decay;
        this.velocity.z *= decay;
      }

      // Striker stumps collision (BOWLED!)
      if (
        !this.wasHitByBat &&
        this.tmpPrev.z < STRIKER_STUMPS_Z &&
        this.position.z >= STRIKER_STUMPS_Z
      ) {
        const frac =
          (STRIKER_STUMPS_Z - this.tmpPrev.z) /
          Math.max(1e-5, this.position.z - this.tmpPrev.z);
        const ix = THREE.MathUtils.lerp(this.tmpPrev.x, this.position.x, frac);
        const iy = THREE.MathUtils.lerp(this.tmpPrev.y, this.position.y, frac);
        const hitWidth = STADIUM_DIMS.stumpSpacing + 0.045;
        const hitHeight = STADIUM_DIMS.stumpHeight + 0.035;
        if (Math.abs(ix) <= hitWidth && iy >= PITCH_SURFACE_Y && iy <= PITCH_SURFACE_Y + hitHeight) {
          events.hitStumps = true;
          this.velocity.multiplyScalar(0.32);
          this.velocity.x += (ix >= 0 ? 1 : -1) * 1.8;
          this.velocity.y = 2.4;
          this.isDead = true;
          break;
        }
      }

      // Passed batting crease (for wide / dot ball resolution)
      if (
        !this.wasHitByBat &&
        this.tmpPrev.z < BATTING_CREASE_Z + 1.5 &&
        this.position.z >= BATTING_CREASE_Z + 1.5
      ) {
        events.passedCrease = true;
      }

      // Boundary cushion oval detection (4 or 6!)
      if (this.wasHitByBat) {
        const normDistSq =
          (this.position.x / BOUNDARY_RX) ** 2 + (this.position.z / BOUNDARY_RZ) ** 2;
        if (normDistSq >= 1.0) {
          events.crossedBoundary = true;
          this.isDead = true;
          break;
        }
      }
    }

    return events;
  }

  /** Estimate runs from a stopped ball inside the oval based on hit distance from the pitch center. */
  estimateFieldedRuns(): number {
    const dist = Math.hypot(this.position.x, this.position.z - BATTING_CREASE_Z);
    if (dist < 11) return 0;
    if (dist < 28) return 1;
    if (dist < 46) return 2;
    return 3;
  }

  isStopped(): boolean {
    return (
      this.isDead ||
      (this.wasHitByBat &&
        this.position.y <= BALL_RADIUS + 0.08 &&
        Math.hypot(this.velocity.x, this.velocity.z) < 0.75)
    );
  }
}
