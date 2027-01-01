import type { TimeOfDayPreset } from '@/core/types';

export interface LightingPresetConfig {
  label: string;
  backgroundHex: string;
  fogHex: string;
  fogDensity: number;
  sunPos: [number, number, number];
  sunHex: string;
  sunIntensity: number;
  rimPos: [number, number, number];
  rimHex: string;
  rimIntensity: number;
  hemiSkyHex: string;
  hemiGroundHex: string;
  hemiIntensity: number;
  exposure: number;
  floodlightsActive: number; // 0..1
  floodlightLightIntensity: number;
  floodlightFlareOpacity: number;
  floodlightBeamOpacity: number;
  pavilionEmissiveIntensity: number;
  seatingGlowIntensity: number;
  scoreboardEmissiveIntensity: number;
  adBoardEmissiveIntensity: number;
  particleHex: string;
  particleOpacity: number;
}

export const LIGHTING_PRESETS: Record<TimeOfDayPreset, LightingPresetConfig> = {
  morning: {
    label: 'Morning',
    backgroundHex: '#6c98c2',
    fogHex: '#c9b8a8',
    fogDensity: 0.0028,
    sunPos: [78, 36, 42],
    sunHex: '#ffd8ab',
    sunIntensity: 2.55,
    rimPos: [-55, 22, -48],
    rimHex: '#8bc0f2',
    rimIntensity: 0.8,
    hemiSkyHex: '#bfd9f7',
    hemiGroundHex: '#3f5932',
    hemiIntensity: 0.92,
    exposure: 1.06,
    floodlightsActive: 0.08,
    floodlightLightIntensity: 0.0,
    floodlightFlareOpacity: 0.14,
    floodlightBeamOpacity: 0.0,
    pavilionEmissiveIntensity: 0.25,
    seatingGlowIntensity: 0.12,
    scoreboardEmissiveIntensity: 0.45,
    adBoardEmissiveIntensity: 0.35,
    particleHex: '#fff1d0',
    particleOpacity: 0.28,
  },
  afternoon: {
    label: 'Afternoon',
    backgroundHex: '#4f90cc',
    fogHex: '#b8d7f0',
    fogDensity: 0.0017,
    sunPos: [44, 72, 34],
    sunHex: '#fff6e5',
    sunIntensity: 3.1,
    rimPos: [-52, 28, -42],
    rimHex: '#8ac2ff',
    rimIntensity: 0.95,
    hemiSkyHex: '#cbe4ff',
    hemiGroundHex: '#31572c',
    hemiIntensity: 1.05,
    exposure: 1.02,
    floodlightsActive: 0.0,
    floodlightLightIntensity: 0.0,
    floodlightFlareOpacity: 0.06,
    floodlightBeamOpacity: 0.0,
    pavilionEmissiveIntensity: 0.12,
    seatingGlowIntensity: 0.05,
    scoreboardEmissiveIntensity: 0.55,
    adBoardEmissiveIntensity: 0.42,
    particleHex: '#fffdf5',
    particleOpacity: 0.2,
  },
  night: {
    label: 'Night',
    backgroundHex: '#050c19',
    fogHex: '#0e1f38',
    fogDensity: 0.0031,
    sunPos: [0, 68, 22], // cool soft moonlight / top stadium fill casting crisp night shadows
    sunHex: '#d7e6ff',
    sunIntensity: 2.35,
    rimPos: [-48, 34, -42],
    rimHex: '#b8d4ff',
    rimIntensity: 1.15,
    hemiSkyHex: '#365582',
    hemiGroundHex: '#152b1d',
    hemiIntensity: 0.82,
    exposure: 1.18,
    floodlightsActive: 1.0,
    floodlightLightIntensity: 1650,
    floodlightFlareOpacity: 0.92,
    floodlightBeamOpacity: 0.22,
    pavilionEmissiveIntensity: 1.35,
    seatingGlowIntensity: 0.95,
    scoreboardEmissiveIntensity: 1.25,
    adBoardEmissiveIntensity: 1.15,
    particleHex: '#d6e9ff',
    particleOpacity: 0.48,
  },
};
