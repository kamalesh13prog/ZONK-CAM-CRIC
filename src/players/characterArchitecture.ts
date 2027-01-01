import type * as THREE from 'three';
import type { MatchFormat } from '@/core/types';
import type { CricketAnimationState } from '@/assets/types';
import type { PlayerGender, PhysiqueArchetypeId } from './physiques';

/**
 * Clean, engine-agnostic architecture contract for anatomically detailed
 * humanoid cricket characters loaded from real GLB/GLTF assets.
 *
 * Zero hardcoded GLB paths, zero placeholder primitive meshes.
 */
export type CanonicalBoneId =
  | 'hips'
  | 'spine'
  | 'chest'
  | 'neck'
  | 'head'
  | 'leftShoulder'
  | 'leftUpperArm'
  | 'leftLowerArm'
  | 'leftHand'
  | 'rightShoulder'
  | 'rightUpperArm'
  | 'rightLowerArm'
  | 'rightHand'
  | 'leftUpperLeg'
  | 'leftLowerLeg'
  | 'leftFoot'
  | 'leftToes'
  | 'rightUpperLeg'
  | 'rightLowerLeg'
  | 'rightFoot'
  | 'rightToes';

/**
 * Fuzzy name patterns supporting Mixamo, Blender Rigify, Ready Player Me,
 * Tripo3D auto-rig, VRM, and custom ZONK humanoid skeletons.
 */
export const BONE_NAME_ALIASES: Record<CanonicalBoneId, string[]> = {
  hips: ['hips', 'pelvis', 'root', 'mixamorig:hips', 'mixamorighips', 'def-pelvis'],
  spine: ['spine', 'spine1', 'spine_01', 'abdomen', 'mixamorig:spine', 'def-spine'],
  chest: ['chest', 'spine2', 'spine_02', 'upperchest', 'torso', 'mixamorig:spine2', 'def-spine.002'],
  neck: ['neck', 'neck_01', 'mixamorig:neck', 'def-spine.004'],
  head: ['head', 'mixamorig:head', 'def-spine.006'],
  leftShoulder: ['leftshoulder', 'clavicle_l', 'l_clavicle', 'shoulder_l', 'mixamorig:leftshoulder', 'def-shoulder.l'],
  leftUpperArm: ['leftarm', 'upperarm_l', 'upper_arm.l', 'l_upperarm', 'mixamorig:leftarm', 'def-upper_arm.l'],
  leftLowerArm: ['leftforearm', 'forearm_l', 'lowerarm_l', 'l_forearm', 'mixamorig:leftforearm', 'def-forearm.l'],
  leftHand: ['lefthand', 'hand_l', 'l_hand', 'wrist_l', 'mixamorig:lefthand', 'def-hand.l'],
  rightShoulder: ['rightshoulder', 'clavicle_r', 'r_clavicle', 'shoulder_r', 'mixamorig:rightshoulder', 'def-shoulder.r'],
  rightUpperArm: ['rightarm', 'upperarm_r', 'upper_arm.r', 'r_upperarm', 'mixamorig:rightarm', 'def-upper_arm.r'],
  rightLowerArm: ['rightforearm', 'forearm_r', 'lowerarm_r', 'r_forearm', 'mixamorig:rightforearm', 'def-forearm.r'],
  rightHand: ['righthand', 'hand_r', 'r_hand', 'wrist_r', 'mixamorig:righthand', 'def-hand.r'],
  leftUpperLeg: ['leftupleg', 'thigh_l', 'upperleg_l', 'l_thigh', 'mixamorig:leftupleg', 'def-thigh.l'],
  leftLowerLeg: ['leftleg', 'shin_l', 'calf_l', 'lowerleg_l', 'l_calf', 'mixamorig:leftleg', 'def-shin.l'],
  leftFoot: ['leftfoot', 'foot_l', 'ankle_l', 'l_foot', 'mixamorig:leftfoot', 'def-foot.l'],
  leftToes: ['lefttoebase', 'toe_l', 'toes_l', 'mixamorig:lefttoebase', 'def-toe.l'],
  rightUpperLeg: ['rightupleg', 'thigh_r', 'upperleg_r', 'r_thigh', 'mixamorig:rightupleg', 'def-thigh.r'],
  rightLowerLeg: ['rightleg', 'shin_r', 'calf_r', 'lowerleg_r', 'r_calf', 'mixamorig:rightleg', 'def-shin.r'],
  rightFoot: ['rightfoot', 'foot_r', 'ankle_r', 'r_foot', 'mixamorig:rightfoot', 'def-foot.r'],
  rightToes: ['righttoebase', 'toe_r', 'toes_r', 'mixamorig:righttoebase', 'def-toe.r'],
};

export interface AnatomicalMeshSlots {
  body: string[];
  head: string[];
  jersey: string[];
  trousers: string[];
  helmet: string[];
  gloves: string[];
  pads: string[];
  shoes: string[];
  bat: string[];
}

export interface CharacterAppearanceConfig {
  teamId: string;
  format: MatchFormat;
  gender: PlayerGender;
  physiqueId: PhysiqueArchetypeId;
  heightMeters: number;
  playerName: string;
  jerseyNumber: string;
  skinToneHex?: string;
}

export interface SkinWeightValidation {
  maxInfluencesPerVertex: number;
  normalizedWeights: boolean;
  invalidVertexCount: number;
}

export interface CharacterInstance {
  id: string;
  root: THREE.Group;
  mixer: THREE.AnimationMixer | null;
  bones: Partial<Record<CanonicalBoneId, THREE.Bone>>;
  availableClips: THREE.AnimationClip[];
  playState(state: CricketAnimationState, fadeDuration?: number): boolean;
  update(dt: number): void;
  dispose(): void;
}
