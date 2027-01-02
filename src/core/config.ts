import type { GraphicsQuality, GraphicsSettings, TimeOfDayPreset } from './types';

export const APP_TITLE = 'ZONK CAM CRICKET 3D';
export const APP_VERSION = '0.6.0-p1';
export const CURRENT_PHASE = 6;

export const GRAPHICS_PRESETS: Record<GraphicsQuality, GraphicsSettings> = {
  low: {
    quality: 'low',
    adaptiveResolution: true,
    pixelRatioCap: 1.0,
    shadowsEnabled: false,
    shadowMapSize: 512,
    antialias: false,
    toneMappingExposure: 1.0,
    targetFps: 60,
    crowdCount: 2200,
    grassTuftCount: 0,
    particleCount: 80,
    enableFloodlightVolumetrics: false,
    enableScrollBoards: false,
    enablePostProcessing: false,
    enableBloom: false,
    enableDOF: false,
    enablePlanarReflection: false,
    enableVolumetricSteam: false,
  },
  medium: {
    quality: 'medium',
    adaptiveResolution: true,
    pixelRatioCap: 1.5,
    shadowsEnabled: true,
    shadowMapSize: 1024,
    antialias: true,
    toneMappingExposure: 1.05,
    targetFps: 60,
    crowdCount: 5000,
    grassTuftCount: 900,
    particleCount: 180,
    enableFloodlightVolumetrics: true,
    enableScrollBoards: true,
    enablePostProcessing: true,
    enableBloom: true,
    enableDOF: false,
    enablePlanarReflection: false,
    enableVolumetricSteam: true,
  },
  high: {
    quality: 'high',
    adaptiveResolution: true,
    pixelRatioCap: 2.0,
    shadowsEnabled: true,
    shadowMapSize: 2048,
    antialias: true,
    toneMappingExposure: 1.08,
    targetFps: 60,
    crowdCount: 9000,
    grassTuftCount: 2000,
    particleCount: 300,
    enableFloodlightVolumetrics: true,
    enableScrollBoards: true,
    enablePostProcessing: true,
    enableBloom: true,
    enableDOF: true,
    enablePlanarReflection: true,
    enableVolumetricSteam: true,
  },
  ultra: {
    quality: 'ultra',
    adaptiveResolution: false,
    pixelRatioCap: 2.5,
    shadowsEnabled: true,
    shadowMapSize: 4096,
    antialias: true,
    toneMappingExposure: 1.1,
    targetFps: 60,
    crowdCount: 13000,
    grassTuftCount: 3400,
    particleCount: 420,
    enableFloodlightVolumetrics: true,
    enableScrollBoards: true,
    enablePostProcessing: true,
    enableBloom: true,
    enableDOF: true,
    enablePlanarReflection: true,
    enableVolumetricSteam: true,
  },
};

export const DEFAULT_GRAPHICS_QUALITY: GraphicsQuality = 'high';
export const DEFAULT_TIME_OF_DAY: TimeOfDayPreset = 'night';
export const DB_NAME = 'zonk-cam-cricket-3d';
export const DB_VERSION = 1;
export const SETTINGS_STORE = 'settings';
