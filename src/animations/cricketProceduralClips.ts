import * as THREE from 'three';
import type { CricketAnimationState } from '@/assets/types';
import type { CanonicalBoneId } from '@/players/characterArchitecture';

type Vec3 = [number, number, number];

interface WorldIKKeyframe {
  time: number;
  /** World hip offset relative to rest hip [left(+X), up(+Y), front(+Z)] (meters) */
  hipPos: Vec3;
  /** Pelvis world yaw (radians, right-hand Y) */
  hipYaw?: number;
  /** Progressive torso forward/yaw/roll world Euler deltas (radians, relative to upright rest pose) */
  spineRot?: Vec3;
  chestRot?: Vec3;
  /** Target direction in upright model space (+X = bowler, +Z = off-side) to gaze toward */
  headLookWorld?: Vec3;
  /** Exact ankle target positions in upright model space (Y=0.124 rests shoe flat on turf!) */
  leftFoot?: Vec3;
  rightFoot?: Vec3;
  /** Optional individual foot yaw offsets (radians around +Y) */
  leftFootYaw?: number;
  rightFootYaw?: number;
  leftKneePole?: Vec3;
  rightKneePole?: Vec3;
  /** Two-handed bat grip targets (BOTH palms lock mathematically onto the handle!) */
  batGripTop?: Vec3; // LEFT (top) hand palm center in model space
  batShaftDir?: Vec3; // Unit vector handle -> toe
  batFaceNormal?: Vec3; // Normal of the flat hitting face (+Z of bat) in model space
  handSpacing?: number; // Distance along handle between top (left) and bottom (right) palm centers
  leftElbowPole?: Vec3;
  rightElbowPole?: Vec3;
  /** Direct hand palm/wrist targets for non-batting states (idle, walk, bowling, catching) */
  leftHandTarget?: Vec3;
  rightHandTarget?: Vec3;
  /** Keep feet flat/leveled on the ground */
  levelFeet?: boolean;
}

interface IKClipSpec {
  duration: number;
  keyframes: WorldIKKeyframe[];
}

// Reference model measurements from indian_cricket_player_rigged.glb (normalized to 1.82m):
//   Hips rest Y:    0.999m
//   Spine_02 Y:     1.095m
//   Spine2_04 Y:    1.340m  (chest)
//   Neck_05 Y:      1.493m
//   Head_06 Y:      1.606m
//   LeftFoot rest:  [ 0.149, 0.124, -0.061]
//   RightFoot rest: [-0.149, 0.124, -0.061]
//   LeftShoulder:   [ 0.163, 1.473, -0.058]
//   RightShoulder:  [-0.163, 1.473, -0.058]
//   Arm reach max:  0.280 + 0.247 = 0.527m  (keep targets <= ~0.48m for natural elbow bend!)
//   Leg reach max:  0.449 + 0.435 = 0.884m  (keep targets <= ~0.85m for athletic knee bend!)
//
// Hand palm center inside LeftHand_013 / RightHand_036 local frame (matches equipped_bat_socket!):
//   +Y = wrist -> fingertips (~0.10m to knuckles), +Z = palm normal (inward)
const PALM_LOCAL_OFFSET = new THREE.Vector3(0.0, 0.068, 0.022);

// In the stadium, striker has `rotY ≈ +Math.PI * 0.54` (side-on right-handed stance):
//   Model +X (left side)   -> points toward incoming BOWLER (-Z in stadium!)
//   Model -X (right side)  -> points toward WICKETKEEPER (+Z in stadium!)
//   Model +Z (chest front) -> points toward OFF-SIDE / COVER (+X in stadium!)
//   So gazing toward [+1, -0.06, 0.22] looks squarely down the pitch at the bowler!

const REST_FOOT_Y = 0.124;

// Classic balanced right-handed Indian international batting stance:
//   - Shoulder-width feet near popping crease, knees softly flexed (~18 deg)
//   - Hips dropped -0.14m, progressive athletic forward hinge (spine -> chest)
//   - Top (left) hand sits higher on the handle (~0.095m above bottom/right hand)
//   - High bent front (left) elbow toward bowler/extra-cover, relaxed bottom elbow near hip
//   - Bat face square toward bowler (+X), toe resting just above crease (~0.06m)
const STANCE_BASE: Omit<WorldIKKeyframe, 'time'> = {
  hipPos: [0.0, -0.105, -0.01],
  hipYaw: 0.04,
  spineRot: [0.22, 0.06, -0.02],
  chestRot: [0.33, 0.1, -0.02],
  headLookWorld: [1.0, -0.06, 0.26],
  leftFoot: [0.185, REST_FOOT_Y, 0.04],
  rightFoot: [-0.185, REST_FOOT_Y, -0.03],
  leftFootYaw: 0.26,
  rightFootYaw: 0.08,
  leftKneePole: [0.19, 0.52, 0.85],
  rightKneePole: [-0.19, 0.52, 0.85],
  batGripTop: [0.03, 1.01, 0.23],
  batShaftDir: [-0.14, -0.97, -0.18],
  batFaceNormal: [0.95, -0.14, 0.24],
  handSpacing: 0.09,
  leftElbowPole: [0.7, 0.26, 0.55],
  rightElbowPole: [-0.66, -0.22, 0.36],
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
        hipPos: [0, -0.025, 0],
        spineRot: [0.03, 0, 0],
        chestRot: [0.05, 0, 0],
        leftFoot: [0.15, REST_FOOT_Y, -0.02],
        rightFoot: [-0.15, REST_FOOT_Y, -0.02],
        leftFootYaw: 0.12,
        rightFootYaw: -0.12,
        leftKneePole: [0.18, 0.5, 0.82],
        rightKneePole: [-0.18, 0.5, 0.82],
        leftHandTarget: [0.26, 1.0, 0.09],
        rightHandTarget: [-0.26, 1.0, 0.09],
        leftElbowPole: [0.85, -0.1, -0.35],
        rightElbowPole: [-0.85, -0.1, -0.35],
        levelFeet: true,
      },
      {
        time: 1.5,
        hipPos: [0, -0.038, 0.006],
        spineRot: [0.05, 0.02, 0],
        chestRot: [0.07, 0.02, 0],
        leftFoot: [0.15, REST_FOOT_Y, -0.02],
        rightFoot: [-0.15, REST_FOOT_Y, -0.02],
        leftFootYaw: 0.12,
        rightFootYaw: -0.12,
        leftKneePole: [0.18, 0.5, 0.82],
        rightKneePole: [-0.18, 0.5, 0.82],
        leftHandTarget: [0.26, 0.99, 0.11],
        rightHandTarget: [-0.26, 0.99, 0.11],
        leftElbowPole: [0.85, -0.1, -0.35],
        rightElbowPole: [-0.85, -0.1, -0.35],
        levelFeet: true,
      },
      {
        time: 3.0,
        hipPos: [0, -0.025, 0],
        spineRot: [0.03, 0, 0],
        chestRot: [0.05, 0, 0],
        leftFoot: [0.15, REST_FOOT_Y, -0.02],
        rightFoot: [-0.15, REST_FOOT_Y, -0.02],
        leftFootYaw: 0.12,
        rightFootYaw: -0.12,
        leftKneePole: [0.18, 0.5, 0.82],
        rightKneePole: [-0.18, 0.5, 0.82],
        leftHandTarget: [0.26, 1.0, 0.09],
        rightHandTarget: [-0.26, 1.0, 0.09],
        leftElbowPole: [0.85, -0.1, -0.35],
        rightElbowPole: [-0.85, -0.1, -0.35],
        levelFeet: true,
      },
    ],
  },

  batting: {
    duration: 2.2,
    keyframes: [
      mergeKF(STANCE_BASE, 0.0),
      // Gentle rhythmic bat tap (classic crease routine)
      mergeKF(STANCE_BASE, 0.55, {
        hipPos: [0.0, -0.168, -0.015],
        spineRot: [0.26, 0.06, -0.02],
        chestRot: [0.38, 0.1, -0.02],
        batGripTop: [0.01, 0.99, 0.26],
        batShaftDir: [-0.2, -0.95, -0.18],
      }),
      mergeKF(STANCE_BASE, 1.05, {
        hipPos: [0.0, -0.152, -0.02],
        batGripTop: [0.01, 0.93, 0.24],
        batShaftDir: [-0.12, -0.98, -0.15],
      }),
      mergeKF(STANCE_BASE, 1.6, {
        hipPos: [0.0, -0.162, -0.016],
        batGripTop: [0.01, 0.97, 0.25],
        batShaftDir: [-0.17, -0.96, -0.17],
      }),
      mergeKF(STANCE_BASE, 2.2),
    ],
  },

  batting_stance: {
    duration: 2.2,
    keyframes: [
      mergeKF(STANCE_BASE, 0.0),
      mergeKF(STANCE_BASE, 0.55, {
        hipPos: [0.0, -0.168, -0.015],
        spineRot: [0.26, 0.06, -0.02],
        chestRot: [0.38, 0.1, -0.02],
        batGripTop: [0.01, 0.99, 0.26],
        batShaftDir: [-0.2, -0.95, -0.18],
      }),
      mergeKF(STANCE_BASE, 1.05, {
        hipPos: [0.0, -0.152, -0.02],
        batGripTop: [0.01, 0.93, 0.24],
        batShaftDir: [-0.12, -0.98, -0.15],
      }),
      mergeKF(STANCE_BASE, 1.6, {
        hipPos: [0.0, -0.162, -0.016],
        batGripTop: [0.01, 0.97, 0.25],
        batShaftDir: [-0.17, -0.96, -0.17],
      }),
      mergeKF(STANCE_BASE, 2.2),
    ],
  },

  // Bat preparation / trigger crouch before delivery
  ready_position: {
    duration: 1.6,
    keyframes: [
      mergeKF(STANCE_BASE, 0.0, {
        hipPos: [-0.02, -0.165, -0.01],
        spineRot: [0.26, 0.06, -0.03],
        chestRot: [0.4, 0.1, -0.03],
        batGripTop: [0.01, 1.01, 0.26],
        batShaftDir: [-0.42, -0.88, -0.2],
        batFaceNormal: [0.88, -0.4, 0.24],
      }),
      mergeKF(STANCE_BASE, 0.8, {
        hipPos: [-0.03, -0.18, 0.0],
        spineRot: [0.28, 0.06, -0.03],
        chestRot: [0.42, 0.1, -0.03],
        batGripTop: [0.0, 1.05, 0.27],
        batShaftDir: [-0.52, -0.82, -0.22],
        batFaceNormal: [0.84, -0.48, 0.24],
      }),
      mergeKF(STANCE_BASE, 1.6, {
        hipPos: [-0.02, -0.165, -0.01],
        spineRot: [0.26, 0.06, -0.03],
        chestRot: [0.4, 0.1, -0.03],
        batGripTop: [0.01, 1.01, 0.26],
        batShaftDir: [-0.42, -0.88, -0.2],
        batFaceNormal: [0.88, -0.4, 0.24],
      }),
    ],
  },

  walk: {
    duration: 1.1,
    keyframes: [
      {
        time: 0.0,
        hipPos: [0, -0.025, 0],
        spineRot: [0.04, 0.04, 0],
        chestRot: [0.06, 0.06, 0],
        leftFoot: [0.14, REST_FOOT_Y, 0.26],
        rightFoot: [-0.14, REST_FOOT_Y, -0.22],
        leftHandTarget: [0.25, 0.95, -0.14],
        rightHandTarget: [-0.25, 0.96, 0.18],
        leftElbowPole: [0.85, -0.1, -0.35],
        rightElbowPole: [-0.85, -0.1, -0.35],
        levelFeet: true,
      },
      {
        time: 0.275,
        hipPos: [0, -0.005, 0],
        spineRot: [0.04, 0, 0],
        chestRot: [0.06, 0, 0],
        leftFoot: [0.14, REST_FOOT_Y, 0.02],
        rightFoot: [-0.14, REST_FOOT_Y + 0.055, 0.0],
        leftHandTarget: [0.25, 0.94, 0.04],
        rightHandTarget: [-0.25, 0.94, 0.04],
        leftElbowPole: [0.85, -0.1, -0.35],
        rightElbowPole: [-0.85, -0.1, -0.35],
        levelFeet: true,
      },
      {
        time: 0.55,
        hipPos: [0, -0.025, 0],
        spineRot: [0.04, -0.04, 0],
        chestRot: [0.06, -0.06, 0],
        leftFoot: [0.14, REST_FOOT_Y, -0.22],
        rightFoot: [-0.14, REST_FOOT_Y, 0.26],
        leftHandTarget: [0.25, 0.96, 0.18],
        rightHandTarget: [-0.25, 0.95, -0.14],
        leftElbowPole: [0.85, -0.1, -0.35],
        rightElbowPole: [-0.85, -0.1, -0.35],
        levelFeet: true,
      },
      {
        time: 0.825,
        hipPos: [0, -0.005, 0],
        spineRot: [0.04, 0, 0],
        chestRot: [0.06, 0, 0],
        leftFoot: [0.14, REST_FOOT_Y + 0.055, 0.0],
        rightFoot: [-0.14, REST_FOOT_Y, 0.02],
        leftHandTarget: [0.25, 0.94, 0.04],
        rightHandTarget: [-0.25, 0.94, 0.04],
        leftElbowPole: [0.85, -0.1, -0.35],
        rightElbowPole: [-0.85, -0.1, -0.35],
        levelFeet: true,
      },
      {
        time: 1.1,
        hipPos: [0, -0.025, 0],
        spineRot: [0.04, 0.04, 0],
        chestRot: [0.06, 0.06, 0],
        leftFoot: [0.14, REST_FOOT_Y, 0.26],
        rightFoot: [-0.14, REST_FOOT_Y, -0.22],
        leftHandTarget: [0.25, 0.95, -0.14],
        rightHandTarget: [-0.25, 0.96, 0.18],
        leftElbowPole: [0.85, -0.1, -0.35],
        rightElbowPole: [-0.85, -0.1, -0.35],
        levelFeet: true,
      },
    ],
  },

  run: {
    duration: 0.68,
    keyframes: [
      {
        time: 0.0,
        hipPos: [0, -0.06, 0],
        spineRot: [0.16, 0.08, 0],
        chestRot: [0.24, 0.12, 0],
        leftFoot: [0.14, REST_FOOT_Y + 0.04, 0.34],
        rightFoot: [-0.14, REST_FOOT_Y + 0.11, -0.32],
        leftHandTarget: [0.26, 1.08, -0.16],
        rightHandTarget: [-0.26, 1.16, 0.30],
        leftElbowPole: [0.85, -0.2, -0.45],
        rightElbowPole: [-0.85, -0.2, -0.45],
      },
      {
        time: 0.17,
        hipPos: [0, 0.01, 0],
        spineRot: [0.14, 0, 0],
        chestRot: [0.22, 0, 0],
        leftFoot: [0.14, REST_FOOT_Y, 0.02],
        rightFoot: [-0.14, REST_FOOT_Y + 0.16, -0.08],
        leftHandTarget: [0.26, 1.08, 0.06],
        rightHandTarget: [-0.26, 1.08, 0.06],
        leftElbowPole: [0.85, -0.2, -0.45],
        rightElbowPole: [-0.85, -0.2, -0.45],
      },
      {
        time: 0.34,
        hipPos: [0, -0.06, 0],
        spineRot: [0.16, -0.08, 0],
        chestRot: [0.24, -0.12, 0],
        leftFoot: [0.14, REST_FOOT_Y + 0.11, -0.32],
        rightFoot: [-0.14, REST_FOOT_Y + 0.04, 0.34],
        leftHandTarget: [0.26, 1.16, 0.30],
        rightHandTarget: [-0.26, 1.08, -0.16],
        leftElbowPole: [0.85, -0.2, -0.45],
        rightElbowPole: [-0.85, -0.2, -0.45],
      },
      {
        time: 0.51,
        hipPos: [0, 0.01, 0],
        spineRot: [0.14, 0, 0],
        chestRot: [0.22, 0, 0],
        leftFoot: [0.14, REST_FOOT_Y + 0.16, -0.08],
        rightFoot: [-0.14, REST_FOOT_Y, 0.02],
        leftHandTarget: [0.26, 1.08, 0.06],
        rightHandTarget: [-0.26, 1.08, 0.06],
        leftElbowPole: [0.85, -0.2, -0.45],
        rightElbowPole: [-0.85, -0.2, -0.45],
      },
      {
        time: 0.68,
        hipPos: [0, -0.06, 0],
        spineRot: [0.16, 0.08, 0],
        chestRot: [0.24, 0.12, 0],
        leftFoot: [0.14, REST_FOOT_Y + 0.04, 0.34],
        rightFoot: [-0.14, REST_FOOT_Y + 0.11, -0.32],
        leftHandTarget: [0.26, 1.08, -0.16],
        rightHandTarget: [-0.26, 1.16, 0.30],
        leftElbowPole: [0.85, -0.2, -0.45],
        rightElbowPole: [-0.85, -0.2, -0.45],
      },
    ],
  },

  front_foot_defence: {
    duration: 1.25,
    keyframes: [
      mergeKF(STANCE_BASE, 0.0),
      // Backlift toward first slip
      mergeKF(STANCE_BASE, 0.3, {
        hipPos: [-0.02, -0.14, -0.02],
        spineRot: [0.22, -0.06, -0.02],
        chestRot: [0.34, -0.1, -0.04],
        batGripTop: [-0.04, 1.08, 0.24],
        batShaftDir: [-0.66, -0.72, -0.2],
        batFaceNormal: [0.76, -0.62, 0.18],
        leftElbowPole: [0.55, 0.38, 0.65],
        rightElbowPole: [-0.68, -0.12, 0.32],
      }),
      // Forward stride & straight vertical dead-bat wall right beside front pad
      mergeKF(STANCE_BASE, 0.62, {
        hipPos: [0.16, -0.22, 0.04],
        hipYaw: 0.12,
        spineRot: [0.28, 0.14, -0.06],
        chestRot: [0.42, 0.2, -0.08],
        headLookWorld: [1.0, -0.18, 0.22],
        leftFoot: [0.44, REST_FOOT_Y, 0.09],
        rightFoot: [-0.2, REST_FOOT_Y, -0.04],
        leftFootYaw: 0.38,
        rightFootYaw: 0.12,
        batGripTop: [0.26, 0.94, 0.26],
        batShaftDir: [0.1, -0.99, 0.03],
        batFaceNormal: [0.98, 0.12, 0.16],
        leftElbowPole: [0.85, 0.55, 0.38],
        rightElbowPole: [-0.45, -0.18, 0.45],
      }),
      // Brief hold at block before smooth recovery
      mergeKF(STANCE_BASE, 0.92, {
        hipPos: [0.13, -0.2, 0.03],
        hipYaw: 0.1,
        spineRot: [0.26, 0.12, -0.05],
        chestRot: [0.39, 0.18, -0.06],
        leftFoot: [0.4, REST_FOOT_Y, 0.08],
        rightFoot: [-0.2, REST_FOOT_Y, -0.04],
        batGripTop: [0.22, 0.95, 0.26],
        batShaftDir: [0.06, -0.99, 0.02],
        batFaceNormal: [0.98, 0.08, 0.16],
      }),
      mergeKF(STANCE_BASE, 1.25),
    ],
  },

  back_foot_defence: {
    duration: 1.2,
    keyframes: [
      mergeKF(STANCE_BASE, 0.0),
      mergeKF(STANCE_BASE, 0.3, {
        hipPos: [-0.08, -0.13, -0.03],
        spineRot: [0.16, 0.02, 0.0],
        chestRot: [0.24, 0.04, 0.0],
        leftFoot: [0.18, REST_FOOT_Y, 0.03],
        rightFoot: [-0.3, REST_FOOT_Y, -0.05],
        batGripTop: [-0.06, 1.12, 0.24],
        batShaftDir: [-0.62, -0.76, -0.15],
        batFaceNormal: [0.8, -0.58, 0.16],
      }),
      mergeKF(STANCE_BASE, 0.68, {
        hipPos: [-0.12, -0.12, -0.04],
        spineRot: [0.14, 0.12, 0.02],
        chestRot: [0.22, 0.18, 0.02],
        leftFoot: [0.16, REST_FOOT_Y, 0.02],
        rightFoot: [-0.32, REST_FOOT_Y, -0.06],
        batGripTop: [-0.04, 1.06, 0.24],
        batShaftDir: [-0.08, -0.99, 0.02],
        batFaceNormal: [0.98, -0.08, 0.16],
      }),
      mergeKF(STANCE_BASE, 1.2),
    ],
  },

  cover_drive: {
    duration: 1.45,
    keyframes: [
      mergeKF(STANCE_BASE, 0.0),
      // Classic high coiled backlift
      mergeKF(STANCE_BASE, 0.32, {
        hipPos: [-0.02, -0.14, -0.02],
        hipYaw: -0.06,
        spineRot: [0.2, -0.1, -0.04],
        chestRot: [0.3, -0.18, -0.06],
        batGripTop: [-0.08, 1.12, 0.22],
        batShaftDir: [-0.82, -0.52, -0.22],
        batFaceNormal: [0.56, -0.8, 0.2],
        leftElbowPole: [0.55, 0.35, 0.68],
        rightElbowPole: [-0.72, 0.0, 0.28],
      }),
      // Crisp front-foot drive impact through extra-cover
      mergeKF(STANCE_BASE, 0.62, {
        hipPos: [0.18, -0.22, 0.06],
        hipYaw: 0.14,
        spineRot: [0.28, 0.16, -0.08],
        chestRot: [0.42, 0.24, -0.1],
        headLookWorld: [0.92, -0.15, 0.36],
        leftFoot: [0.48, REST_FOOT_Y, 0.14],
        rightFoot: [-0.21, REST_FOOT_Y, -0.05],
        leftFootYaw: 0.48,
        rightFootYaw: 0.16,
        batGripTop: [0.28, 0.96, 0.29],
        batShaftDir: [0.22, -0.93, 0.26],
        batFaceNormal: [0.89, 0.24, 0.38],
        leftElbowPole: [0.82, 0.55, 0.48],
        rightElbowPole: [-0.4, -0.18, 0.48],
      }),
      // Flowing high-elbow follow-through over front shoulder
      mergeKF(STANCE_BASE, 0.98, {
        hipPos: [0.16, -0.17, 0.05],
        hipYaw: 0.22,
        spineRot: [0.12, 0.24, -0.04],
        chestRot: [0.18, 0.36, -0.06],
        headLookWorld: [0.88, 0.0, 0.46],
        leftFoot: [0.46, REST_FOOT_Y, 0.13],
        rightFoot: [-0.21, REST_FOOT_Y, -0.05],
        leftFootYaw: 0.48,
        rightFootYaw: 0.18,
        batGripTop: [0.3, 1.36, 0.28],
        batShaftDir: [0.36, 0.88, 0.28],
        batFaceNormal: [0.85, -0.35, -0.38],
        leftElbowPole: [0.78, 0.55, 0.45],
        rightElbowPole: [-0.2, 0.25, 0.65],
      }),
      mergeKF(STANCE_BASE, 1.45),
    ],
  },

  straight_drive: {
    duration: 1.4,
    keyframes: [
      mergeKF(STANCE_BASE, 0.0),
      mergeKF(STANCE_BASE, 0.3, {
        hipPos: [-0.02, -0.14, -0.02],
        hipYaw: -0.04,
        spineRot: [0.22, -0.08, -0.04],
        chestRot: [0.32, -0.14, -0.05],
        batGripTop: [-0.06, 1.12, 0.22],
        batShaftDir: [-0.84, -0.5, -0.12],
        batFaceNormal: [0.54, -0.84, 0.12],
      }),
      mergeKF(STANCE_BASE, 0.6, {
        hipPos: [0.18, -0.21, 0.03],
        hipYaw: 0.1,
        spineRot: [0.26, 0.1, -0.06],
        chestRot: [0.4, 0.18, -0.08],
        headLookWorld: [1.0, -0.12, 0.14],
        leftFoot: [0.48, REST_FOOT_Y, 0.06],
        rightFoot: [-0.21, REST_FOOT_Y, -0.04],
        leftFootYaw: 0.32,
        rightFootYaw: 0.1,
        batGripTop: [0.28, 0.96, 0.24],
        batShaftDir: [0.18, -0.98, 0.06],
        batFaceNormal: [0.97, 0.18, 0.14],
        leftElbowPole: [0.85, 0.55, 0.4],
      }),
      mergeKF(STANCE_BASE, 0.96, {
        hipPos: [0.16, -0.16, 0.02],
        hipYaw: 0.16,
        spineRot: [0.1, 0.16, -0.03],
        chestRot: [0.14, 0.26, -0.04],
        headLookWorld: [1.0, 0.05, 0.1],
        leftFoot: [0.46, REST_FOOT_Y, 0.06],
        rightFoot: [-0.21, REST_FOOT_Y, -0.04],
        batGripTop: [0.3, 1.38, 0.2],
        batShaftDir: [0.42, 0.9, 0.06],
        batFaceNormal: [0.9, -0.42, 0.08],
        leftElbowPole: [0.75, 0.6, 0.38],
        rightElbowPole: [-0.2, 0.25, 0.6],
      }),
      mergeKF(STANCE_BASE, 1.4),
    ],
  },

  pull_shot: {
    duration: 1.32,
    keyframes: [
      mergeKF(STANCE_BASE, 0.0),
      // Weight shifts back, hands load high beside right shoulder
      mergeKF(STANCE_BASE, 0.3, {
        hipPos: [-0.1, -0.13, -0.03],
        hipYaw: -0.08,
        spineRot: [0.08, -0.14, 0.0],
        chestRot: [0.12, -0.24, 0.0],
        leftFoot: [0.22, REST_FOOT_Y, 0.05],
        rightFoot: [-0.28, REST_FOOT_Y, -0.05],
        batGripTop: [-0.14, 1.24, 0.2],
        batShaftDir: [-0.62, 0.56, 0.54],
        batFaceNormal: [0.68, 0.62, 0.36],
        leftElbowPole: [0.4, 0.35, 0.72],
        rightElbowPole: [-0.75, 0.15, 0.22],
      }),
      // Crisp horizontal cross-bat swing rotating hips open to mid-wicket
      mergeKF(STANCE_BASE, 0.6, {
        hipPos: [-0.08, -0.15, -0.02],
        hipYaw: 0.42,
        spineRot: [0.1, 0.46, 0.04],
        chestRot: [0.14, 0.64, 0.06],
        headLookWorld: [0.82, 0.0, -0.56],
        leftFoot: [0.2, REST_FOOT_Y, 0.04],
        rightFoot: [-0.26, REST_FOOT_Y, -0.04],
        leftFootYaw: 0.65,
        rightFootYaw: 0.35,
        batGripTop: [0.12, 1.2, 0.12],
        batShaftDir: [0.76, 0.14, -0.62],
        batFaceNormal: [0.58, -0.35, 0.74],
        leftElbowPole: [0.65, 0.25, 0.65],
        rightElbowPole: [-0.55, 0.18, 0.55],
      }),
      // Follow-through wrapped neatly around left shoulder
      mergeKF(STANCE_BASE, 0.94, {
        hipPos: [-0.06, -0.14, -0.02],
        hipYaw: 0.52,
        spineRot: [0.06, 0.58, 0.06],
        chestRot: [0.1, 0.78, 0.08],
        headLookWorld: [0.64, 0.04, -0.76],
        leftFoot: [0.2, REST_FOOT_Y, 0.04],
        rightFoot: [-0.26, REST_FOOT_Y, -0.04],
        batGripTop: [0.06, 1.24, -0.1],
        batShaftDir: [-0.36, 0.34, -0.86],
        batFaceNormal: [0.68, -0.52, -0.5],
      }),
      mergeKF(STANCE_BASE, 1.32),
    ],
  },

  cut_shot: {
    duration: 1.24,
    keyframes: [
      mergeKF(STANCE_BASE, 0.0),
      // Step back and open wrists high outside off-stump
      mergeKF(STANCE_BASE, 0.28, {
        hipPos: [-0.08, -0.12, -0.04],
        hipYaw: -0.14,
        spineRot: [0.16, -0.14, -0.02],
        chestRot: [0.24, -0.24, -0.04],
        leftFoot: [0.18, REST_FOOT_Y, 0.02],
        rightFoot: [-0.28, REST_FOOT_Y, -0.06],
        batGripTop: [-0.08, 1.16, 0.2],
        batShaftDir: [-0.74, -0.32, -0.58],
        batFaceNormal: [0.52, -0.78, 0.34],
      }),
      // Crisp horizontal slashing cut toward backward point / off-side
      mergeKF(STANCE_BASE, 0.56, {
        hipPos: [-0.06, -0.16, 0.04],
        hipYaw: 0.12,
        spineRot: [0.24, 0.22, 0.02],
        chestRot: [0.36, 0.34, 0.04],
        headLookWorld: [0.68, -0.12, 0.72],
        leftFoot: [0.18, REST_FOOT_Y, 0.02],
        rightFoot: [-0.28, REST_FOOT_Y, -0.04],
        batGripTop: [0.06, 1.0, 0.34],
        batShaftDir: [-0.26, -0.24, 0.93],
        batFaceNormal: [0.65, -0.45, 0.6],
        leftElbowPole: [0.65, 0.35, 0.62],
        rightElbowPole: [-0.62, 0.12, 0.44],
      }),
      // Follow-through sweeping cleanly across toward extra cover
      mergeKF(STANCE_BASE, 0.88, {
        hipPos: [-0.04, -0.14, 0.04],
        hipYaw: 0.22,
        spineRot: [0.16, 0.32, 0.04],
        chestRot: [0.24, 0.44, 0.06],
        batGripTop: [0.22, 1.08, 0.32],
        batShaftDir: [0.56, 0.14, 0.82],
        batFaceNormal: [0.72, -0.4, -0.56],
      }),
      mergeKF(STANCE_BASE, 1.24),
    ],
  },

  hook_shot: {
    duration: 1.3,
    keyframes: [
      mergeKF(STANCE_BASE, 0.0),
      mergeKF(STANCE_BASE, 0.3, {
        hipPos: [-0.12, -0.12, -0.04],
        hipYaw: -0.08,
        spineRot: [-0.06, -0.18, -0.02],
        chestRot: [-0.08, -0.28, -0.03],
        batGripTop: [-0.14, 1.34, 0.16],
        batShaftDir: [-0.58, 0.68, 0.44],
        batFaceNormal: [0.66, 0.68, 0.3],
      }),
      mergeKF(STANCE_BASE, 0.6, {
        hipPos: [-0.1, -0.13, -0.02],
        hipYaw: 0.46,
        spineRot: [-0.04, 0.5, 0.05],
        chestRot: [-0.06, 0.68, 0.08],
        headLookWorld: [0.76, 0.14, -0.62],
        batGripTop: [0.08, 1.38, 0.1],
        batShaftDir: [0.72, 0.42, -0.56],
        batFaceNormal: [0.58, -0.45, 0.68],
      }),
      mergeKF(STANCE_BASE, 0.94, {
        hipPos: [-0.08, -0.12, -0.02],
        hipYaw: 0.56,
        spineRot: [-0.04, 0.62, 0.06],
        chestRot: [-0.06, 0.82, 0.08],
        batGripTop: [0.04, 1.4, -0.12],
        batShaftDir: [-0.32, 0.46, -0.82],
        batFaceNormal: [0.68, -0.55, -0.48],
      }),
      mergeKF(STANCE_BASE, 1.3),
    ],
  },

  sweep: {
    duration: 1.35,
    keyframes: [
      mergeKF(STANCE_BASE, 0.0),
      mergeKF(STANCE_BASE, 0.36, {
        hipPos: [0.08, -0.32, 0.04],
        spineRot: [0.28, -0.12, -0.04],
        chestRot: [0.42, -0.2, -0.06],
        leftFoot: [0.4, REST_FOOT_Y, 0.08],
        rightFoot: [-0.24, REST_FOOT_Y, -0.08],
        batGripTop: [0.02, 0.86, 0.28],
        batShaftDir: [-0.74, -0.42, 0.52],
        batFaceNormal: [0.56, 0.2, 0.8],
      }),
      mergeKF(STANCE_BASE, 0.72, {
        hipPos: [0.1, -0.34, 0.05],
        hipYaw: 0.36,
        spineRot: [0.28, 0.46, 0.06],
        chestRot: [0.42, 0.62, 0.08],
        leftFoot: [0.4, REST_FOOT_Y, 0.08],
        rightFoot: [-0.24, REST_FOOT_Y, -0.08],
        batGripTop: [0.24, 0.84, 0.22],
        batShaftDir: [0.7, -0.34, -0.62],
        batFaceNormal: [0.56, -0.24, 0.78],
      }),
      mergeKF(STANCE_BASE, 1.35),
    ],
  },

  reverse_sweep: {
    duration: 1.35,
    keyframes: [
      mergeKF(STANCE_BASE, 0.0),
      mergeKF(STANCE_BASE, 0.36, {
        hipPos: [0.08, -0.32, 0.04],
        spineRot: [0.28, 0.24, 0.04],
        chestRot: [0.42, 0.36, 0.06],
        leftFoot: [0.38, REST_FOOT_Y, 0.08],
        rightFoot: [-0.24, REST_FOOT_Y, -0.08],
        batGripTop: [0.22, 0.86, 0.24],
        batShaftDir: [0.66, -0.4, -0.62],
        batFaceNormal: [0.6, 0.1, -0.78],
      }),
      mergeKF(STANCE_BASE, 0.72, {
        hipPos: [0.1, -0.32, 0.06],
        spineRot: [0.28, -0.24, -0.06],
        chestRot: [0.42, -0.38, -0.08],
        leftFoot: [0.38, REST_FOOT_Y, 0.08],
        rightFoot: [-0.24, REST_FOOT_Y, -0.08],
        batGripTop: [0.04, 0.86, 0.32],
        batShaftDir: [-0.62, -0.3, 0.72],
        batFaceNormal: [0.62, -0.1, 0.78],
      }),
      mergeKF(STANCE_BASE, 1.35),
    ],
  },

  duck: {
    duration: 1.15,
    keyframes: [
      mergeKF(STANCE_BASE, 0.0),
      mergeKF(STANCE_BASE, 0.34, {
        hipPos: [-0.06, -0.34, -0.06],
        hipYaw: 0.0,
        spineRot: [0.48, -0.04, 0.04],
        chestRot: [0.64, -0.08, 0.06],
        headLookWorld: [0.95, -0.22, 0.32],
        leftFoot: [0.24, REST_FOOT_Y, 0.06],
        rightFoot: [-0.26, REST_FOOT_Y, -0.08],
        batGripTop: [-0.08, 0.78, 0.16],
        batShaftDir: [-0.66, -0.7, -0.26],
        batFaceNormal: [0.68, -0.68, 0.26],
      }),
      mergeKF(STANCE_BASE, 0.72, {
        hipPos: [-0.05, -0.32, -0.05],
        hipYaw: 0.02,
        spineRot: [0.44, -0.02, 0.03],
        chestRot: [0.58, -0.05, 0.04],
        headLookWorld: [0.98, -0.18, 0.28],
        leftFoot: [0.23, REST_FOOT_Y, 0.06],
        rightFoot: [-0.25, REST_FOOT_Y, -0.08],
        batGripTop: [-0.06, 0.82, 0.18],
        batShaftDir: [-0.58, -0.78, -0.24],
        batFaceNormal: [0.74, -0.62, 0.24],
      }),
      mergeKF(STANCE_BASE, 1.15),
    ],
  },

  lofted_shot: {
    duration: 1.4,
    keyframes: [
      mergeKF(STANCE_BASE, 0.0),
      mergeKF(STANCE_BASE, 0.3, {
        hipPos: [-0.04, -0.15, -0.03],
        hipYaw: -0.08,
        spineRot: [0.2, -0.18, -0.04],
        chestRot: [0.3, -0.28, -0.06],
        batGripTop: [-0.08, 1.06, 0.22],
        batShaftDir: [-0.88, -0.36, -0.24],
        batFaceNormal: [0.42, -0.88, 0.18],
      }),
      mergeKF(STANCE_BASE, 0.6, {
        hipPos: [0.16, -0.19, 0.06],
        hipYaw: 0.2,
        spineRot: [0.16, 0.22, -0.04],
        chestRot: [0.24, 0.32, -0.05],
        leftFoot: [0.46, REST_FOOT_Y, 0.12],
        rightFoot: [-0.2, REST_FOOT_Y, -0.05],
        batGripTop: [0.26, 1.08, 0.24],
        batShaftDir: [0.54, -0.8, 0.22],
        batFaceNormal: [0.78, 0.56, 0.24],
      }),
      mergeKF(STANCE_BASE, 0.96, {
        hipPos: [0.15, -0.12, 0.04],
        hipYaw: 0.28,
        spineRot: [-0.06, 0.32, 0.02],
        chestRot: [-0.1, 0.44, 0.04],
        headLookWorld: [1.0, 0.24, 0.12],
        leftFoot: [0.44, REST_FOOT_Y, 0.12],
        rightFoot: [-0.2, REST_FOOT_Y, -0.05],
        batGripTop: [0.24, 1.46, 0.2],
        batShaftDir: [0.22, 0.95, 0.18],
        batFaceNormal: [0.95, -0.24, 0.18],
      }),
      mergeKF(STANCE_BASE, 1.4),
    ],
  },

  follow_through: {
    duration: 1.2,
    keyframes: [
      mergeKF(STANCE_BASE, 0.0),
      mergeKF(STANCE_BASE, 0.42, {
        hipPos: [0.15, -0.15, 0.05],
        hipYaw: 0.22,
        spineRot: [-0.02, 0.24, 0.02],
        chestRot: [-0.04, 0.34, 0.04],
        leftFoot: [0.44, REST_FOOT_Y, 0.12],
        rightFoot: [-0.21, REST_FOOT_Y, -0.05],
        batGripTop: [0.32, 1.42, 0.24],
        batShaftDir: [0.3, 0.92, 0.22],
        batFaceNormal: [0.92, -0.34, 0.18],
      }),
      mergeKF(STANCE_BASE, 0.85, {
        hipPos: [0.13, -0.14, 0.04],
        hipYaw: 0.2,
        spineRot: [0.0, 0.22, 0.02],
        chestRot: [0.0, 0.32, 0.03],
        leftFoot: [0.42, REST_FOOT_Y, 0.11],
        rightFoot: [-0.21, REST_FOOT_Y, -0.05],
        batGripTop: [0.3, 1.38, 0.24],
        batShaftDir: [0.28, 0.94, 0.18],
        batFaceNormal: [0.94, -0.3, 0.16],
      }),
      mergeKF(STANCE_BASE, 1.2),
    ],
  },

  celebration: {
    duration: 1.6,
    keyframes: [
      {
        time: 0.0,
        hipPos: [0, -0.03, 0],
        spineRot: [-0.04, 0, 0],
        chestRot: [-0.08, 0, 0],
        leftFoot: [0.18, REST_FOOT_Y, 0],
        rightFoot: [-0.18, REST_FOOT_Y, 0],
        leftHandTarget: [0.32, 1.82, 0.16],
        rightHandTarget: [-0.32, 1.84, 0.16],
        leftElbowPole: [0.7, 0.3, 0.25],
        rightElbowPole: [-0.7, 0.3, 0.25],
        levelFeet: true,
      },
      {
        time: 0.4,
        hipPos: [0, 0.05, 0],
        spineRot: [-0.06, 0.06, 0],
        chestRot: [-0.12, 0.08, 0],
        leftFoot: [0.18, REST_FOOT_Y + 0.05, 0],
        rightFoot: [-0.18, REST_FOOT_Y + 0.05, 0],
        leftHandTarget: [0.35, 1.9, 0.18],
        rightHandTarget: [-0.35, 1.92, 0.18],
        leftElbowPole: [0.7, 0.4, 0.25],
        rightElbowPole: [-0.7, 0.4, 0.25],
        levelFeet: true,
      },
      {
        time: 0.8,
        hipPos: [0, -0.04, 0],
        spineRot: [-0.02, -0.06, 0],
        chestRot: [-0.06, -0.08, 0],
        leftFoot: [0.18, REST_FOOT_Y, 0],
        rightFoot: [-0.18, REST_FOOT_Y, 0],
        leftHandTarget: [0.3, 1.76, 0.16],
        rightHandTarget: [-0.3, 1.78, 0.16],
        leftElbowPole: [0.7, 0.25, 0.25],
        rightElbowPole: [-0.7, 0.25, 0.25],
        levelFeet: true,
      },
      {
        time: 1.2,
        hipPos: [0, 0.04, 0],
        spineRot: [-0.05, 0.05, 0],
        chestRot: [-0.1, 0.06, 0],
        leftFoot: [0.18, REST_FOOT_Y + 0.04, 0],
        rightFoot: [-0.18, REST_FOOT_Y + 0.04, 0],
        leftHandTarget: [0.34, 1.88, 0.18],
        rightHandTarget: [-0.34, 1.9, 0.18],
        leftElbowPole: [0.7, 0.35, 0.25],
        rightElbowPole: [-0.7, 0.35, 0.25],
        levelFeet: true,
      },
      {
        time: 1.6,
        hipPos: [0, -0.03, 0],
        spineRot: [-0.04, 0, 0],
        chestRot: [-0.08, 0, 0],
        leftFoot: [0.18, REST_FOOT_Y, 0],
        rightFoot: [-0.18, REST_FOOT_Y, 0],
        leftHandTarget: [0.32, 1.82, 0.16],
        rightHandTarget: [-0.32, 1.84, 0.16],
        leftElbowPole: [0.7, 0.3, 0.25],
        rightElbowPole: [-0.7, 0.3, 0.25],
        levelFeet: true,
      },
    ],
  },

  bowling: {
    duration: 1.15,
    keyframes: [
      {
        time: 0.0,
        hipPos: [0, -0.05, 0],
        spineRot: [0.08, -0.22, 0],
        chestRot: [0.12, -0.34, 0],
        leftFoot: [0.16, REST_FOOT_Y, 0.28],
        rightFoot: [-0.16, REST_FOOT_Y, -0.22],
        leftHandTarget: [0.22, 1.54, 0.34],
        rightHandTarget: [-0.28, 1.24, -0.32],
        leftElbowPole: [0.8, 0.2, 0.2],
        rightElbowPole: [-0.8, 0.0, -0.4],
      },
      {
        time: 0.45,
        hipPos: [0, 0.01, 0.06],
        spineRot: [0.04, -0.32, 0.06],
        chestRot: [0.06, -0.48, 0.08],
        leftFoot: [0.18, REST_FOOT_Y + 0.06, 0.34],
        rightFoot: [-0.18, REST_FOOT_Y, -0.18],
        leftHandTarget: [0.24, 1.78, 0.22],
        rightHandTarget: [-0.26, 1.88, -0.1],
        leftElbowPole: [0.8, 0.3, 0.0],
        rightElbowPole: [-0.8, 0.3, -0.2],
      },
      {
        time: 0.8,
        hipPos: [0, -0.09, 0.14],
        spineRot: [0.2, 0.26, -0.06],
        chestRot: [0.3, 0.4, -0.08],
        leftFoot: [0.18, REST_FOOT_Y, 0.3],
        rightFoot: [-0.18, REST_FOOT_Y + 0.08, -0.12],
        leftHandTarget: [0.24, 1.05, -0.16],
        rightHandTarget: [-0.14, 1.44, 0.4],
        leftElbowPole: [0.8, -0.2, -0.3],
        rightElbowPole: [-0.7, 0.2, 0.2],
      },
      {
        time: 1.15,
        hipPos: [0, -0.05, 0],
        spineRot: [0.08, -0.22, 0],
        chestRot: [0.12, -0.34, 0],
        leftFoot: [0.16, REST_FOOT_Y, 0.28],
        rightFoot: [-0.16, REST_FOOT_Y, -0.22],
        leftHandTarget: [0.22, 1.54, 0.34],
        rightHandTarget: [-0.28, 1.24, -0.32],
        leftElbowPole: [0.8, 0.2, 0.2],
        rightElbowPole: [-0.8, 0.0, -0.4],
      },
    ],
  },

  // Compact side-on spin bowling gather, high pivot, smooth wrist-whip delivery
  bowling_spin: {
    duration: 1.25,
    keyframes: [
      {
        time: 0.0,
        hipPos: [0, -0.06, 0],
        hipYaw: -0.22,
        spineRot: [0.08, -0.18, 0.04],
        chestRot: [0.12, -0.28, 0.06],
        leftFoot: [0.18, REST_FOOT_Y, 0.18],
        rightFoot: [-0.18, REST_FOOT_Y, -0.18],
        leftHandTarget: [0.2, 1.44, 0.28],
        rightHandTarget: [-0.26, 1.16, -0.18],
        leftElbowPole: [0.8, 0.1, 0.2],
        rightElbowPole: [-0.8, -0.1, -0.35],
        levelFeet: true,
      },
      {
        time: 0.48,
        hipPos: [0, -0.02, 0.05],
        hipYaw: -0.35,
        spineRot: [0.04, -0.28, 0.08],
        chestRot: [0.06, -0.42, 0.1],
        leftFoot: [0.2, REST_FOOT_Y + 0.04, 0.28],
        rightFoot: [-0.18, REST_FOOT_Y, -0.14],
        leftHandTarget: [0.22, 1.66, 0.24],
        rightHandTarget: [-0.28, 1.76, -0.08],
        leftElbowPole: [0.8, 0.2, 0.05],
        rightElbowPole: [-0.8, 0.25, -0.15],
      },
      {
        time: 0.84,
        hipPos: [0, -0.08, 0.1],
        hipYaw: 0.24,
        spineRot: [0.18, 0.22, -0.05],
        chestRot: [0.26, 0.34, -0.06],
        leftFoot: [0.18, REST_FOOT_Y, 0.24],
        rightFoot: [-0.18, REST_FOOT_Y + 0.05, -0.1],
        leftHandTarget: [0.22, 1.08, -0.12],
        rightHandTarget: [-0.1, 1.38, 0.36],
        leftElbowPole: [0.8, -0.2, -0.25],
        rightElbowPole: [-0.7, 0.15, 0.2],
      },
      {
        time: 1.25,
        hipPos: [0, -0.05, 0],
        hipYaw: 0.0,
        spineRot: [0.08, 0.04, 0],
        chestRot: [0.12, 0.06, 0],
        leftFoot: [0.16, REST_FOOT_Y, 0.18],
        rightFoot: [-0.16, REST_FOOT_Y, -0.16],
        leftHandTarget: [0.24, 1.02, 0.08],
        rightHandTarget: [-0.24, 1.02, 0.08],
      },
    ],
  },

  catching: {
    duration: 2.0,
    keyframes: [
      {
        time: 0.0,
        hipPos: [0, -0.24, -0.02],
        spineRot: [0.28, 0, 0],
        chestRot: [0.44, 0, 0],
        leftFoot: [0.28, REST_FOOT_Y, 0.04],
        rightFoot: [-0.28, REST_FOOT_Y, 0.04],
        leftFootYaw: 0.22,
        rightFootYaw: -0.22,
        leftKneePole: [0.34, 0.46, 0.78],
        rightKneePole: [-0.34, 0.46, 0.78],
        leftHandTarget: [0.11, 0.91, 0.31],
        rightHandTarget: [-0.11, 0.91, 0.31],
        leftElbowPole: [0.7, 0.05, 0.25],
        rightElbowPole: [-0.7, 0.05, 0.25],
        levelFeet: true,
      },
      {
        time: 1.0,
        hipPos: [0, -0.265, -0.01],
        spineRot: [0.3, 0, 0],
        chestRot: [0.48, 0, 0],
        leftFoot: [0.28, REST_FOOT_Y, 0.04],
        rightFoot: [-0.28, REST_FOOT_Y, 0.04],
        leftFootYaw: 0.22,
        rightFootYaw: -0.22,
        leftKneePole: [0.34, 0.46, 0.78],
        rightKneePole: [-0.34, 0.46, 0.78],
        leftHandTarget: [0.11, 0.89, 0.33],
        rightHandTarget: [-0.11, 0.89, 0.33],
        leftElbowPole: [0.7, 0.05, 0.25],
        rightElbowPole: [-0.7, 0.05, 0.25],
        levelFeet: true,
      },
      {
        time: 2.0,
        hipPos: [0, -0.24, -0.02],
        spineRot: [0.28, 0, 0],
        chestRot: [0.44, 0, 0],
        leftFoot: [0.28, REST_FOOT_Y, 0.04],
        rightFoot: [-0.28, REST_FOOT_Y, 0.04],
        leftFootYaw: 0.22,
        rightFootYaw: -0.22,
        leftKneePole: [0.34, 0.46, 0.78],
        rightKneePole: [-0.34, 0.46, 0.78],
        leftHandTarget: [0.11, 0.91, 0.31],
        rightHandTarget: [-0.11, 0.91, 0.31],
        leftElbowPole: [0.7, 0.05, 0.25],
        rightElbowPole: [-0.7, 0.05, 0.25],
        levelFeet: true,
      },
    ],
  },

  throwing: {
    duration: 1.0,
    keyframes: [
      {
        time: 0.0,
        hipPos: [0, -0.06, 0],
        spineRot: [0.05, -0.28, 0],
        chestRot: [0.08, -0.44, 0],
        leftFoot: [0.2, REST_FOOT_Y, 0.22],
        rightFoot: [-0.2, REST_FOOT_Y, -0.2],
        leftHandTarget: [0.22, 1.46, 0.34],
        rightHandTarget: [-0.38, 1.58, -0.2],
        leftElbowPole: [0.7, 0.2, 0.2],
        rightElbowPole: [-0.8, 0.2, -0.3],
      },
      {
        time: 0.45,
        hipPos: [0, -0.1, 0.1],
        spineRot: [0.18, 0.24, 0],
        chestRot: [0.28, 0.38, 0],
        leftFoot: [0.2, REST_FOOT_Y, 0.26],
        rightFoot: [-0.2, REST_FOOT_Y, -0.18],
        leftHandTarget: [0.28, 1.02, -0.12],
        rightHandTarget: [-0.08, 1.52, 0.38],
        leftElbowPole: [0.7, -0.2, -0.2],
        rightElbowPole: [-0.7, 0.2, 0.2],
      },
      {
        time: 1.0,
        hipPos: [0, -0.015, 0],
        spineRot: [0.03, 0, 0],
        chestRot: [0.05, 0, 0],
        leftFoot: [0.15, REST_FOOT_Y, 0],
        rightFoot: [-0.15, REST_FOOT_Y, 0],
        leftHandTarget: [0.25, 0.94, 0.07],
        rightHandTarget: [-0.25, 0.94, 0.07],
        leftElbowPole: [0.85, -0.1, -0.35],
        rightElbowPole: [-0.85, -0.1, -0.35],
      },
    ],
  },

  diving: {
    duration: 1.1,
    keyframes: [
      {
        time: 0.0,
        hipPos: [0, -0.16, 0],
        spineRot: [0.18, 0, 0],
        chestRot: [0.28, 0, 0],
        leftFoot: [0.26, REST_FOOT_Y, 0],
        rightFoot: [-0.26, REST_FOOT_Y, 0],
        leftHandTarget: [0.2, 0.92, 0.34],
        rightHandTarget: [-0.2, 0.92, 0.34],
      },
      {
        time: 0.48,
        hipPos: [0.2, -0.42, 0.16],
        spineRot: [0.16, 0, -0.22],
        chestRot: [0.24, 0, -0.34],
        leftFoot: [0.16, REST_FOOT_Y + 0.14, -0.42],
        rightFoot: [-0.18, REST_FOOT_Y + 0.1, -0.38],
        leftHandTarget: [0.38, 1.12, 0.56],
        rightHandTarget: [0.22, 1.14, 0.56],
      },
      {
        time: 1.1,
        hipPos: [0, -0.02, 0],
        spineRot: [0.04, 0, 0],
        chestRot: [0.06, 0, 0],
        leftFoot: [0.16, REST_FOOT_Y, 0],
        rightFoot: [-0.16, REST_FOOT_Y, 0],
        leftHandTarget: [0.25, 0.94, 0.07],
        rightHandTarget: [-0.25, 0.94, 0.07],
      },
    ],
  },
};

/**
 * Analytic 2-bone Inverse Kinematics solver operating strictly in upright model space.
 * Rotates `upperBone` and `lowerBone` so `endBone` lands accurately on `targetPos`
 * while bending the middle joint (elbow / knee) toward `poleDir`.
 */
function solveTwoBoneIK(
  root: THREE.Object3D,
  upperBone: THREE.Bone,
  lowerBone: THREE.Bone,
  endBone: THREE.Bone,
  targetPos: THREE.Vector3,
  poleDir: THREE.Vector3,
): void {
  root.updateMatrixWorld(true);
  const pA = upperBone.getWorldPosition(new THREE.Vector3());
  const pB = lowerBone.getWorldPosition(new THREE.Vector3());
  const pC = endBone.getWorldPosition(new THREE.Vector3());

  const lenAB = pA.distanceTo(pB);
  const lenBC = pB.distanceTo(pC);
  if (lenAB < 0.001 || lenBC < 0.001) return;

  const toTarget = targetPos.clone().sub(pA);
  const maxReach = lenAB + lenBC - 0.004;
  const minReach = Math.abs(lenAB - lenBC) + 0.004;
  const dist = THREE.MathUtils.clamp(toTarget.length(), minReach, maxReach);
  const dirAT = toTarget.lengthSq() > 1e-8 ? toTarget.clone().normalize() : new THREE.Vector3(0, -1, 0);

  // Law of cosines -> exact shoulder/hip bend angle toward target
  const cosAlpha = THREE.MathUtils.clamp(
    (lenAB * lenAB + dist * dist - lenBC * lenBC) / (2 * lenAB * dist),
    -1,
    1,
  );
  const sinAlpha = Math.sqrt(Math.max(0, 1 - cosAlpha * cosAlpha));

  // Build orthonormal bend plane using pole vector (elbow / knee hint)
  const poleProj = poleDir.clone().addScaledVector(dirAT, -poleDir.dot(dirAT));
  if (poleProj.lengthSq() < 1e-6) {
    poleProj.set(0, 0, 1).addScaledVector(dirAT, -dirAT.z);
  }
  poleProj.normalize();

  const desiredMidDir = dirAT
    .clone()
    .multiplyScalar(cosAlpha)
    .addScaledVector(poleProj, sinAlpha)
    .normalize();
  const desiredB = pA.clone().addScaledVector(desiredMidDir, lenAB);

  const rotateBoneDir = (bone: THREE.Bone, curDir: THREE.Vector3, targetDir: THREE.Vector3) => {
    const qDelta = new THREE.Quaternion().setFromUnitVectors(curDir, targetDir);
    const curWQ = bone.getWorldQuaternion(new THREE.Quaternion());
    const newWQ = qDelta.multiply(curWQ);
    if (bone.parent) {
      const parentWQ = bone.parent.getWorldQuaternion(new THREE.Quaternion());
      bone.quaternion.copy(parentWQ.invert().multiply(newWQ));
    } else {
      bone.quaternion.copy(newWQ);
    }
    bone.updateMatrixWorld(true);
  };

  // Step 1: Rotate upper bone so A->B points toward exact IK elbow/knee position
  const curAB = pB.clone().sub(pA).normalize();
  rotateBoneDir(upperBone, curAB, desiredMidDir);

  // Step 2: Rotate lower bone so B->C points toward exact target end effector
  const newB = lowerBone.getWorldPosition(new THREE.Vector3());
  const newC = endBone.getWorldPosition(new THREE.Vector3());
  const curBC = newC.clone().sub(newB).normalize();
  const targetBC = pA.clone().addScaledVector(dirAT, dist).sub(desiredB).normalize();
  rotateBoneDir(lowerBone, curBC, targetBC);
}

/** Set a bone's world orientation relative to its upright rest world quaternion. */
function applyWorldEulerDelta(
  bone: THREE.Bone,
  restWorldQuat: THREE.Quaternion,
  eulerXYZ: Vec3,
): void {
  const qW = new THREE.Quaternion().setFromEuler(
    new THREE.Euler(eulerXYZ[0], eulerXYZ[1], eulerXYZ[2], 'XYZ'),
  );
  const desiredW = qW.multiply(restWorldQuat.clone());
  if (bone.parent) {
    const parentWQ = bone.parent.getWorldQuaternion(new THREE.Quaternion());
    bone.quaternion.copy(parentWQ.invert().multiply(desiredW));
  } else {
    bone.quaternion.copy(desiredW);
  }
  bone.updateMatrixWorld(true);
}

/** Split gaze rotation smoothly across neck (35%) and head (65%) so the neck never over-twists. */
function applySplitHeadLook(
  neckBone: THREE.Bone | undefined,
  neckRestWQ: THREE.Quaternion | undefined,
  headBone: THREE.Bone | undefined,
  headRestWQ: THREE.Quaternion | undefined,
  chestBone: THREE.Bone | undefined,
  chestYawFallback: number,
  lookDir: Vec3,
): void {
  const flatDir = new THREE.Vector3(lookDir[0], lookDir[1], lookDir[2]).normalize();
  const targetYaw = Math.atan2(flatDir.x, flatDir.z);
  const targetPitch = -Math.asin(THREE.MathUtils.clamp(flatDir.y, -0.65, 0.65));

  // Estimate current chest yaw so neck takes a realistic share of the turn
  let baseYaw = chestYawFallback;
  if (chestBone) {
    const chestFwd = new THREE.Vector3(0, 0, 1).applyQuaternion(
      chestBone.getWorldQuaternion(new THREE.Quaternion()),
    );
    baseYaw = Math.atan2(chestFwd.x, chestFwd.z);
  }

  let yawDiff = targetYaw - baseYaw;
  while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
  while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
  yawDiff = THREE.MathUtils.clamp(yawDiff, -1.35, 1.35);

  if (neckBone && neckRestWQ) {
    const qNeck = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(targetPitch * 0.35, baseYaw + yawDiff * 0.42, 0, 'YXZ'),
    );
    const desiredW = qNeck.multiply(neckRestWQ.clone());
    if (neckBone.parent) {
      neckBone.quaternion.copy(
        neckBone.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(desiredW),
      );
    } else {
      neckBone.quaternion.copy(desiredW);
    }
    neckBone.updateMatrixWorld(true);
  }

  if (headBone && headRestWQ) {
    const qHead = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(targetPitch, baseYaw + yawDiff, 0, 'YXZ'),
    );
    const desiredW = qHead.multiply(headRestWQ.clone());
    if (headBone.parent) {
      headBone.quaternion.copy(
        headBone.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(desiredW),
      );
    } else {
      headBone.quaternion.copy(desiredW);
    }
    headBone.updateMatrixWorld(true);
  }
}

/**
 * Computes orthonormal world quaternions for RightHand (bottom hand) and LeftHand (top hand)
 * gripping a cricket bat handle whose toe->knob axis is `shaftUp` and hitting face normal is `faceHint`.
 *
 * Matches `indian_cricket_player_rigged.glb` local hand axes:
 *   - RightHand: +X = thumb/knob (+shaftUp), +Z = palm (facing flat hitting face), +Y = fingers
 *   - LeftHand:  +X = pinky->index (+shaftUp, so thumb -X points DOWN the handle!),
 *                +Z = palm (facing back/spine opposite the bowler so left knuckles face the bowler!)
 */
function computeBatGripHandQuats(
  batDirNorm: THREE.Vector3,
  faceHint: THREE.Vector3,
): { rightHandWQuat: THREE.Quaternion; leftHandWQuat: THREE.Quaternion } {
  const shaftUp = batDirNorm.clone().negate().normalize();

  // Project faceHint orthogonal to shaftUp so the basis is strictly orthonormal
  const facePerp = faceHint.clone().addScaledVector(shaftUp, -faceHint.dot(shaftUp));
  if (facePerp.lengthSq() < 1e-6) {
    facePerp.set(1, 0, 0).addScaledVector(shaftUp, -shaftUp.x);
  }
  facePerp.normalize();

  // Right (bottom) hand: +X = shaftUp, +Z = facePerp (palm faces hitting face), +Y = cross(Z, X)
  const rY = new THREE.Vector3().crossVectors(facePerp, shaftUp).normalize();
  const rMat = new THREE.Matrix4().makeBasis(shaftUp, rY, facePerp);
  const rightHandWQuat = new THREE.Quaternion().setFromRotationMatrix(rMat);

  // Left (top) hand: +X = shaftUp (thumb -X points down toward blade!),
  // knuckles (-Z) face the bowler/cover (~+facePerp), so palm (+Z) faces away (-facePerp rotated slightly for V-grip)
  const lPalmDir = facePerp.clone().negate().lerp(rY.clone().negate(), 0.25);
  const lPalmPerp = lPalmDir.addScaledVector(shaftUp, -lPalmDir.dot(shaftUp)).normalize();
  const lY = new THREE.Vector3().crossVectors(lPalmPerp, shaftUp).normalize();
  const lMat = new THREE.Matrix4().makeBasis(shaftUp, lY, lPalmPerp);
  const leftHandWQuat = new THREE.Quaternion().setFromRotationMatrix(lMat);

  return { rightHandWQuat, leftHandWQuat };
}

function setBoneWorldQuat(bone: THREE.Bone, desiredWQuat: THREE.Quaternion): void {
  if (bone.parent) {
    const parentWQ = bone.parent.getWorldQuaternion(new THREE.Quaternion());
    bone.quaternion.copy(parentWQ.invert().multiply(desiredWQuat));
  } else {
    bone.quaternion.copy(desiredWQuat);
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
 * exact 2-bone analytic IK strictly inside a detached, upright model-space frame.
 *
 * Guarantees:
 *   - NEVER polluted by parent slot world position or yaw (eliminates L-sit/origin-pull bug!)
 *   - BOTH palms (not wrists!) lock mathematically onto the exact bat handle centerline
 *   - BOTH shoes stay grounded cleanly on the crease (Y = 0.124m ankle height)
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

  // Snapshot current live transforms & parent so baking NEVER disturbs the live scene graph
  const origParent = modelRoot.parent;
  const savedRootQuat = modelRoot.quaternion.clone();
  const savedRootPos = modelRoot.position.clone();
  const savedLocalQ = new Map<THREE.Bone, THREE.Quaternion>();
  const savedHipPos = bones.hips ? bones.hips.position.clone() : null;
  for (const b of Object.values(bones)) {
    if (b) savedLocalQ.set(b, b.quaternion.clone());
  }

  // Temporarily detach from any rotated/translated slot parent so IK solves in pure upright model space!
  if (origParent) {
    origParent.remove(modelRoot);
  }
  modelRoot.quaternion.identity();
  modelRoot.position.set(0, 0, 0);
  modelRoot.updateMatrixWorld(true);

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

  // Ensure each unique THREE.Bone gets at most one track (guards against alias collisions)
  const usedBoneForTrack = new Set<THREE.Bone>();
  const activeTrackIds: CanonicalBoneId[] = [];
  const bakedQuats = new Map<CanonicalBoneId, number[]>();
  for (const id of trackedIds) {
    const b = bones[id];
    if (b && !usedBoneForTrack.has(b)) {
      usedBoneForTrack.add(b);
      activeTrackIds.push(id);
      bakedQuats.set(id, []);
    }
  }
  const hipPosTrack: number[] = [];

  const hipParent = bones.hips?.parent ?? null;
  const modelRootScale = modelRoot.scale.y > 0.001 ? modelRoot.scale.y : 1;

  // Compute true rest-pose hips world position in detached upright frame
  for (const [id, rq] of Object.entries(restLocalQuats) as Array<
    [CanonicalBoneId, THREE.Quaternion | undefined]
  >) {
    if (bones[id] && rq) bones[id]!.quaternion.copy(rq);
  }
  if (bones.hips && restHipLocalPos) {
    bones.hips.position.copy(restHipLocalPos);
  }
  modelRoot.updateMatrixWorld(true);
  const hipBaseWorld = bones.hips ? bones.hips.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3();

  for (const kf of spec.keyframes) {
    // 1. Reset entire rig to pure rest pose before solving this keyframe
    for (const [id, rq] of Object.entries(restLocalQuats) as Array<
      [CanonicalBoneId, THREE.Quaternion | undefined]
    >) {
      if (bones[id] && rq) bones[id]!.quaternion.copy(rq);
    }
    if (bones.hips && restHipLocalPos) {
      bones.hips.position.copy(restHipLocalPos);
    }
    modelRoot.updateMatrixWorld(true);

    // 2. Apply hip translation & yaw in upright model meters
    if (bones.hips && restHipLocalPos && hipParent) {
      const targetHip = hipBaseWorld
        .clone()
        .add(new THREE.Vector3(kf.hipPos[0], kf.hipPos[1], kf.hipPos[2]).multiplyScalar(modelRootScale));
      bones.hips.position.copy(hipParent.worldToLocal(targetHip));
      bones.hips.updateMatrixWorld(true);

      if (kf.hipYaw && restWorldQuats.hips) {
        applyWorldEulerDelta(bones.hips, restWorldQuats.hips, [0, kf.hipYaw, 0]);
      }
    }

    // 3. Progressive torso orientation (spine -> chest) + natural split neck/head gaze
    if (kf.spineRot && bones.spine && restWorldQuats.spine) {
      applyWorldEulerDelta(bones.spine, restWorldQuats.spine, kf.spineRot);
    }
    if (kf.chestRot && bones.chest && restWorldQuats.chest && bones.chest !== bones.spine) {
      applyWorldEulerDelta(bones.chest, restWorldQuats.chest, kf.chestRot);
    }
    if (kf.headLookWorld) {
      applySplitHeadLook(
        bones.neck,
        restWorldQuats.neck,
        bones.head,
        restWorldQuats.head,
        bones.chest ?? bones.spine,
        kf.chestRot?.[1] ?? kf.spineRot?.[1] ?? 0,
        kf.headLookWorld,
      );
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
        applyWorldEulerDelta(bones.leftFoot, restWorldQuats.leftFoot, [
          0,
          kf.leftFootYaw ?? kf.hipYaw ?? 0,
          0,
        ]);
      }
      if (bones.rightFoot && restWorldQuats.rightFoot) {
        applyWorldEulerDelta(bones.rightFoot, restWorldQuats.rightFoot, [
          0,
          kf.rightFootYaw ?? kf.hipYaw ?? 0,
          0,
        ]);
      }
    }

    // 5. Solve Arms IK — Two-Handed Bat Grip locks BOTH PALMS onto the exact bat handle!
    if (kf.batGripTop && kf.batShaftDir) {
      const batDirNorm = new THREE.Vector3(...kf.batShaftDir).normalize();
      const faceHint = new THREE.Vector3(...(kf.batFaceNormal ?? [0.96, -0.1, 0.24])).normalize();
      const { rightHandWQuat, leftHandWQuat } = computeBatGripHandQuats(batDirNorm, faceHint);

      const leftPalmTarget = new THREE.Vector3(...kf.batGripTop).multiplyScalar(modelRootScale);
      const spacing = (kf.handSpacing ?? 0.092) * modelRootScale;
      const rightPalmTarget = leftPalmTarget.clone().addScaledVector(batDirNorm, spacing);

      // Subtract rotated palm offset so IK targets the exact WRIST position that puts each PALM
      // at 0.000m error on the bat handle centerline!
      const scaledPalmOffset = PALM_LOCAL_OFFSET.clone().multiplyScalar(modelRootScale);
      const leftWristTarget = leftPalmTarget
        .clone()
        .sub(scaledPalmOffset.clone().applyQuaternion(leftHandWQuat));
      const rightWristTarget = rightPalmTarget
        .clone()
        .sub(scaledPalmOffset.clone().applyQuaternion(rightHandWQuat));

      if (bones.leftUpperArm && bones.leftLowerArm && bones.leftHand) {
        const pole = new THREE.Vector3(...(kf.leftElbowPole ?? [0.68, 0.28, 0.55]));
        solveTwoBoneIK(
          modelRoot,
          bones.leftUpperArm,
          bones.leftLowerArm,
          bones.leftHand,
          leftWristTarget,
          pole,
        );
        setBoneWorldQuat(bones.leftHand, leftHandWQuat);
      }
      if (bones.rightUpperArm && bones.rightLowerArm && bones.rightHand) {
        const pole = new THREE.Vector3(...(kf.rightElbowPole ?? [-0.62, -0.2, 0.36]));
        solveTwoBoneIK(
          modelRoot,
          bones.rightUpperArm,
          bones.rightLowerArm,
          bones.rightHand,
          rightWristTarget,
          pole,
        );
        setBoneWorldQuat(bones.rightHand, rightHandWQuat);
      }
    } else {
      if (kf.leftHandTarget && bones.leftUpperArm && bones.leftLowerArm && bones.leftHand) {
        const t = new THREE.Vector3(...kf.leftHandTarget).multiplyScalar(modelRootScale);
        const pole = new THREE.Vector3(...(kf.leftElbowPole ?? [0.85, -0.1, -0.35]));
        solveTwoBoneIK(modelRoot, bones.leftUpperArm, bones.leftLowerArm, bones.leftHand, t, pole);
      }
      if (kf.rightHandTarget && bones.rightUpperArm && bones.rightLowerArm && bones.rightHand) {
        const t = new THREE.Vector3(...kf.rightHandTarget).multiplyScalar(modelRootScale);
        const pole = new THREE.Vector3(...(kf.rightElbowPole ?? [-0.85, -0.1, -0.35]));
        solveTwoBoneIK(modelRoot, bones.rightUpperArm, bones.rightLowerArm, bones.rightHand, t, pole);
      }
    }

    // Record solved local quaternions & hip position into keyframe tracks
    for (const id of activeTrackIds) {
      const b = bones[id];
      if (!b) continue;
      bakedQuats.get(id)!.push(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w);
    }
    if (bones.hips) {
      hipPosTrack.push(bones.hips.position.x, bones.hips.position.y, bones.hips.position.z);
    }
  }

  // Restore original live rig state & parent slot transform cleanly
  for (const [b, q] of savedLocalQ.entries()) b.quaternion.copy(q);
  if (bones.hips && savedHipPos) bones.hips.position.copy(savedHipPos);
  modelRoot.quaternion.copy(savedRootQuat);
  modelRoot.position.copy(savedRootPos);
  if (origParent) {
    origParent.add(modelRoot);
  }
  modelRoot.updateMatrixWorld(true);

  const tracks: THREE.KeyframeTrack[] = [];
  for (const id of activeTrackIds) {
    const b = bones[id];
    const vals = bakedQuats.get(id);
    if (b && vals && vals.length > 0) {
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
