import type { MatchFormat } from '@/core/types';
import type { PlayerGender } from '@/players/physiques';

export type AssetCategory =
  | 'players'
  | 'animations'
  | 'equipment'
  | 'stadium'
  | 'environment'
  | 'teams';

export const ASSET_CATEGORIES: AssetCategory[] = [
  'players',
  'animations',
  'equipment',
  'stadium',
  'environment',
  'teams',
];

export const ASSET_CATEGORY_PATHS: Record<AssetCategory, string> = {
  players: '/assets/players/',
  animations: '/assets/animations/',
  equipment: '/assets/equipment/',
  stadium: '/assets/stadium/',
  environment: '/assets/environment/',
  teams: '/assets/teams/',
};

/**
 * Canonical cricket animation states driven by PlayerAnimationController.
 * Covers all 15 core batsman states plus bowling/fielding actions.
 */
export type CricketAnimationState =
  | 'idle'
  | 'batting_stance'
  | 'ready_position'
  | 'walk'
  | 'run'
  | 'batting'
  | 'front_foot_defence'
  | 'back_foot_defence'
  | 'duck'
  | 'cover_drive'
  | 'straight_drive'
  | 'pull_shot'
  | 'cut_shot'
  | 'hook_shot'
  | 'sweep'
  | 'reverse_sweep'
  | 'lofted_shot'
  | 'follow_through'
  | 'bowling'
  | 'bowling_spin'
  | 'catching'
  | 'throwing'
  | 'diving'
  | 'celebration';

export const CRICKET_ANIMATION_STATES: ReadonlyArray<{
  id: CricketAnimationState;
  label: string;
  loop: boolean;
}> = [
  { id: 'idle', label: 'Idle', loop: true },
  { id: 'batting_stance', label: 'Batting Stance', loop: true },
  { id: 'ready_position', label: 'Ready Position', loop: true },
  { id: 'walk', label: 'Walking', loop: true },
  { id: 'run', label: 'Running', loop: true },
  { id: 'front_foot_defence', label: 'Front Foot Defence', loop: false },
  { id: 'back_foot_defence', label: 'Back Foot Defence', loop: false },
  { id: 'duck', label: 'Duck / Evade', loop: false },
  { id: 'cover_drive', label: 'Cover Drive', loop: false },
  { id: 'straight_drive', label: 'Straight Drive', loop: false },
  { id: 'pull_shot', label: 'Pull Shot', loop: false },
  { id: 'cut_shot', label: 'Cut Shot', loop: false },
  { id: 'hook_shot', label: 'Hook Shot', loop: false },
  { id: 'sweep', label: 'Sweep Shot', loop: false },
  { id: 'reverse_sweep', label: 'Reverse Sweep', loop: false },
  { id: 'lofted_shot', label: 'Lofted Shot', loop: false },
  { id: 'follow_through', label: 'Follow Through', loop: false },
  { id: 'bowling', label: 'Bowling (Pace)', loop: false },
  { id: 'bowling_spin', label: 'Bowling (Spin)', loop: false },
  { id: 'catching', label: 'Catching / Keeper', loop: true },
  { id: 'throwing', label: 'Throwing', loop: false },
  { id: 'diving', label: 'Diving', loop: false },
  { id: 'celebration', label: 'Celebration', loop: true },
];

export type PlayerSlotId =
  | 'striker'
  | 'nonstriker'
  | 'bowler'
  | 'wicketkeeper'
  | 'fielder_cover'
  | 'fielder_midoff'
  | 'fielder_midon'
  | 'fielder_slip'
  | 'fielder_gully'
  | 'fielder_point'
  | 'fielder_midwicket'
  | 'fielder_squareleg'
  | 'fielder_fineleg'
  | 'umpire';

export type EquipmentSlotId =
  | 'bat'
  | 'helmet'
  | 'gloves'
  | 'pads'
  | 'shoes'
  | 'stumps';

export type StadiumSlotId =
  | 'pavilion'
  | 'grandstand'
  | 'floodlights'
  | 'ad_boards'
  | 'sight_screen'
  | 'dressing_room'
  | 'scoreboard'
  | 'pitch_props';

export type EnvironmentSlotId =
  | 'trees'
  | 'boundary_decor'
  | 'outer_buildings';

export type AssetSourceType =
  | 'imported_glb'
  | 'static_manifest'
  | 'ai_tripo3d'
  | 'video_mocap';

export interface AssetValidationReport {
  fileSizeBytes: number;
  triangleCount: number;
  vertexCount: number;
  meshCount: number;
  materialCount: number;
  textureCount: number;
  hasSkeleton: boolean;
  boneCount: number;
  detectedBones: string[];
  animationClips: Array<{ name: string; duration: number; tracks: number }>;
  missingTextures: string[];
  missingRecommendedClips: CricketAnimationState[];
  boundsSize: [number, number, number];
  warnings: string[];
  errors: string[];
  isValid: boolean;
}

export interface AssetMetadata {
  id: string;
  name: string;
  fileName: string;
  category: AssetCategory;
  sourceType: AssetSourceType;
  /** Public URL for manifest assets; omitted for IndexedDB binary assets */
  url?: string;
  /** Optional PNG data URL rendered from the 3D previewer */
  thumbnailDataUrl?: string;
  /** Optional format/gender/team tags */
  format?: MatchFormat;
  gender?: PlayerGender;
  teamId?: string;
  validation: AssetValidationReport;
  createdAt: string;
  updatedAt: string;
}

export interface AssetAssignments {
  players: Partial<Record<PlayerSlotId, string>>;
  equipment: Partial<Record<EquipmentSlotId, string>>;
  stadium: Partial<Record<StadiumSlotId, string>>;
  environment: Partial<Record<EnvironmentSlotId, string>>;
  teams: Record<string, string>;
  animations: Partial<Record<CricketAnimationState, string>>;
}

export interface StaticAssetManifestEntry {
  id: string;
  name: string;
  fileName: string;
  category: AssetCategory;
  url: string;
  thumbnailUrl?: string;
  teamId?: string;
  format?: MatchFormat;
  gender?: PlayerGender;
}

export interface StaticAssetManifest {
  schemaVersion: number;
  assets: StaticAssetManifestEntry[];
  defaultAssignments?: Partial<AssetAssignments>;
}
