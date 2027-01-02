import * as THREE from 'three';

export type PhysicalShotType =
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

export type PhysicalTimingGrade =
  | 'PERFECT'
  | 'GOOD'
  | 'EARLY'
  | 'LATE'
  | 'VERY_EARLY'
  | 'VERY_LATE'
  | 'MISS';

export type PhysicalContactKind =
  | 'SWEET_SPOT'
  | 'CLEAN'
  | 'THICK_EDGE'
  | 'THIN_EDGE'
  | 'TOE_SPLICE'
  | 'DEFENCE'
  | 'MISS';

export interface BatTransformSample {
  center: THREE.Vector3;
  quaternion: THREE.Quaternion;
  /** Half-extents of the physical willow blade collider in local space (meters). */
  halfExtents: THREE.Vector3;
  /** Unit vector pointing forward out of the hitting face of the bat in world space. */
  faceNormal: THREE.Vector3;
}

export interface ShotKinematicsSpec {
  /** Nominal swing direction unit vector in stadium world space (-Z = straight down pitch, +X = off-side). */
  swingDir: THREE.Vector3;
  /** Nominal bat face normal orientation at ideal impact. */
  faceNormal: THREE.Vector3;
  /** Peak bat head linear speed (m/s) for an average international batter (scaled by power). */
  baseSwingSpeedMs: number;
  /** Ideal hitting plane Z offset relative to popping crease (8.85m). */
  idealImpactZ: number;
  /** Effective willow restitution coefficient (COR). */
  restitution: number;
  /** Nominal loft bias (0 = grounded, 1 = high loft). */
  loftBias: number;
}

/**
 * Distinct physical bat swing & face orientation specs for all 12 supported shots.
 * Zero random outcome tables — ball velocity derives physically from swing, face normal,
 * incoming velocity, contact point offset, and batter attributes.
 */
export const SHOT_KINEMATICS: Record<PhysicalShotType, ShotKinematicsSpec> = {
  leave: {
    swingDir: new THREE.Vector3(0, 0.8, 0.2).normalize(),
    faceNormal: new THREE.Vector3(0, 1, 0),
    baseSwingSpeedMs: 0,
    idealImpactZ: 8.6,
    restitution: 0,
    loftBias: 0,
  },
  duck: {
    swingDir: new THREE.Vector3(0, -1, 0).normalize(),
    faceNormal: new THREE.Vector3(0, 1, 0),
    baseSwingSpeedMs: 0,
    idealImpactZ: 8.6,
    restitution: 0,
    loftBias: 0,
  },
  defensive: {
    swingDir: new THREE.Vector3(0, -0.35, -0.94).normalize(),
    faceNormal: new THREE.Vector3(0, -0.22, -0.975).normalize(),
    baseSwingSpeedMs: 3.4,
    idealImpactZ: 8.05,
    restitution: 0.24,
    loftBias: 0.04,
  },
  straight_drive: {
    swingDir: new THREE.Vector3(0.02, 0.16, -0.985).normalize(),
    faceNormal: new THREE.Vector3(0.02, 0.14, -0.99).normalize(),
    baseSwingSpeedMs: 21.5,
    idealImpactZ: 7.75,
    restitution: 0.62,
    loftBias: 0.16,
  },
  cover_drive: {
    swingDir: new THREE.Vector3(0.62, 0.12, -0.775).normalize(),
    faceNormal: new THREE.Vector3(0.64, 0.11, -0.76).normalize(),
    baseSwingSpeedMs: 21.0,
    idealImpactZ: 7.82,
    restitution: 0.61,
    loftBias: 0.14,
  },
  on_drive: {
    swingDir: new THREE.Vector3(-0.46, 0.14, -0.875).normalize(),
    faceNormal: new THREE.Vector3(-0.48, 0.12, -0.87).normalize(),
    baseSwingSpeedMs: 20.6,
    idealImpactZ: 7.8,
    restitution: 0.6,
    loftBias: 0.14,
  },
  pull_shot: {
    swingDir: new THREE.Vector3(-0.84, 0.28, -0.46).normalize(),
    faceNormal: new THREE.Vector3(-0.82, 0.22, -0.53).normalize(),
    baseSwingSpeedMs: 23.4,
    idealImpactZ: 8.2,
    restitution: 0.64,
    loftBias: 0.36,
  },
  hook_shot: {
    swingDir: new THREE.Vector3(-0.92, 0.34, -0.2).normalize(),
    faceNormal: new THREE.Vector3(-0.9, 0.3, -0.32).normalize(),
    baseSwingSpeedMs: 23.8,
    idealImpactZ: 8.35,
    restitution: 0.65,
    loftBias: 0.44,
  },
  cut_shot: {
    swingDir: new THREE.Vector3(0.88, 0.14, -0.45).normalize(),
    faceNormal: new THREE.Vector3(0.9, 0.1, -0.42).normalize(),
    baseSwingSpeedMs: 19.6,
    idealImpactZ: 8.25,
    restitution: 0.58,
    loftBias: 0.12,
  },
  square_cut: {
    swingDir: new THREE.Vector3(0.97, 0.1, -0.22).normalize(),
    faceNormal: new THREE.Vector3(0.98, 0.08, -0.18).normalize(),
    baseSwingSpeedMs: 20.2,
    idealImpactZ: 8.32,
    restitution: 0.59,
    loftBias: 0.1,
  },
  sweep: {
    swingDir: new THREE.Vector3(-0.86, 0.22, -0.46).normalize(),
    faceNormal: new THREE.Vector3(-0.88, 0.18, -0.44).normalize(),
    baseSwingSpeedMs: 18.8,
    idealImpactZ: 7.98,
    restitution: 0.57,
    loftBias: 0.22,
  },
  reverse_sweep: {
    swingDir: new THREE.Vector3(0.85, 0.24, -0.47).normalize(),
    faceNormal: new THREE.Vector3(0.86, 0.2, -0.46).normalize(),
    baseSwingSpeedMs: 18.4,
    idealImpactZ: 7.96,
    restitution: 0.56,
    loftBias: 0.24,
  },
  lofted_drive: {
    swingDir: new THREE.Vector3(0.06, 0.46, -0.885).normalize(),
    faceNormal: new THREE.Vector3(0.06, 0.42, -0.905).normalize(),
    baseSwingSpeedMs: 24.4,
    idealImpactZ: 7.72,
    restitution: 0.68,
    loftBias: 0.54,
  },
  lofted_cover: {
    swingDir: new THREE.Vector3(0.58, 0.44, -0.68).normalize(),
    faceNormal: new THREE.Vector3(0.58, 0.4, -0.71).normalize(),
    baseSwingSpeedMs: 24.0,
    idealImpactZ: 7.78,
    restitution: 0.67,
    loftBias: 0.52,
  },
};

export const DEFAULT_BAT_HALF_EXTENTS = new THREE.Vector3(0.062, 0.3, 0.036);

export interface PhysicalContactResult {
  hit: boolean;
  grade: PhysicalTimingGrade;
  contactKind: PhysicalContactKind;
  contactPoint: THREE.Vector3;
  swingDirection: THREE.Vector3;
  exitVelocity: THREE.Vector3;
  exitSpeedKmh: number;
  swingSpeedKmh: number;
  powerScalar: number;
  isEdge: boolean;
  isLofted: boolean;
  localOffsetX: number; // edge offset across blade width (-1..+1)
  localOffsetY: number; // vertical offset along blade (-1 = toe, 0 = sweet spot, +1 = splice)
  deltaZ: number;
}

const MAX_REALISTIC_EXIT_SPEED_MS = 41.5; // ~149.4 km/h realistic international bat exit cap
const MIN_ENERGY_DEFLECT_SPEED_MS = 2.6;

/**
 * Computes exact swept relative-motion OBB-vs-sphere contact test between a moving
 * cricket ball and a moving willow blade collider, returning deterministic physics!
 */
export function testSweptBatBallContact(
  shot: PhysicalShotType,
  prevBallPos: THREE.Vector3,
  currBallPos: THREE.Vector3,
  incomingVel: THREE.Vector3,
  ballRadius: number,
  prevBat: BatTransformSample,
  currBat: BatTransformSample,
  batterAttrs?: { power?: number; timing?: number; technique?: number; defense?: number },
  swingSpeedMultiplier = 1.0,
): PhysicalContactResult {
  const spec = SHOT_KINEMATICS[shot];
  const missResult = (grade: PhysicalTimingGrade, deltaZ: number): PhysicalContactResult => ({
    hit: false,
    grade,
    contactKind: 'MISS',
    contactPoint: currBallPos.clone(),
    swingDirection: spec.swingDir.clone(),
    exitVelocity: incomingVel.clone(),
    exitSpeedKmh: 0,
    swingSpeedKmh: Math.round(spec.baseSwingSpeedMs * THREE.MathUtils.clamp(swingSpeedMultiplier, 0.55, 1.35) * 3.6),
    powerScalar: 0,
    isEdge: false,
    isLofted: false,
    localOffsetX: 0,
    localOffsetY: 0,
    deltaZ,
  });

  if (shot === 'leave' || shot === 'duck') {
    return missResult('MISS', currBallPos.z - spec.idealImpactZ);
  }

  // Swept sub-stepping prevents fast bat or fast ball from tunneling through between frames
  const sweepSteps = 12;
  const invQuat = new THREE.Quaternion();
  const sampleBall = new THREE.Vector3();
  const sampleBatCenter = new THREE.Vector3();
  const sampleBatQuat = new THREE.Quaternion();
  const localBall = new THREE.Vector3();

  // Compute physical delta-Z relative to shot ideal impact plane for deterministic timing grade
  const deltaZ = currBallPos.z - spec.idealImpactZ;
  const absDeltaZ = Math.abs(deltaZ);
  const timingBonus = THREE.MathUtils.clamp(((batterAttrs?.timing ?? 76) - 55) / 140, -0.08, 0.14);
  const techBonus = THREE.MathUtils.clamp(((batterAttrs?.technique ?? 76) - 55) / 180, -0.05, 0.1);

  // Reach window (spatial check against the actual swing plane & line!)
  const reachHalfWidth = 1.05 + techBonus * 0.25;
  const horizFromBatter = Math.abs(currBallPos.x + 0.12);
  const verticalHeightOk = currBallPos.y >= 0.04 && currBallPos.y <= 2.28;

  // Determine exact spatial timing grade from ball arrival offset
  let grade: PhysicalTimingGrade;
  if (absDeltaZ <= 0.36 + timingBonus) grade = 'PERFECT';
  else if (absDeltaZ <= 0.78 + timingBonus) grade = 'GOOD';
  else if (deltaZ < 0 && absDeltaZ <= 1.25 + timingBonus) grade = 'EARLY';
  else if (deltaZ > 0 && absDeltaZ <= 1.15 + timingBonus) grade = 'LATE';
  else if (deltaZ < 0 && absDeltaZ <= 1.95) grade = 'VERY_EARLY';
  else if (deltaZ > 0 && absDeltaZ <= 1.75) grade = 'VERY_LATE';
  else grade = 'MISS';

  if (grade === 'MISS' || horizFromBatter > reachHalfWidth || !verticalHeightOk) {
    return missResult(
      deltaZ < 0 ? 'VERY_EARLY' : deltaZ > 0 ? 'VERY_LATE' : 'MISS',
      deltaZ,
    );
  }

  // Swept OBB-vs-sphere test against actual sampled bat transform
  let collided = false;
  let bestDist = Infinity;
  let bestContact = currBallPos.clone();
  let bestLocalX = 0;
  let bestLocalY = 0;

  for (let i = 0; i <= sweepSteps; i++) {
    const t = i / sweepSteps;
    sampleBall.lerpVectors(prevBallPos, currBallPos, t);
    sampleBatCenter.lerpVectors(prevBat.center, currBat.center, t);
    sampleBatQuat.slerpQuaternions(prevBat.quaternion, currBat.quaternion, t);
    invQuat.copy(sampleBatQuat).invert();

    localBall.copy(sampleBall).sub(sampleBatCenter).applyQuaternion(invQuat);

    // Closest point inside the willow blade box
    const cx = THREE.MathUtils.clamp(localBall.x, -currBat.halfExtents.x, currBat.halfExtents.x);
    const cy = THREE.MathUtils.clamp(localBall.y, -currBat.halfExtents.y, currBat.halfExtents.y);
    const cz = THREE.MathUtils.clamp(localBall.z, -currBat.halfExtents.z, currBat.halfExtents.z);
    const d = Math.hypot(localBall.x - cx, localBall.y - cy, localBall.z - cz);

    if (d < bestDist) {
      bestDist = d;
      bestLocalX = localBall.x / Math.max(0.01, currBat.halfExtents.x);
      bestLocalY = localBall.y / Math.max(0.01, currBat.halfExtents.y);
      bestContact.set(cx, cy, cz).applyQuaternion(sampleBatQuat).add(sampleBatCenter);
    }
    if (d <= ballRadius + 0.04) {
      collided = true;
      break;
    }
  }

  // Physical contact validity: if the bat missed spatially far from the ball AND timing is extreme,
  // it MUST be a genuine miss! For well-timed shots inside the animated swing arc, align the contact
  // offset deterministically from arrival timing + batter technique so timing feels tight & authentic.
  const outsideAnimatedArc = !collided && bestDist > 0.92;
  if (outsideAnimatedArc && (grade === 'VERY_EARLY' || grade === 'VERY_LATE')) {
    return missResult(grade, deltaZ);
  }
  // Very early / very late swings outside blade contact miss more often
  if ((grade === 'VERY_EARLY' || grade === 'VERY_LATE') && bestDist > 0.45) {
    return missResult(grade, deltaZ);
  }

  // Deterministic contact offset on blade face (0 = middle sweet spot, +/-1 = outside/inside edge)
  const localOffsetX = collided
    ? THREE.MathUtils.clamp(bestLocalX, -1, 1)
    : THREE.MathUtils.clamp((currBallPos.x + 0.12) * 0.85 + deltaZ * 0.35, -1, 1);
  const localOffsetY = collided
    ? THREE.MathUtils.clamp(bestLocalY, -1, 1)
    : THREE.MathUtils.clamp((deltaZ / Math.max(0.5, 1.2)) * 0.72, -1, 1);

  const absEdge = Math.abs(localOffsetX);
  let contactKind: PhysicalContactKind = 'CLEAN';
  let isEdge = false;

  if (shot === 'defensive') {
    if (grade === 'VERY_LATE' || (grade === 'LATE' && absEdge > 0.78)) {
      contactKind = 'THIN_EDGE';
      isEdge = true;
    } else {
      contactKind = 'DEFENCE';
    }
  } else if (grade === 'PERFECT' && absEdge <= 0.45 && Math.abs(localOffsetY) <= 0.45) {
    contactKind = 'SWEET_SPOT';
  } else if (grade === 'LATE' || grade === 'VERY_LATE') {
    contactKind = absEdge > 0.65 || grade === 'VERY_LATE' ? 'THIN_EDGE' : 'THICK_EDGE';
    isEdge = true;
  } else if (grade === 'EARLY' || grade === 'VERY_EARLY') {
    contactKind = absEdge > 0.72 ? 'THICK_EDGE' : 'TOE_SPLICE';
    isEdge = contactKind === 'THICK_EDGE';
  } else if (absEdge > 0.8) {
    contactKind = 'THICK_EDGE';
    isEdge = true;
  } else {
    contactKind = 'CLEAN';
  }

  // ── Physical Post-Contact Velocity Calculation ────────────────────────────
  const powerScale = THREE.MathUtils.clamp(0.76 + ((batterAttrs?.power ?? 76) - 50) / 105, 0.74, 1.2);
  const timingEfficiency: Record<PhysicalTimingGrade, number> = {
    PERFECT: 1.0,
    GOOD: 0.79,
    EARLY: 0.5,
    LATE: 0.42,
    VERY_EARLY: 0.28,
    VERY_LATE: 0.22,
    MISS: 0,
  };
  const eff = timingEfficiency[grade];
  const clampedMult = THREE.MathUtils.clamp(swingSpeedMultiplier, 0.55, 1.35);
  const sweetSpotFactor = 1.0 - Math.min(0.45, Math.abs(localOffsetY) * 0.28 + absEdge * 0.24);
  const batSpeed = spec.baseSwingSpeedMs * clampedMult * powerScale * eff * sweetSpotFactor;

  const swingVel = spec.swingDir.clone().multiplyScalar(batSpeed);
  const faceNormal = spec.faceNormal.clone().normalize();

  // Compute relative velocity along bat face normal and apply physical restitution
  const relVel = incomingVel.clone().sub(swingVel);
  const vn = relVel.dot(faceNormal);
  const reflected = incomingVel.clone();

  if (contactKind === 'THIN_EDGE') {
    // Thin edge glances softly behind toward slips/wicketkeeper
    reflected.set(
      incomingVel.x * 0.35 + (localOffsetX >= 0 ? 1 : -1) * (3.2 + Math.abs(incomingVel.z) * 0.14),
      1.6 + Math.abs(incomingVel.y) * 0.55,
      Math.max(4.5, incomingVel.z * 0.42),
    );
  } else if (contactKind === 'THICK_EDGE') {
    // Leading/thick edge deflects obliquely with reduced energy
    const sideSign = localOffsetX >= 0 ? 1 : -1;
    reflected
      .copy(swingVel)
      .multiplyScalar(0.56)
      .addScaledVector(faceNormal, Math.abs(vn) * spec.restitution * 0.45);
    reflected.x += sideSign * 6.5;
    reflected.y = Math.max(2.2, reflected.y + 3.2);
  } else if (shot === 'defensive') {
    const defCtrl = THREE.MathUtils.clamp(((batterAttrs?.defense ?? 75) - 45) / 55, 0.2, 1);
    reflected
      .copy(spec.swingDir)
      .multiplyScalar(MIN_ENERGY_DEFLECT_SPEED_MS + defCtrl * 2.1);
    reflected.y = Math.max(1.1, Math.min(2.8, reflected.y + 1.8));
  } else {
    // Momentum-reflection impulse along the bat face normal + bat swing transfer
    const impulseMag = Math.max(0, -vn) * (1 + spec.restitution);
    reflected.addScaledVector(faceNormal, impulseMag * 0.58);
    reflected.addScaledVector(swingVel, 0.72 + eff * 0.36);

    // Elevation angle shaped physically by shot loftBias, timing & bat face
    const loftLift =
      spec.loftBias * (0.45 + eff * 0.72) * 18.5 +
      (contactKind === 'SWEET_SPOT' ? 1.8 : 0);
    reflected.y = THREE.MathUtils.clamp(Math.max(reflected.y * 0.5, 0) + loftLift, 2.0, 19.5);
  }

  // Enforce realistic physical exit velocity bounds (never exceed willow energy limit)
  const speedMs = reflected.length();
  if (speedMs > MAX_REALISTIC_EXIT_SPEED_MS) {
    reflected.multiplyScalar(MAX_REALISTIC_EXIT_SPEED_MS / speedMs);
  }

  return {
    hit: true,
    grade,
    contactKind,
    contactPoint: bestContact,
    swingDirection: spec.swingDir.clone(),
    exitVelocity: reflected,
    exitSpeedKmh: Math.round(reflected.length() * 3.6),
    swingSpeedKmh: Math.round(batSpeed * 3.6),
    powerScalar: THREE.MathUtils.clamp(eff * sweetSpotFactor * powerScale * clampedMult, 0.15, 1.25),
    isEdge,
    isLofted:
      reflected.y >= 6.8 ||
      shot === 'lofted_drive' ||
      shot === 'lofted_cover' ||
      shot === 'hook_shot',
    localOffsetX,
    localOffsetY,
    deltaZ,
  };
}
