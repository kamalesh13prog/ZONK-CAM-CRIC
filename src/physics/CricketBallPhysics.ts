import * as THREE from 'three';
import { STADIUM_DIMS } from '@/stadium/constants';

export type BowlingStyle = 'pace' | 'spin';

export type DeliveryTypeId =
  | 'fast_seam'
  | 'good_length'
  | 'full_length'
  | 'short_ball'
  | 'outswinger'
  | 'inswinger'
  | 'yorker'
  | 'wide_yorker'
  | 'bouncer'
  | 'slower_ball'
  | 'off_spin'
  | 'leg_spin'
  | 'left_arm_orthodox'
  | 'left_arm_wrist_spin'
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
  good_length: {
    id: 'good_length',
    label: 'Good Length',
    style: 'pace',
    speedKmhMin: 136,
    speedKmhMax: 144,
    pitchTargetX: 0.22,
    pitchTargetZ: 3.1,
    swingAccelX: 0.9,
    dipAccelY: 0,
    bounceDeviationX: 1.0,
    bounceRestitution: 0.63,
    spinRpm: 860,
    seamTilt: 0.22,
  },
  full_length: {
    id: 'full_length',
    label: 'Full Length',
    style: 'pace',
    speedKmhMin: 134,
    speedKmhMax: 142,
    pitchTargetX: 0.16,
    pitchTargetZ: 5.8,
    swingAccelX: 1.4,
    dipAccelY: 0,
    bounceDeviationX: 0.4,
    bounceRestitution: 0.58,
    spinRpm: 900,
    seamTilt: 0.15,
  },
  short_ball: {
    id: 'short_ball',
    label: 'Short Ball',
    style: 'pace',
    speedKmhMin: 137,
    speedKmhMax: 145,
    pitchTargetX: 0.08,
    pitchTargetZ: -0.8,
    swingAccelX: 0.2,
    dipAccelY: 0,
    bounceDeviationX: 0.55,
    bounceRestitution: 0.7,
    spinRpm: 780,
    seamTilt: 0.12,
  },
  wide_yorker: {
    id: 'wide_yorker',
    label: 'Wide Yorker',
    style: 'pace',
    speedKmhMin: 135,
    speedKmhMax: 143,
    pitchTargetX: 0.62,
    pitchTargetZ: 8.2,
    swingAccelX: 0.45,
    dipAccelY: 0,
    bounceDeviationX: 0.12,
    bounceRestitution: 0.49,
    spinRpm: 940,
    seamTilt: 0.18,
  },
  slower_ball: {
    id: 'slower_ball',
    label: 'Slower Ball',
    style: 'pace',
    speedKmhMin: 108,
    speedKmhMax: 118,
    pitchTargetX: 0.18,
    pitchTargetZ: 3.9,
    swingAccelX: 0.55,
    dipAccelY: 1.4,
    bounceDeviationX: -1.1,
    bounceRestitution: 0.55,
    spinRpm: 1650,
    seamTilt: -0.35,
  },
  left_arm_orthodox: {
    id: 'left_arm_orthodox',
    label: 'Left-Arm Orthodox',
    style: 'spin',
    speedKmhMin: 83,
    speedKmhMax: 91,
    pitchTargetX: -0.25,
    pitchTargetZ: 4.8,
    swingAccelX: -0.3,
    dipAccelY: 1.7,
    bounceDeviationX: 3.1,
    bounceRestitution: 0.67,
    spinRpm: 2300,
    seamTilt: 0.58,
  },
  left_arm_wrist_spin: {
    id: 'left_arm_wrist_spin',
    label: 'Wrist Spin',
    style: 'spin',
    speedKmhMin: 80,
    speedKmhMax: 88,
    pitchTargetX: 0.4,
    pitchTargetZ: 5.0,
    swingAccelX: 0.45,
    dipAccelY: 2.0,
    bounceDeviationX: -3.5,
    bounceRestitution: 0.7,
    spinRpm: 2650,
    seamTilt: -0.68,
  },
};

export const PACE_DELIVERIES: DeliveryTypeId[] = [
  'fast_seam',
  'good_length',
  'full_length',
  'short_ball',
  'outswinger',
  'inswinger',
  'yorker',
  'wide_yorker',
  'bouncer',
  'slower_ball',
];

export const SPIN_DELIVERIES: DeliveryTypeId[] = [
  'off_spin',
  'leg_spin',
  'left_arm_orthodox',
  'left_arm_wrist_spin',
  'googly',
];

export type BattingShotType =
  | 'defensive'
  | 'leave'
  | 'duck'
  | 'straight_drive'
  | 'cover_drive'
  | 'on_drive'
  | 'pull_shot'
  | 'hook_shot'
  | 'cut_shot'
  | 'square_cut'
  | 'sweep'
  | 'reverse_sweep'
  | 'lofted_drive'
  | 'lofted_cover';

export type TimingGrade = 'PERFECT' | 'GOOD' | 'EARLY' | 'LATE' | 'MISS';
export type BatContactKind = 'CLEAN' | 'THICK_EDGE' | 'THIN_EDGE' | 'MISTIMED' | 'DEFENCE' | 'MISS';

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

  planDelivery(
    style: BowlingStyle,
    forcedId?: DeliveryTypeId,
    accuracyJitterScale = 1.0,
  ): ActiveDelivery {
    const pool = style === 'pace' ? PACE_DELIVERIES : SPIN_DELIVERIES;
    const id = forcedId ?? pool[Math.floor(Math.random() * pool.length)];
    const preset = DELIVERY_PRESETS[id];

    const speedKmh = THREE.MathUtils.lerp(preset.speedKmhMin, preset.speedKmhMax, Math.random());
    // Realistic front-foot overstep rate (pace ~1.0%, spin ~0.35%) instead of excessive random no-balls!
    const overstepRate = (style === 'pace' ? 0.01 : 0.0035) * Math.min(1.4, accuracyJitterScale);
    const overstepDist = Math.random() < overstepRate ? 0.08 + Math.random() * 0.14 : -Math.random() * 0.22;
    const releaseZ = BOWLER_RELEASE_Z + overstepDist;
    // Official MCC Law 21.5: front foot must have some part behind the popping crease
    const isNoBall = releaseZ > BOWLER_RELEASE_Z + 0.02;

    // Realistic stray wide rate (~1.8%) — never auto-wide on normal swing/spin deliveries!
    const isWideTarget = !isNoBall && Math.random() < 0.018 * Math.min(1.4, accuracyJitterScale);

    const releaseX = preset.style === 'pace' ? -0.44 : -0.32;
    const releaseY = preset.style === 'pace' ? 2.06 : 1.96;

    const jitterX = (Math.random() - 0.5) * 0.16 * accuracyJitterScale;
    const jitterZ = (Math.random() - 0.5) * 0.72 * accuracyJitterScale;
    const wideOffsetX = isWideTarget ? (Math.random() > 0.35 ? 1.12 : -0.96) : 0;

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

  /**
   * Rule-based MCC wide check evaluated as the ball passes the popping crease.
   * Respects batter handedness (off-side guideline wider than leg-side guideline),
   * and NEVER calls a wide if the ball hit the bat!
   */
  isDeliveryWide(isLeftHanded = false): boolean {
    if (this.wasHitByBat || !this.activeDelivery || this.activeDelivery.isNoBall) return false;
    const bx = this.position.x;
    // For Right-Handed batter: +X = off-side (wide line ~1.05m), -X = leg-side (wide line ~-0.68m)
    // Mirror cleanly for Left-Handed batter!
    if (!isLeftHanded) {
      return bx > 1.05 || bx < -0.68;
    }
    return bx < -1.05 || bx > 0.68;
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
    batterAttrs?: { power?: number; timing?: number; defense?: number },
  ): {
    grade: TimingGrade;
    contactKind: BatContactKind;
    exitSpeedKmh: number;
    powerScalar: number;
    isEdge: boolean;
    isLofted: boolean;
  } | null {
    if (this.wasHitByBat || this.isDead || !this.activeDelivery) return null;
    if (shot === 'leave' || shot === 'duck') {
      return { grade: 'MISS', contactKind: 'MISS', exitSpeedKmh: 0, powerScalar: 0, isEdge: false, isLofted: false };
    }

    const pwrMul = THREE.MathUtils.lerp(0.84, 1.18, ((batterAttrs?.power ?? 76) - 45) / 55);
    const timBonus = THREE.MathUtils.lerp(-0.08, 0.14, ((batterAttrs?.timing ?? 76) - 50) / 50);

    // Distance along pitch to ideal impact plane (spatial contact zone)
    const idealImpactZ =
      shot === 'pull_shot' || shot === 'hook_shot' || shot === 'cut_shot' || shot === 'square_cut'
        ? 8.15
        : shot === 'sweep' || shot === 'reverse_sweep'
          ? 7.95
          : 7.8;
    const deltaZ = this.position.z - idealImpactZ;

    // Spatial reach check — pressing a button way too early/late genuinely misses!
    if (deltaZ < -2.15 || deltaZ > 1.55) {
      return { grade: 'MISS', contactKind: 'MISS', exitSpeedKmh: 0, powerScalar: 0, isEdge: false, isLofted: false };
    }

    const horizOffset = Math.abs(this.position.x + 0.12);
    if (horizOffset > 1.14) {
      return { grade: 'MISS', contactKind: 'MISS', exitSpeedKmh: 0, powerScalar: 0, isEdge: false, isLofted: false };
    }

    const absDelta = Math.abs(deltaZ);
    const sweetHalf = Math.max(0.32, 0.44 + timBonus);
    const goodHalf = Math.max(0.7, 0.88 + timBonus);
    let grade: TimingGrade;
    let powerScalar: number;
    let contactKind: BatContactKind = 'CLEAN';
    let isEdge = false;

    if (absDelta <= sweetHalf && horizOffset <= 0.88) {
      grade = 'PERFECT';
      powerScalar = 1.0 * pwrMul;
      contactKind = 'CLEAN';
    } else if (absDelta <= goodHalf) {
      grade = 'GOOD';
      powerScalar = 0.78 * pwrMul;
      if (horizOffset > 0.78 && Math.random() < 0.28) {
        contactKind = 'THICK_EDGE';
        isEdge = true;
      }
    } else if (deltaZ < 0) {
      grade = 'EARLY';
      powerScalar = 0.44 * pwrMul;
      contactKind = Math.random() < 0.4 ? 'THICK_EDGE' : 'MISTIMED';
      isEdge = contactKind === 'THICK_EDGE';
    } else {
      grade = 'LATE';
      powerScalar = 0.39 * pwrMul;
      contactKind = Math.random() < 0.48 ? 'THIN_EDGE' : 'MISTIMED';
      isEdge = contactKind === 'THIN_EDGE';
    }

    // Defensive block
    if (shot === 'defensive') {
      const defFactor = THREE.MathUtils.lerp(1.3, 0.65, ((batterAttrs?.defense ?? 75) - 50) / 50);
      if (contactKind === 'THIN_EDGE' && Math.random() < 0.32 * defFactor) {
        this.velocity.set(1.6 + Math.random() * 2.2, 2.2 + Math.random() * 1.4, 2.4 + Math.random() * 2.2);
        this.wasHitByBat = true;
        this.hasBouncedSinceHit = false;
        return { grade: 'LATE', contactKind: 'THIN_EDGE', exitSpeedKmh: 18, powerScalar: 0.22, isEdge: true, isLofted: true };
      }
      this.velocity.set((Math.random() - 0.5) * 2.0, 1.3 + Math.random() * 0.9, -(2.6 + Math.random() * 1.6));
      this.wasHitByBat = true;
      this.hasBouncedSinceHit = false;
      return {
        grade: grade === 'EARLY' || grade === 'LATE' ? 'GOOD' : grade,
        contactKind: 'DEFENCE',
        exitSpeedKmh: 16,
        powerScalar: 0.25,
        isEdge: false,
        isLofted: false,
      };
    }

    // Thin edge behind toward slips/keeper!
    if (contactKind === 'THIN_EDGE') {
      this.velocity.set(2.4 + Math.random() * 5.2, 1.8 + Math.random() * 2.4, 6.2 + Math.random() * 6.5);
      this.wasHitByBat = true;
      this.hasBouncedSinceHit = false;
      return {
        grade,
        contactKind,
        exitSpeedKmh: Math.round(this.velocity.length() * 3.6),
        powerScalar: 0.28,
        isEdge: true,
        isLofted: true,
      };
    }

    const baseSpeedByShot: Record<Exclude<BattingShotType, 'defensive' | 'leave' | 'duck'>, number> = {
      straight_drive: 32.0,
      cover_drive: 31.2,
      on_drive: 30.8,
      pull_shot: 34.2,
      hook_shot: 33.4,
      cut_shot: 29.4,
      square_cut: 29.8,
      sweep: 28.0,
      reverse_sweep: 27.2,
      lofted_drive: 35.8,
      lofted_cover: 35.0,
    };
    const loftByShot: Record<Exclude<BattingShotType, 'defensive' | 'leave' | 'duck'>, [number, number]> = {
      straight_drive: [4.8, 13.8],
      cover_drive: [3.4, 10.6],
      on_drive: [3.6, 10.8],
      pull_shot: [8.0, 16.0],
      hook_shot: [9.5, 17.0],
      cut_shot: [2.8, 7.8],
      square_cut: [2.4, 6.2],
      sweep: [2.8, 9.5],
      reverse_sweep: [3.5, 10.2],
      lofted_drive: [11.2, 18.0],
      lofted_cover: [10.6, 17.2],
    };
    const azimuthByShot: Record<Exclude<BattingShotType, 'defensive' | 'leave' | 'duck'>, [number, number]> = {
      straight_drive: [-0.22, 0.22],
      cover_drive: [0.46, 0.92],
      on_drive: [-0.72, -0.25],
      pull_shot: [-1.18, -0.58],
      hook_shot: [-1.62, -1.05],
      cut_shot: [1.08, 1.56],
      square_cut: [1.42, 1.85],
      sweep: [-1.45, -0.82],
      reverse_sweep: [0.95, 1.52],
      lofted_drive: [-0.36, 0.36],
      lofted_cover: [0.45, 0.96],
    };

    const [azMin, azMax] = azimuthByShot[shot];
    const jitter = grade === 'EARLY' ? -0.2 : grade === 'LATE' ? 0.24 : 0;
    const azimuth = THREE.MathUtils.lerp(azMin, azMax, Math.random()) + jitter;

    const clampedPower = Math.min(1.2, Math.max(0.32, powerScalar));
    const speed = baseSpeedByShot[shot] * THREE.MathUtils.lerp(0.54, 1.12, Math.min(1, clampedPower));
    const [vyMin, vyMax] = loftByShot[shot];
    const liftFactor =
      grade === 'PERFECT'
        ? 0.68 + Math.random() * 0.36
        : grade === 'GOOD'
          ? 0.22 + Math.random() * 0.42
          : 0.1 + Math.random() * 0.26;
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
      contactKind,
      exitSpeedKmh: Math.round(Math.hypot(vx, vy, vz) * 3.6),
      powerScalar: clampedPower,
      isEdge,
      isLofted: vy >= 7.2 || shot === 'lofted_drive' || shot === 'hook_shot',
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
