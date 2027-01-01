import * as THREE from 'three';
import type { CricketAnimationState } from '@/assets/types';
import type { CanonicalBoneId } from '@/players/characterArchitecture';

type Vec3 = [number, number, number];

interface WorldIKKeyframe {
  time: number;
  /** World hip offset relative to rest hip [right, up, forward] (meters) */
  hipPos: Vec3;
  /** Pelvis/torso world orientation offsets (radians, right-hand XYZ) */
  hipYaw?: number;
  spineRot?: Vec3;
  chestRot?: Vec3;
  headLookWorld?: Vec3; // World target direction in model space to stare toward (e.g. bowler at +X)
  /** Exact foot target positions in model space (Y=0.124 is flat on turf!) */
  leftFoot?: Vec3;
  rightFoot?: Vec3;
  leftKneePole?: Vec3;
  rightKneePole?: Vec3;
  /** Two-handed bat grip targets (if present, BOTH hands lock mathematically onto the handle!) */
  batGripTop?: Vec3; // Left (top) hand target in model space
  batShaftDir?: Vec3; // Unit vector handle -> toe
  handSpacing?: number; // Default 0.085m between top and bottom glove centers
  leftElbowPole?: Vec3;
  rightElbowPole?: Vec3;
  /** Fallback direct hand targets (for non-batting states like idle, walk, catching, bowling) */
  leftHandTarget?: Vec3;
  rightHandTarget?: Vec3;
  /** Keep feet leveled upright */
  levelFeet?: boolean;
  /** Direct bone Euler fallback overrides */
  directBones?: Partial<Record<CanonicalBoneId, Vec3>>;
}

interface IKClipSpec {
  duration: number;
  keyframes: WorldIKKeyframe[];
}

// Reference model measurements from indian_cricket_player_rigged.glb (scaled to 1.82m):
//   Hips rest Y:   0.999m
//   LeftFoot rest:  [ 0.149, 0.124, -0.041]
//   RightFoot rest: [-0.149, 0.124, -0.041]
//   LeftShoulder:   [ 0.163, 1.473, -0.038]
//   RightShoulder:  [-0.163, 1.473, -0.038]
//   Arm reach max:  0.279 + 0.247 = 0.526m
//   Leg reach max:  0.449 + 0.435 = 0.884m
//
// In the stadium, striker has `rotY = +Math.PI * 0.58` (side-on right-handed stance):
//   Model +X (left side)   -> points toward incoming BOWLER (-Z in stadium!)
//   Model -X (right side)  -> points toward WICKETKEEPER (+Z in stadium!)
//   Model +Z (chest front) -> points toward OFF-SIDE / COVER (+X in stadium!)
//   So turning Head toward [+1, -0.08, 0.2] makes the eyes stare straight down the pitch at the bowler!

const REST_FOOT_Y = 0.124;

// Classic balanced right-handed pro batting stance (hands centered comfortably in front of
// right hip/thigh so BOTH arms stay inside natural 0.52m reach with zero over-extension!)
const STANCE_BASE: Omit<WorldIKKeyframe, 'time'> = {
  hipPos: [0.0, -0.095, 0.0],
  hipYaw: 0.0,
  spineRot: [0.28, 0.06, -0.03],
  chestRot: [0.16, 0.06, -0.03],
  headLookWorld: [1.0, -0.08, 0.24],
  // Shoulder-width balanced batting base planted firmly on the crease (Y=0.124!)
  leftFoot: [0.24, REST_FOOT_Y, 0.04],
  rightFoot: [-0.22, REST_FOOT_Y, -0.04],
  leftKneePole: [0.26, 0.55, 0.72],
  rightKneePole: [-0.24, 0.55, 0.72],
  // BOTH hands locked onto bat handle comfortably in front of lower waist!
  batGripTop: [0.06, 0.92, 0.31], // Left (top) hand closer to bowler & front thigh
  batShaftDir: [-0.22, -0.94, -0.18], // Angled slightly back/down toward keeper crease (toe ~0.08–0.14m!)
  handSpacing: 0.08,
  leftElbowPole: [0.68, 0.32, 0.52], // Classic high front elbow pointing toward bowler/cover
  rightElbowPole: [-0.62, -0.18, 0.34], // Relaxed bottom elbow tucked near right hip
  levelFeet: true,
};

function mergeKF(
  base: Omit<WorldIKKeyframe, 'time'>,
  time: number,
  overrides: Partial<WorldIKKeyframe> = {},
): WorldIKKeyframe {
  return { ...base, ...overrides, time };
}

const IK_CLIP_SPECS: Record<CricketAnimationState, IKClipSpec> = {
  idle: {
    duration: 3.0,
    keyframes: [
      {
        time: 0.0,
        hipPos: [0, 0, 0],
        spineRot: [0.03, 0, 0],
        chestRot: [0.02, 0, 0],
        leftFoot: [0.15, REST_FOOT_Y, -0.02],
        rightFoot: [-0.15, REST_FOOT_Y, -0.02],
        leftKneePole: [0.18, 0.5, 0.8],
        rightKneePole: [-0.18, 0.5, 0.8],
        leftHandTarget: [0.28, 0.98, 0.04],
        rightHandTarget: [-0.28, 0.98, 0.04],
        leftElbowPole: [0.85, 0.0, -0.2],
        rightElbowPole: [-0.85, 0.0, -0.2],
        levelFeet: true,
      },
      {
        time: 1.5,
        hipPos: [0, -0.014, 0.008],
        spineRot: [0.06, 0.02, 0],
        chestRot: [0.04, 0.02, 0],
        leftFoot: [0.15, REST_FOOT_Y, -0.02],
        rightFoot: [-0.15, REST_FOOT_Y, -0.02],
        leftKneePole: [0.18, 0.5, 0.8],
        rightKneePole: [-0.18, 0.5, 0.8],
        leftHandTarget: [0.27, 0.97, 0.08],
        rightHandTarget: [-0.27, 0.97, 0.08],
        leftElbowPole: [0.85, 0.0, -0.2],
        rightElbowPole: [-0.85, 0.0, -0.2],
        levelFeet: true,
      },
      {
        time: 3.0,
        hipPos: [0, 0, 0],
        spineRot: [0.03, 0, 0],
        chestRot: [0.02, 0, 0],
        leftFoot: [0.15, REST_FOOT_Y, -0.02],
        rightFoot: [-0.15, REST_FOOT_Y, -0.02],
        leftKneePole: [0.18, 0.5, 0.8],
        rightKneePole: [-0.18, 0.5, 0.8],
        leftHandTarget: [0.28, 0.98, 0.04],
        rightHandTarget: [-0.28, 0.98, 0.04],
        leftElbowPole: [0.85, 0.0, -0.2],
        rightElbowPole: [-0.85, 0.0, -0.2],
        levelFeet: true,
      },
    ],
  },

  batting: {
    duration: 2.2,
    keyframes: [
      mergeKF(STANCE_BASE, 0.0),
      mergeKF(STANCE_BASE, 0.65, {
        hipPos: [0.0, -0.108, 0.01],
        batGripTop: [0.06, 0.96, 0.32],
        batShaftDir: [-0.26, -0.92, -0.2],
      }),
      mergeKF(STANCE_BASE, 1.15, {
        hipPos: [0.0, -0.09, 0.0],
        batGripTop: [0.06, 0.89, 0.3],
        batShaftDir: [-0.2, -0.95, -0.16],
      }),
      mergeKF(STANCE_BASE, 1.7, {
        hipPos: [0.0, -0.104, 0.008],
        batGripTop: [0.06, 0.94, 0.31],
        batShaftDir: [-0.24, -0.93, -0.18],
      }),
      mergeKF(STANCE_BASE, 2.2),
    ],
  },

  batting_stance: {
    duration: 2.2,
    keyframes: [
      mergeKF(STANCE_BASE, 0.0),
      mergeKF(STANCE_BASE, 0.65, {
        hipPos: [0.0, -0.108, 0.01],
        batGripTop: [0.06, 0.96, 0.32],
        batShaftDir: [-0.26, -0.92, -0.2],
      }),
      mergeKF(STANCE_BASE, 1.15, {
        hipPos: [0.0, -0.09, 0.0],
        batGripTop: [0.06, 0.89, 0.3],
        batShaftDir: [-0.2, -0.95, -0.16],
      }),
      mergeKF(STANCE_BASE, 1.7, {
        hipPos: [0.0, -0.104, 0.008],
        batGripTop: [0.06, 0.94, 0.31],
        batShaftDir: [-0.24, -0.93, -0.18],
      }),
      mergeKF(STANCE_BASE, 2.2),
    ],
  },

  ready_position: {
    duration: 1.5,
    keyframes: [
      mergeKF(STANCE_BASE, 0.0, {
        hipPos: [-0.03, -0.105, 0.02],
        spineRot: [0.32, 0.08, -0.04],
        batGripTop: [0.12, 1.06, 0.33],
        batShaftDir: [-0.45, -0.82, -0.24],
      }),
      mergeKF(STANCE_BASE, 0.75, {
        hipPos: [-0.035, -0.12, 0.025],
        spineRot: [0.35, 0.08, -0.04],
        batGripTop: [0.11, 1.09, 0.34],
        batShaftDir: [-0.5, -0.78, -0.24],
      }),
      mergeKF(STANCE_BASE, 1.5, {
        hipPos: [-0.03, -0.105, 0.02],
        spineRot: [0.32, 0.08, -0.04],
        batGripTop: [0.12, 1.06, 0.33],
        batShaftDir: [-0.45, -0.82, -0.24],
      }),
    ],
  },

  walk: {
    duration: 1.1,
    keyframes: [
      {
        time: 0.0,
        hipPos: [0, -0.015, 0],
        spineRot: [0.05, 0.05, 0],
        leftFoot: [0.14, REST_FOOT_Y, 0.28],
        rightFoot: [-0.14, REST_FOOT_Y, -0.24],
        leftHandTarget: [0.27, 0.98, -0.16],
        rightHandTarget: [-0.27, 0.99, 0.22],
        leftElbowPole: [0.85, 0, -0.2],
        rightElbowPole: [-0.85, 0, -0.2],
        levelFeet: true,
      },
      {
        time: 0.275,
        hipPos: [0, 0.015, 0],
        spineRot: [0.05, 0, 0],
        leftFoot: [0.14, REST_FOOT_Y, 0.02],
        rightFoot: [-0.14, REST_FOOT_Y + 0.06, 0.0],
        leftHandTarget: [0.27, 0.97, 0.04],
        rightHandTarget: [-0.27, 0.97, 0.04],
        leftElbowPole: [0.85, 0, -0.2],
        rightElbowPole: [-0.85, 0, -0.2],
        levelFeet: true,
      },
      {
        time: 0.55,
        hipPos: [0, -0.015, 0],
        spineRot: [0.05, -0.05, 0],
        leftFoot: [0.14, REST_FOOT_Y, -0.24],
        rightFoot: [-0.14, REST_FOOT_Y, 0.28],
        leftHandTarget: [0.27, 0.99, 0.22],
        rightHandTarget: [-0.27, 0.98, -0.16],
        leftElbowPole: [0.85, 0, -0.2],
        rightElbowPole: [-0.85, 0, -0.2],
        levelFeet: true,
      },
      {
        time: 0.825,
        hipPos: [0, 0.015, 0],
        spineRot: [0.05, 0, 0],
        leftFoot: [0.14, REST_FOOT_Y + 0.06, 0.0],
        rightFoot: [-0.14, REST_FOOT_Y, 0.02],
        leftHandTarget: [0.27, 0.97, 0.04],
        rightHandTarget: [-0.27, 0.97, 0.04],
        leftElbowPole: [0.85, 0, -0.2],
        rightElbowPole: [-0.85, 0, -0.2],
        levelFeet: true,
      },
      {
        time: 1.1,
        hipPos: [0, -0.015, 0],
        spineRot: [0.05, 0.05, 0],
        leftFoot: [0.14, REST_FOOT_Y, 0.28],
        rightFoot: [-0.14, REST_FOOT_Y, -0.24],
        leftHandTarget: [0.27, 0.98, -0.16],
        rightHandTarget: [-0.27, 0.99, 0.22],
        leftElbowPole: [0.85, 0, -0.2],
        rightElbowPole: [-0.85, 0, -0.2],
        levelFeet: true,
      },
    ],
  },

  run: {
    duration: 0.68,
    keyframes: [
      {
        time: 0.0,
        hipPos: [0, -0.045, 0],
        spineRot: [0.22, 0.1, 0],
        leftFoot: [0.14, REST_FOOT_Y + 0.04, 0.36],
        rightFoot: [-0.14, REST_FOOT_Y + 0.12, -0.34],
        leftHandTarget: [0.28, 1.12, -0.18],
        rightHandTarget: [-0.28, 1.18, 0.34],
        leftElbowPole: [0.85, -0.2, -0.4],
        rightElbowPole: [-0.85, -0.2, -0.4],
      },
      {
        time: 0.17,
        hipPos: [0, 0.03, 0],
        spineRot: [0.2, 0, 0],
        leftFoot: [0.14, REST_FOOT_Y, 0.02],
        rightFoot: [-0.14, REST_FOOT_Y + 0.18, -0.08],
        leftHandTarget: [0.28, 1.12, 0.06],
        rightHandTarget: [-0.28, 1.12, 0.06],
        leftElbowPole: [0.85, -0.2, -0.4],
        rightElbowPole: [-0.85, -0.2, -0.4],
      },
      {
        time: 0.34,
        hipPos: [0, -0.045, 0],
        spineRot: [0.22, -0.1, 0],
        leftFoot: [0.14, REST_FOOT_Y + 0.12, -0.34],
        rightFoot: [-0.14, REST_FOOT_Y + 0.04, 0.36],
        leftHandTarget: [0.28, 1.18, 0.34],
        rightHandTarget: [-0.28, 1.12, -0.18],
        leftElbowPole: [0.85, -0.2, -0.4],
        rightElbowPole: [-0.85, -0.2, -0.4],
      },
      {
        time: 0.51,
        hipPos: [0, 0.03, 0],
        spineRot: [0.2, 0, 0],
        leftFoot: [0.14, REST_FOOT_Y + 0.18, -0.08],
        rightFoot: [-0.14, REST_FOOT_Y, 0.02],
        leftHandTarget: [0.28, 1.12, 0.06],
        rightHandTarget: [-0.28, 1.12, 0.06],
        leftElbowPole: [0.85, -0.2, -0.4],
        rightElbowPole: [-0.85, -0.2, -0.4],
      },
      {
        time: 0.68,
        hipPos: [0, -0.045, 0],
        spineRot: [0.22, 0.1, 0],
        leftFoot: [0.14, REST_FOOT_Y + 0.04, 0.36],
        rightFoot: [-0.14, REST_FOOT_Y + 0.12, -0.34],
        leftHandTarget: [0.28, 1.12, -0.18],
        rightHandTarget: [-0.28, 1.18, 0.34],
        leftElbowPole: [0.85, -0.2, -0.4],
        rightElbowPole: [-0.85, -0.2, -0.4],
      },
    ],
  },

  front_foot_defence: {
    duration: 1.1,
    keyframes: [
      mergeKF(STANCE_BASE, 0.0),
      // Backlift
      mergeKF(STANCE_BASE, 0.28, {
        hipPos: [-0.04, -0.08, -0.02],
        batGripTop: [0.02, 1.16, 0.28],
        batShaftDir: [-0.68, -0.68, -0.16],
      }),
      // Forward stride & straight vertical bat wall protecting stumps
      mergeKF(STANCE_BASE, 0.56, {
        hipPos: [0.2, -0.16, 0.06],
        spineRot: [0.36, 0.12, -0.06],
        chestRot: [0.22, 0.12, -0.06],
        leftFoot: [0.54, REST_FOOT_Y, 0.12],
        rightFoot: [-0.2, REST_FOOT_Y, -0.05],
        batGripTop: [0.46, 0.94, 0.3],
        batShaftDir: [0.12, -0.98, 0.04],
        leftElbowPole: [0.85, 0.55, 0.3],
      }),
      mergeKF(STANCE_BASE, 0.84, {
        hipPos: [0.16, -0.13, 0.04],
        leftFoot: [0.48, REST_FOOT_Y, 0.1],
        rightFoot: [-0.2, REST_FOOT_Y, -0.05],
        batGripTop: [0.4, 0.96, 0.3],
        batShaftDir: [0.08, -0.98, 0.02],
      }),
      mergeKF(STANCE_BASE, 1.1),
    ],
  },

  back_foot_defence: {
    duration: 1.1,
    keyframes: [
      mergeKF(STANCE_BASE, 0.0),
      mergeKF(STANCE_BASE, 0.36, {
        hipPos: [-0.14, -0.06, -0.04],
        spineRot: [0.22, 0.16, 0.02],
        leftFoot: [0.16, REST_FOOT_Y, 0.02],
        rightFoot: [-0.32, REST_FOOT_Y, -0.06],
        batGripTop: [0.05, 1.12, 0.3],
        batShaftDir: [-0.12, -0.98, 0.02],
      }),
      mergeKF(STANCE_BASE, 0.72, {
        hipPos: [-0.12, -0.06, -0.03],
        spineRot: [0.24, 0.14, 0.0],
        leftFoot: [0.18, REST_FOOT_Y, 0.02],
        rightFoot: [-0.3, REST_FOOT_Y, -0.06],
        batGripTop: [0.08, 1.1, 0.3],
        batShaftDir: [-0.1, -0.98, 0.02],
      }),
      mergeKF(STANCE_BASE, 1.1),
    ],
  },

  cover_drive: {
    duration: 1.32,
    keyframes: [
      mergeKF(STANCE_BASE, 0.0),
      // Coiled backlift
      mergeKF(STANCE_BASE, 0.28, {
        hipPos: [-0.04, -0.085, -0.02],
        spineRot: [0.26, -0.18, -0.04],
        chestRot: [0.14, -0.26, -0.06],
        batGripTop: [-0.04, 1.24, 0.22],
        batShaftDir: [-0.78, -0.46, -0.22],
      }),
      // Crisp front-foot drive impact through covers
      mergeKF(STANCE_BASE, 0.56, {
        hipPos: [0.24, -0.175, 0.09],
        spineRot: [0.38, 0.14, -0.1],
        chestRot: [0.24, 0.22, -0.08],
        leftFoot: [0.58, REST_FOOT_Y, 0.16],
        rightFoot: [-0.22, REST_FOOT_Y, -0.06],
        batGripTop: [0.46, 0.94, 0.38],
        batShaftDir: [0.28, -0.9, 0.28],
        leftElbowPole: [0.85, 0.55, 0.45],
      }),
      // Flowing high-elbow follow through!
      mergeKF(STANCE_BASE, 0.88, {
        hipPos: [0.22, -0.14, 0.08],
        spineRot: [0.18, 0.28, -0.06],
        chestRot: [0.12, 0.38, -0.08],
        leftFoot: [0.56, REST_FOOT_Y, 0.15],
        rightFoot: [-0.22, REST_FOOT_Y, -0.06],
        batGripTop: [0.42, 1.38, 0.36],
        batShaftDir: [0.42, 0.82, 0.32],
        leftElbowPole: [0.75, 0.65, 0.45],
      }),
      mergeKF(STANCE_BASE, 1.32),
    ],
  },

  straight_drive: {
    duration: 1.3,
    keyframes: [
      mergeKF(STANCE_BASE, 0.0),
      mergeKF(STANCE_BASE, 0.26, {
        hipPos: [-0.03, -0.08, -0.02],
        spineRot: [0.28, -0.12, -0.04],
        chestRot: [0.14, -0.18, -0.04],
        batGripTop: [-0.02, 1.24, 0.24],
        batShaftDir: [-0.82, -0.45, -0.12],
      }),
      mergeKF(STANCE_BASE, 0.54, {
        hipPos: [0.24, -0.16, 0.05],
        spineRot: [0.36, 0.08, -0.08],
        chestRot: [0.22, 0.14, -0.06],
        leftFoot: [0.58, REST_FOOT_Y, 0.06],
        rightFoot: [-0.22, REST_FOOT_Y, -0.05],
        batGripTop: [0.48, 0.96, 0.32],
        batShaftDir: [0.24, -0.94, 0.06],
      }),
      mergeKF(STANCE_BASE, 0.88, {
        hipPos: [0.22, -0.13, 0.04],
        spineRot: [0.14, 0.18, -0.04],
        chestRot: [0.08, 0.26, -0.04],
        leftFoot: [0.56, REST_FOOT_Y, 0.06],
        rightFoot: [-0.22, REST_FOOT_Y, -0.05],
        batGripTop: [0.44, 1.44, 0.26],
        batShaftDir: [0.48, 0.84, 0.08],
      }),
      mergeKF(STANCE_BASE, 1.3),
    ],
  },

  pull_shot: {
    duration: 1.2,
    keyframes: [
      mergeKF(STANCE_BASE, 0.0),
      mergeKF(STANCE_BASE, 0.28, {
        hipPos: [-0.12, -0.075, -0.04],
        spineRot: [0.12, -0.25, 0.02],
        chestRot: [0.08, -0.35, 0.02],
        batGripTop: [-0.14, 1.26, 0.22],
        batShaftDir: [-0.62, 0.45, 0.42],
      }),
      mergeKF(STANCE_BASE, 0.56, {
        hipPos: [-0.1, -0.11, -0.02],
        hipYaw: 0.35,
        spineRot: [0.14, 0.42, 0.06],
        chestRot: [0.1, 0.58, 0.08],
        batGripTop: [0.22, 1.28, 0.38],
        batShaftDir: [0.85, 0.18, -0.35],
      }),
      mergeKF(STANCE_BASE, 0.86, {
        hipPos: [-0.08, -0.09, -0.02],
        hipYaw: 0.45,
        spineRot: [0.08, 0.55, 0.08],
        chestRot: [0.06, 0.72, 0.1],
        batGripTop: [0.08, 1.34, 0.26],
        batShaftDir: [-0.25, 0.32, -0.9],
      }),
      mergeKF(STANCE_BASE, 1.2),
    ],
  },

  hook_shot: {
    duration: 1.2,
    keyframes: [
      mergeKF(STANCE_BASE, 0.0),
      mergeKF(STANCE_BASE, 0.28, {
        hipPos: [-0.14, -0.06, -0.04],
        spineRot: [-0.06, -0.28, -0.04],
        chestRot: [-0.04, -0.38, -0.04],
        batGripTop: [-0.14, 1.38, 0.18],
        batShaftDir: [-0.55, 0.65, 0.38],
      }),
      mergeKF(STANCE_BASE, 0.56, {
        hipPos: [-0.12, -0.09, -0.02],
        hipYaw: 0.42,
        spineRot: [-0.04, 0.5, 0.08],
        chestRot: [-0.02, 0.65, 0.1],
        batGripTop: [0.18, 1.48, 0.32],
        batShaftDir: [0.78, 0.38, -0.38],
      }),
      mergeKF(STANCE_BASE, 0.86, {
        hipPos: [-0.1, -0.08, -0.02],
        hipYaw: 0.52,
        spineRot: [-0.04, 0.62, 0.1],
        chestRot: [-0.02, 0.78, 0.12],
        batGripTop: [0.02, 1.52, 0.22],
        batShaftDir: [-0.22, 0.48, -0.82],
      }),
      mergeKF(STANCE_BASE, 1.2),
    ],
  },

  sweep: {
    duration: 1.3,
    keyframes: [
      mergeKF(STANCE_BASE, 0.0),
      mergeKF(STANCE_BASE, 0.34, {
        hipPos: [0.12, -0.28, 0.04],
        spineRot: [0.42, -0.18, -0.06],
        leftFoot: [0.46, REST_FOOT_Y, 0.08],
        rightFoot: [-0.24, REST_FOOT_Y, -0.08],
        batGripTop: [0.04, 0.94, 0.32],
        batShaftDir: [-0.75, -0.45, 0.35],
      }),
      mergeKF(STANCE_BASE, 0.68, {
        hipPos: [0.14, -0.3, 0.06],
        spineRot: [0.44, 0.48, 0.08],
        leftFoot: [0.46, REST_FOOT_Y, 0.08],
        rightFoot: [-0.24, REST_FOOT_Y, -0.08],
        batGripTop: [0.28, 0.92, 0.36],
        batShaftDir: [0.72, -0.32, -0.48],
      }),
      mergeKF(STANCE_BASE, 1.3),
    ],
  },

  reverse_sweep: {
    duration: 1.3,
    keyframes: [
      mergeKF(STANCE_BASE, 0.0),
      mergeKF(STANCE_BASE, 0.34, {
        hipPos: [0.1, -0.28, 0.06],
        spineRot: [0.42, 0.28, 0.06],
        leftFoot: [0.44, REST_FOOT_Y, 0.08],
        rightFoot: [-0.24, REST_FOOT_Y, -0.08],
        batGripTop: [0.26, 0.94, 0.32],
        batShaftDir: [0.65, -0.45, -0.38],
      }),
      mergeKF(STANCE_BASE, 0.68, {
        hipPos: [0.12, -0.28, 0.08],
        spineRot: [0.44, -0.38, -0.08],
        leftFoot: [0.44, REST_FOOT_Y, 0.08],
        rightFoot: [-0.24, REST_FOOT_Y, -0.08],
        batGripTop: [0.06, 0.94, 0.36],
        batShaftDir: [-0.65, -0.32, 0.56],
      }),
      mergeKF(STANCE_BASE, 1.3),
    ],
  },

  lofted_shot: {
    duration: 1.36,
    keyframes: [
      mergeKF(STANCE_BASE, 0.0),
      mergeKF(STANCE_BASE, 0.28, {
        hipPos: [-0.06, -0.1, -0.04],
        spineRot: [0.26, -0.26, -0.04],
        chestRot: [0.16, -0.34, -0.06],
        batGripTop: [-0.08, 1.18, 0.22],
        batShaftDir: [-0.88, -0.28, -0.16],
      }),
      mergeKF(STANCE_BASE, 0.58, {
        hipPos: [0.22, -0.14, 0.08],
        spineRot: [0.22, 0.22, -0.04],
        chestRot: [0.12, 0.32, -0.04],
        leftFoot: [0.54, REST_FOOT_Y, 0.12],
        rightFoot: [-0.2, REST_FOOT_Y, -0.05],
        batGripTop: [0.46, 1.12, 0.32],
        batShaftDir: [0.55, -0.78, 0.18],
      }),
      mergeKF(STANCE_BASE, 0.92, {
        hipPos: [0.2, -0.08, 0.06],
        spineRot: [-0.1, 0.38, 0.04],
        chestRot: [-0.12, 0.48, 0.06],
        headLookWorld: [1.0, 0.22, 0.12],
        leftFoot: [0.52, REST_FOOT_Y, 0.12],
        rightFoot: [-0.2, REST_FOOT_Y, -0.05],
        batGripTop: [0.34, 1.56, 0.24],
        batShaftDir: [0.24, 0.94, 0.18],
      }),
      mergeKF(STANCE_BASE, 1.36),
    ],
  },

  follow_through: {
    duration: 1.15,
    keyframes: [
      mergeKF(STANCE_BASE, 0.0),
      mergeKF(STANCE_BASE, 0.42, {
        hipPos: [0.2, -0.12, 0.06],
        spineRot: [-0.04, 0.32, 0.04],
        chestRot: [-0.08, 0.42, 0.04],
        leftFoot: [0.52, REST_FOOT_Y, 0.12],
        rightFoot: [-0.22, REST_FOOT_Y, -0.06],
        batGripTop: [0.38, 1.48, 0.28],
        batShaftDir: [0.34, 0.9, 0.2],
      }),
      mergeKF(STANCE_BASE, 0.85, {
        hipPos: [0.18, -0.11, 0.05],
        spineRot: [-0.02, 0.28, 0.02],
        chestRot: [-0.06, 0.38, 0.04],
        leftFoot: [0.5, REST_FOOT_Y, 0.12],
        rightFoot: [-0.22, REST_FOOT_Y, -0.06],
        batGripTop: [0.36, 1.44, 0.28],
        batShaftDir: [0.32, 0.92, 0.16],
      }),
      mergeKF(STANCE_BASE, 1.15),
    ],
  },

  celebration: {
    duration: 1.6,
    keyframes: [
      {
        time: 0.0,
        hipPos: [0, -0.02, 0],
        spineRot: [-0.06, 0, 0],
        leftFoot: [0.18, REST_FOOT_Y, 0],
        rightFoot: [-0.18, REST_FOOT_Y, 0],
        leftHandTarget: [0.32, 1.88, 0.18],
        rightHandTarget: [-0.32, 1.9, 0.18],
        leftElbowPole: [0.7, 0.4, 0.2],
        rightElbowPole: [-0.7, 0.4, 0.2],
        levelFeet: true,
      },
      {
        time: 0.4,
        hipPos: [0, 0.06, 0],
        spineRot: [-0.1, 0.08, 0],
        leftFoot: [0.18, REST_FOOT_Y + 0.05, 0],
        rightFoot: [-0.18, REST_FOOT_Y + 0.05, 0],
        leftHandTarget: [0.36, 1.96, 0.2],
        rightHandTarget: [-0.36, 1.98, 0.2],
        leftElbowPole: [0.7, 0.5, 0.2],
        rightElbowPole: [-0.7, 0.5, 0.2],
        levelFeet: true,
      },
      {
        time: 0.8,
        hipPos: [0, -0.04, 0],
        spineRot: [-0.04, -0.08, 0],
        leftFoot: [0.18, REST_FOOT_Y, 0],
        rightFoot: [-0.18, REST_FOOT_Y, 0],
        leftHandTarget: [0.3, 1.8, 0.18],
        rightHandTarget: [-0.3, 1.82, 0.18],
        leftElbowPole: [0.7, 0.35, 0.2],
        rightElbowPole: [-0.7, 0.35, 0.2],
        levelFeet: true,
      },
      {
        time: 1.2,
        hipPos: [0, 0.05, 0],
        spineRot: [-0.08, 0.06, 0],
        leftFoot: [0.18, REST_FOOT_Y + 0.04, 0],
        rightFoot: [-0.18, REST_FOOT_Y + 0.04, 0],
        leftHandTarget: [0.35, 1.94, 0.2],
        rightHandTarget: [-0.35, 1.96, 0.2],
        leftElbowPole: [0.7, 0.45, 0.2],
        rightElbowPole: [-0.7, 0.45, 0.2],
        levelFeet: true,
      },
      {
        time: 1.6,
        hipPos: [0, -0.02, 0],
        spineRot: [-0.06, 0, 0],
        leftFoot: [0.18, REST_FOOT_Y, 0],
        rightFoot: [-0.18, REST_FOOT_Y, 0],
        leftHandTarget: [0.32, 1.88, 0.18],
        rightHandTarget: [-0.32, 1.9, 0.18],
        leftElbowPole: [0.7, 0.4, 0.2],
        rightElbowPole: [-0.7, 0.4, 0.2],
        levelFeet: true,
      },
    ],
  },

  bowling: {
    duration: 1.15,
    keyframes: [
      {
        time: 0.0,
        hipPos: [0, -0.04, 0],
        spineRot: [0.12, -0.32, 0],
        leftFoot: [0.16, REST_FOOT_Y, 0.28],
        rightFoot: [-0.16, REST_FOOT_Y, -0.22],
        leftHandTarget: [0.22, 1.56, 0.36],
        rightHandTarget: [-0.28, 1.24, -0.34],
        leftElbowPole: [0.8, 0.2, 0.2],
        rightElbowPole: [-0.8, 0.0, -0.4],
      },
      {
        time: 0.45,
        hipPos: [0, 0.03, 0.08],
        spineRot: [0.06, -0.5, 0.08],
        leftFoot: [0.18, REST_FOOT_Y + 0.06, 0.36],
        rightFoot: [-0.18, REST_FOOT_Y, -0.18],
        leftHandTarget: [0.24, 1.82, 0.22],
        rightHandTarget: [-0.26, 1.92, -0.1],
        leftElbowPole: [0.8, 0.3, 0.0],
        rightElbowPole: [-0.8, 0.3, -0.2],
      },
      {
        time: 0.8,
        hipPos: [0, -0.08, 0.16],
        spineRot: [0.3, 0.38, -0.08],
        leftFoot: [0.18, REST_FOOT_Y, 0.32],
        rightFoot: [-0.18, REST_FOOT_Y + 0.08, -0.12],
        leftHandTarget: [0.24, 1.05, -0.18],
        rightHandTarget: [-0.14, 1.46, 0.42],
        leftElbowPole: [0.8, -0.2, -0.3],
        rightElbowPole: [-0.7, 0.2, 0.2],
      },
      {
        time: 1.15,
        hipPos: [0, -0.04, 0],
        spineRot: [0.12, -0.32, 0],
        leftFoot: [0.16, REST_FOOT_Y, 0.28],
        rightFoot: [-0.16, REST_FOOT_Y, -0.22],
        leftHandTarget: [0.22, 1.56, 0.36],
        rightHandTarget: [-0.28, 1.24, -0.34],
        leftElbowPole: [0.8, 0.2, 0.2],
        rightElbowPole: [-0.8, 0.0, -0.4],
      },
    ],
  },

  catching: {
    duration: 2.0,
    keyframes: [
      {
        time: 0.0,
        hipPos: [0, -0.2, 0],
        spineRot: [0.38, 0, 0],
        chestRot: [0.16, 0, 0],
        leftFoot: [0.28, REST_FOOT_Y, 0.04],
        rightFoot: [-0.28, REST_FOOT_Y, 0.04],
        leftHandTarget: [0.11, 0.88, 0.44],
        rightHandTarget: [-0.11, 0.88, 0.44],
        leftElbowPole: [0.7, 0.1, 0.15],
        rightElbowPole: [-0.7, 0.1, 0.15],
        levelFeet: true,
      },
      {
        time: 1.0,
        hipPos: [0, -0.225, 0.01],
        spineRot: [0.42, 0, 0],
        chestRot: [0.18, 0, 0],
        leftFoot: [0.28, REST_FOOT_Y, 0.04],
        rightFoot: [-0.28, REST_FOOT_Y, 0.04],
        leftHandTarget: [0.1, 0.85, 0.45],
        rightHandTarget: [-0.1, 0.85, 0.45],
        leftElbowPole: [0.7, 0.1, 0.15],
        rightElbowPole: [-0.7, 0.1, 0.15],
        levelFeet: true,
      },
      {
        time: 2.0,
        hipPos: [0, -0.2, 0],
        spineRot: [0.38, 0, 0],
        chestRot: [0.16, 0, 0],
        leftFoot: [0.28, REST_FOOT_Y, 0.04],
        rightFoot: [-0.28, REST_FOOT_Y, 0.04],
        leftHandTarget: [0.11, 0.88, 0.44],
        rightHandTarget: [-0.11, 0.88, 0.44],
        leftElbowPole: [0.7, 0.1, 0.15],
        rightElbowPole: [-0.7, 0.1, 0.15],
        levelFeet: true,
      },
    ],
  },

  throwing: {
    duration: 1.0,
    keyframes: [
      {
        time: 0.0,
        hipPos: [0, -0.05, 0],
        spineRot: [0.06, -0.42, 0],
        leftFoot: [0.2, REST_FOOT_Y, 0.22],
        rightFoot: [-0.2, REST_FOOT_Y, -0.2],
        leftHandTarget: [0.22, 1.48, 0.38],
        rightHandTarget: [-0.42, 1.62, -0.22],
        leftElbowPole: [0.7, 0.2, 0.2],
        rightElbowPole: [-0.8, 0.2, -0.3],
      },
      {
        time: 0.45,
        hipPos: [0, -0.09, 0.12],
        spineRot: [0.26, 0.36, 0],
        leftFoot: [0.2, REST_FOOT_Y, 0.28],
        rightFoot: [-0.2, REST_FOOT_Y, -0.18],
        leftHandTarget: [0.28, 1.02, -0.12],
        rightHandTarget: [-0.08, 1.56, 0.42],
        leftElbowPole: [0.7, -0.2, -0.2],
        rightElbowPole: [-0.7, 0.2, 0.2],
      },
      {
        time: 1.0,
        hipPos: [0, 0, 0],
        spineRot: [0.04, 0, 0],
        leftFoot: [0.16, REST_FOOT_Y, 0],
        rightFoot: [-0.16, REST_FOOT_Y, 0],
        leftHandTarget: [0.28, 0.98, 0.05],
        rightHandTarget: [-0.28, 0.98, 0.05],
      },
    ],
  },

  diving: {
    duration: 1.1,
    keyframes: [
      {
        time: 0.0,
        hipPos: [0, -0.14, 0],
        spineRot: [0.26, 0, 0],
        leftFoot: [0.26, REST_FOOT_Y, 0],
        rightFoot: [-0.26, REST_FOOT_Y, 0],
        leftHandTarget: [0.2, 0.92, 0.36],
        rightHandTarget: [-0.2, 0.92, 0.36],
      },
      {
        time: 0.48,
        hipPos: [0.22, -0.45, 0.2],
        spineRot: [0.22, 0, -0.35],
        leftFoot: [0.16, REST_FOOT_Y + 0.14, -0.45],
        rightFoot: [-0.18, REST_FOOT_Y + 0.1, -0.4],
        leftHandTarget: [0.42, 1.15, 0.65],
        rightHandTarget: [0.24, 1.18, 0.65],
      },
      {
        time: 1.1,
        hipPos: [0, -0.05, 0],
        spineRot: [0.08, 0, 0],
        leftFoot: [0.18, REST_FOOT_Y, 0],
        rightFoot: [-0.18, REST_FOOT_Y, 0],
        leftHandTarget: [0.28, 0.98, 0.05],
        rightHandTarget: [-0.28, 0.98, 0.05],
      },
    ],
  },
};

/**
 * Analytic 2-bone Inverse Kinematics solver operating in world coordinates.
 * Rotates `upperBone` and `lowerBone` so `endBone` lands precisely on `targetPos`
 * while bending the middle joint (elbow / knee) toward `poleDir`.
 */
function solveTwoBoneIK(
  root: THREE.Object3D,
  upperBone: THREE.Bone,
  lowerBone: THREE.Bone,
  endBone: THREE.Bone,
  targetWorldPos: THREE.Vector3,
  poleWorldDir: THREE.Vector3,
): void {
  root.updateMatrixWorld(true);
  const pA = upperBone.getWorldPosition(new THREE.Vector3());
  const pB = lowerBone.getWorldPosition(new THREE.Vector3());
  const pC = endBone.getWorldPosition(new THREE.Vector3());

  const lenAB = pA.distanceTo(pB);
  const lenBC = pB.distanceTo(pC);
  if (lenAB < 0.001 || lenBC < 0.001) return;

  const toTarget = targetWorldPos.clone().sub(pA);
  const maxReach = lenAB + lenBC - 0.004;
  const minReach = Math.abs(lenAB - lenBC) + 0.004;
  const dist = THREE.MathUtils.clamp(toTarget.length(), minReach, maxReach);
  const dirAT = toTarget.lengthSq() > 1e-8 ? toTarget.clone().normalize() : new THREE.Vector3(0, -1, 0);

  // Law of cosines -> exact shoulder/hip bend angle toward target!
  const cosAlpha = THREE.MathUtils.clamp(
    (lenAB * lenAB + dist * dist - lenBC * lenBC) / (2 * lenAB * dist),
    -1,
    1,
  );
  const sinAlpha = Math.sqrt(Math.max(0, 1 - cosAlpha * cosAlpha));

  // Build orthonormal bend plane using pole vector (elbow / knee hint)
  const poleProj = poleWorldDir
    .clone()
    .addScaledVector(dirAT, -poleWorldDir.dot(dirAT));
  if (poleProj.lengthSq() < 1e-6) {
    poleProj.set(0, 0, 1).addScaledVector(dirAT, -dirAT.z);
  }
  poleProj.normalize();

  const desiredElbowDir = dirAT
    .clone()
    .multiplyScalar(cosAlpha)
    .addScaledVector(poleProj, sinAlpha)
    .normalize();
  const desiredB = pA.clone().addScaledVector(desiredElbowDir, lenAB);

  const rotateBoneWorldDir = (bone: THREE.Bone, curDir: THREE.Vector3, targetDir: THREE.Vector3) => {
    const qDeltaWorld = new THREE.Quaternion().setFromUnitVectors(curDir, targetDir);
    const curWQuat = bone.getWorldQuaternion(new THREE.Quaternion());
    const newWQuat = qDeltaWorld.multiply(curWQuat);
    if (bone.parent) {
      const parentWQuat = bone.parent.getWorldQuaternion(new THREE.Quaternion());
      bone.quaternion.copy(parentWQuat.invert().multiply(newWQuat));
    } else {
      bone.quaternion.copy(newWQuat);
    }
    bone.updateMatrixWorld(true);
  };

  // Step 1: Rotate upper bone so A->B points toward exact IK elbow/knee position
  const curAB = pB.clone().sub(pA).normalize();
  rotateBoneWorldDir(upperBone, curAB, desiredElbowDir);

  // Step 2: Rotate lower bone so B->C points toward exact target end effector!
  const newB = lowerBone.getWorldPosition(new THREE.Vector3());
  const newC = endBone.getWorldPosition(new THREE.Vector3());
  const curBC = newC.clone().sub(newB).normalize();
  const targetBC = pA
    .clone()
    .addScaledVector(dirAT, dist)
    .sub(desiredB)
    .normalize();
  rotateBoneWorldDir(lowerBone, curBC, targetBC);
}

/** Rotate a bone by a world-space Euler delta around the player's upright anatomical axes. */
function applyWorldEulerDelta(
  bone: THREE.Bone,
  restWorldQuat: THREE.Quaternion,
  eulerXYZ: Vec3,
): void {
  const qW = new THREE.Quaternion().setFromEuler(
    new THREE.Euler(eulerXYZ[0], eulerXYZ[1], eulerXYZ[2], 'XYZ'),
  );
  const desiredW = qW.multiply(restWorldQuat);
  if (bone.parent) {
    const parentWQ = bone.parent.getWorldQuaternion(new THREE.Quaternion());
    bone.quaternion.copy(parentWQ.invert().multiply(desiredW));
  } else {
    bone.quaternion.copy(desiredW);
  }
  bone.updateMatrixWorld(true);
}

/** Align a bone so its rest forward (`+Z`) faces a given model-space look direction. */
function applyWorldLook(bone: THREE.Bone, restWorldQuat: THREE.Quaternion, lookDir: Vec3): void {
  const flatDir = new THREE.Vector3(lookDir[0], lookDir[1], lookDir[2]).normalize();
  const yaw = Math.atan2(flatDir.x, flatDir.z);
  const pitch = -Math.asin(THREE.MathUtils.clamp(flatDir.y, -0.8, 0.8));
  const qLook = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ'));
  const desiredW = qLook.multiply(restWorldQuat);
  if (bone.parent) {
    const parentWQ = bone.parent.getWorldQuaternion(new THREE.Quaternion());
    bone.quaternion.copy(parentWQ.invert().multiply(desiredW));
  } else {
    bone.quaternion.copy(desiredW);
  }
  bone.updateMatrixWorld(true);
}

// Shared cache keyed by rig bone signature + state so all players reuse identical AnimationClips
const clipCache = new Map<string, THREE.AnimationClip>();

function getSkeletonSignature(bones: Partial<Record<CanonicalBoneId, THREE.Bone>>): string {
  return (Object.entries(bones) as Array<[CanonicalBoneId, THREE.Bone | undefined]>)
    .filter(([, b]) => Boolean(b))
    .map(([id, b]) => `${id}:${b!.name}`)
    .sort()
    .join('|');
}

/**
 * Generates (or returns cached) real `THREE.AnimationClip` assets by solving
 * exact 2-bone analytic IK on a temporary rest-pose snapshot of the player rig.
 * Guarantees BOTH hands lock onto the exact bat handle with zero gap and
 * BOTH feet stay planted solidly on the crease (`Y = 0.124m`).
 */
export function getOrBuildCricketClip(
  state: CricketAnimationState,
  modelRoot: THREE.Object3D,
  bones: Partial<Record<CanonicalBoneId, THREE.Bone>>,
  restLocalQuats: Partial<Record<CanonicalBoneId, THREE.Quaternion>>,
  restWorldQuats: Partial<Record<CanonicalBoneId, THREE.Quaternion>>,
  restHipLocalPos: THREE.Vector3 | null,
): THREE.AnimationClip {
  const sig = getSkeletonSignature(bones);
  const cacheKey = `${sig}::${state}`;
  const cached = clipCache.get(cacheKey);
  if (cached) return cached;

  const spec = IK_CLIP_SPECS[state] ?? IK_CLIP_SPECS.idle;
  const times = spec.keyframes.map((k) => k.time);

  // Snapshot current live transforms so our IK solver leaves the live rig untouched
  const savedLocalQ = new Map<THREE.Bone, THREE.Quaternion>();
  const savedHipPos = bones.hips ? bones.hips.position.clone() : null;
  for (const b of Object.values(bones)) {
    if (b) savedLocalQ.set(b, b.quaternion.clone());
  }

  // Record per-keyframe baked local quaternions & hip positions
  const bakedQuats = new Map<CanonicalBoneId, number[]>();
  const hipPosTrack: number[] = [];

  const trackedIds: CanonicalBoneId[] = [
    'hips',
    'spine',
    'chest',
    'neck',
    'head',
    'leftUpperArm',
    'leftLowerArm',
    'leftHand',
    'rightUpperArm',
    'rightLowerArm',
    'rightHand',
    'leftUpperLeg',
    'leftLowerLeg',
    'leftFoot',
    'rightUpperLeg',
    'rightLowerLeg',
    'rightFoot',
  ];
  for (const id of trackedIds) {
    if (bones[id]) bakedQuats.set(id, []);
  }

  const hipParent = bones.hips?.parent ?? null;
  const modelRootScale = modelRoot.scale.y > 0.001 ? modelRoot.scale.y : 1;

  // Save root world yaw temporarily so IK solves strictly in model upright frame (+X left, +Y up, +Z chest)
  const savedRootQuat = modelRoot.quaternion.clone();
  const savedRootPos = modelRoot.position.clone();
  modelRoot.quaternion.identity();
  modelRoot.position.set(0, 0, 0);
  modelRoot.updateMatrixWorld(true);

  const hipBaseWorld = bones.hips ? bones.hips.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3();

  for (const kf of spec.keyframes) {
    // 1. Reset entire rig to pure T/A rest pose before solving this keyframe
    for (const [id, rq] of Object.entries(restLocalQuats) as Array<
      [CanonicalBoneId, THREE.Quaternion | undefined]
    >) {
      if (bones[id] && rq) bones[id]!.quaternion.copy(rq);
    }
    if (bones.hips && restHipLocalPos) {
      bones.hips.position.copy(restHipLocalPos);
    }
    modelRoot.updateMatrixWorld(true);

    // 2. Apply hip offset in exact world meters
    if (bones.hips && restHipLocalPos && hipParent) {
      const targetWorldHip = hipBaseWorld
        .clone()
        .add(new THREE.Vector3(kf.hipPos[0], kf.hipPos[1], kf.hipPos[2]).multiplyScalar(modelRootScale));
      const localHip = hipParent.worldToLocal(targetWorldHip);
      bones.hips.position.copy(localHip);
      bones.hips.updateMatrixWorld(true);

      if (kf.hipYaw && restWorldQuats.hips) {
        applyWorldEulerDelta(bones.hips, restWorldQuats.hips, [0, kf.hipYaw, 0]);
      }
    }

    // 3. Apply torso (spine, chest) & head look directly in upright world axes
    if (kf.spineRot && bones.spine && restWorldQuats.spine) {
      applyWorldEulerDelta(bones.spine, restWorldQuats.spine, kf.spineRot);
    }
    if (kf.chestRot && bones.chest && restWorldQuats.chest) {
      applyWorldEulerDelta(bones.chest, restWorldQuats.chest, kf.chestRot);
    }
    if (kf.headLookWorld && bones.head && restWorldQuats.head) {
      applyWorldLook(bones.head, restWorldQuats.head, kf.headLookWorld);
    }

    // 4. Solve Legs IK (keeps BOTH shoes grounded firmly on the crease!)
    if (kf.leftFoot && bones.leftUpperLeg && bones.leftLowerLeg && bones.leftFoot) {
      const t = new THREE.Vector3(...kf.leftFoot).multiplyScalar(modelRootScale);
      const p = new THREE.Vector3(...(kf.leftKneePole ?? [0.22, 0.5, 0.8]));
      solveTwoBoneIK(modelRoot, bones.leftUpperLeg, bones.leftLowerLeg, bones.leftFoot, t, p);
    }
    if (kf.rightFoot && bones.rightUpperLeg && bones.rightLowerLeg && bones.rightFoot) {
      const t = new THREE.Vector3(...kf.rightFoot).multiplyScalar(modelRootScale);
      const p = new THREE.Vector3(...(kf.rightKneePole ?? [-0.22, 0.5, 0.8]));
      solveTwoBoneIK(modelRoot, bones.rightUpperLeg, bones.rightLowerLeg, bones.rightFoot, t, p);
    }
    if (kf.levelFeet) {
      if (bones.leftFoot && restWorldQuats.leftFoot) {
        applyWorldEulerDelta(bones.leftFoot, restWorldQuats.leftFoot, [0, kf.hipYaw ?? 0, 0]);
      }
      if (bones.rightFoot && restWorldQuats.rightFoot) {
        applyWorldEulerDelta(bones.rightFoot, restWorldQuats.rightFoot, [0, kf.hipYaw ?? 0, 0]);
      }
    }

    // 5. Solve Arms IK — Two-Handed Bat Grip locks BOTH gloves onto the exact same bat handle!
    let leftTarget: THREE.Vector3 | null = null;
    let rightTarget: THREE.Vector3 | null = null;
    let batDirNorm: THREE.Vector3 | null = null;

    if (kf.batGripTop && kf.batShaftDir) {
      leftTarget = new THREE.Vector3(...kf.batGripTop).multiplyScalar(modelRootScale);
      batDirNorm = new THREE.Vector3(...kf.batShaftDir).normalize();
      const spacing = (kf.handSpacing ?? 0.082) * modelRootScale;
      rightTarget = leftTarget.clone().addScaledVector(batDirNorm, spacing);
    } else {
      if (kf.leftHandTarget) leftTarget = new THREE.Vector3(...kf.leftHandTarget).multiplyScalar(modelRootScale);
      if (kf.rightHandTarget) rightTarget = new THREE.Vector3(...kf.rightHandTarget).multiplyScalar(modelRootScale);
    }

    if (leftTarget && bones.leftUpperArm && bones.leftLowerArm && bones.leftHand) {
      const pole = new THREE.Vector3(...(kf.leftElbowPole ?? [0.7, 0.25, 0.4]));
      solveTwoBoneIK(modelRoot, bones.leftUpperArm, bones.leftLowerArm, bones.leftHand, leftTarget, pole);
    }
    if (rightTarget && bones.rightUpperArm && bones.rightLowerArm && bones.rightHand) {
      const pole = new THREE.Vector3(...(kf.rightElbowPole ?? [-0.65, -0.1, 0.35]));
      solveTwoBoneIK(modelRoot, bones.rightUpperArm, bones.rightLowerArm, bones.rightHand, rightTarget, pole);
    }

    // Orient RightHand_036 so the bat handle runs RIGHT THROUGH the palm (+X axis, perpendicular
    // to curled fingers +Y!) with the hitting face pointing toward the bowler (+X model space)!
    if (batDirNorm && bones.rightHand && bones.rightHand.parent) {
      const shaftUp = batDirNorm.clone().negate().normalize(); // toe -> handle (+Y of bat -> +X of hand!)
      const faceHint = new THREE.Vector3(1, 0, 0.25).normalize(); // aiming flat hitting face toward bowler
      // Handle axis = +X (shaftUp), Palm/finger wrap normal = +Z, Fingers = +Y
      const fingerAxis = new THREE.Vector3().crossVectors(faceHint, shaftUp).normalize();
      const palmZ = new THREE.Vector3().crossVectors(shaftUp, fingerAxis).normalize();
      const desiredHandMat = new THREE.Matrix4().makeBasis(shaftUp, fingerAxis, palmZ);
      const desiredWorldQ = new THREE.Quaternion().setFromRotationMatrix(desiredHandMat);
      const parentWQ = bones.rightHand.parent.getWorldQuaternion(new THREE.Quaternion());
      bones.rightHand.quaternion.copy(parentWQ.invert().multiply(desiredWorldQ));
      bones.rightHand.updateMatrixWorld(true);
    }

    // Save solved local quaternions & hip position into tracks
    for (const id of trackedIds) {
      const b = bones[id];
      if (!b) continue;
      bakedQuats.get(id)!.push(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w);
    }
    if (bones.hips) {
      hipPosTrack.push(bones.hips.position.x, bones.hips.position.y, bones.hips.position.z);
    }
  }

  // Restore original live rig state cleanly
  modelRoot.quaternion.copy(savedRootQuat);
  modelRoot.position.copy(savedRootPos);
  for (const [b, q] of savedLocalQ.entries()) b.quaternion.copy(q);
  if (bones.hips && savedHipPos) bones.hips.position.copy(savedHipPos);
  modelRoot.updateMatrixWorld(true);

  const tracks: THREE.KeyframeTrack[] = [];
  for (const [id, vals] of bakedQuats.entries()) {
    const b = bones[id];
    if (b && vals.length > 0) {
      tracks.push(new THREE.QuaternionKeyframeTrack(`${b.name}.quaternion`, times, vals));
    }
  }
  if (bones.hips && hipPosTrack.length > 0) {
    tracks.push(new THREE.VectorKeyframeTrack(`${bones.hips.name}.position`, times, hipPosTrack));
  }

  const clip = new THREE.AnimationClip(state, spec.duration, tracks);
  clipCache.set(cacheKey, clip);
  return clip;
}

export function clearCricketClipCache(): void {
  clipCache.clear();
}
