/**
 * Strictly the three supported international match formats.
 */
export type MatchFormat = 'T20' | 'ODI' | 'TEST';

export type GraphicsQuality = 'low' | 'medium' | 'high' | 'ultra';

export type RenderBackend = 'webgpu' | 'webgl2' | 'webgl';

export type TimeOfDayPreset = 'morning' | 'afternoon' | 'night';

export type StadiumCameraView =
  | 'field'
  | 'overview'
  | 'pavilion'
  | 'bowler'
  | 'player'
  | 'batsman'
  | 'ball_track'
  | 'boundary'
  | 'ball'
  | 'bat';

export type CrowdReaction = 'ambient' | 'cheer' | 'celebration';

export interface GraphicsSettings {
  quality: GraphicsQuality;
  adaptiveResolution: boolean;
  pixelRatioCap: number;
  shadowsEnabled: boolean;
  shadowMapSize: number;
  antialias: boolean;
  toneMappingExposure: number;
  targetFps: number;
  crowdCount: number;
  grassTuftCount: number;
  particleCount: number;
  enableFloodlightVolumetrics: boolean;
  enableScrollBoards: boolean;
  enablePostProcessing: boolean;
  enableBloom: boolean;
  enableDOF: boolean;
  enablePlanarReflection: boolean;
  enableVolumetricSteam: boolean;
}

export interface EngineCapabilities {
  webgpuSupported: boolean;
  webgl2Supported: boolean;
  activeBackend: RenderBackend;
  fallbackReason: string | null;
  adapterName: string;
  maxTextureSize: number;
  devicePixelRatio: number;
  hardwareConcurrency: number;
}

export interface RuntimeMetrics {
  fps: number;
  frameTimeMs: number;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  pixelRatio: number;
  elapsedSeconds: number;
  crowdCount: number;
}

export interface RendererPreference {
  preferWebGPU: boolean;
  graphics: GraphicsSettings;
  timeOfDay?: TimeOfDayPreset;
}

export type Unsubscribe = () => void;
