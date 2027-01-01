import type { MatchFormat } from '@/core/types';

export interface KitPalette {
  primary: string;
  secondary: string;
  accent: string;
  trouser: string;
  helmet: string;
  cap: string;
  pads: string;
  gloves: string;
  collar: string;
  numberColor: string;
  pattern: 'stripes' | 'chevron' | 'gradient' | 'classic';
}

export interface TeamKitDefinition {
  id: string;
  name: string;
  shortCode: string;
  T20: KitPalette;
  ODI: KitPalette;
  TEST: KitPalette;
}

/**
 * Original national team uniform palettes inspired by international cricket identities.
 * Contains zero protected sponsor artwork or unauthorized official logos.
 */
export const TEAM_KITS: Record<string, TeamKitDefinition> = {
  IND: {
    id: 'IND',
    name: 'India',
    shortCode: 'IND',
    T20: {
      primary: '#1142a8',
      secondary: '#12224a',
      accent: '#f0a629',
      trouser: '#1142a8',
      helmet: '#223359',
      cap: '#1b2c52',
      pads: '#174ec2',
      gloves: '#f2f3f5',
      collar: '#1142a8',
      numberColor: '#ffffff',
      pattern: 'classic',
    },
    ODI: {
      primary: '#1b64c2',
      secondary: '#0b356e',
      accent: '#f26a21',
      trouser: '#12468a',
      helmet: '#0b356e',
      cap: '#1b64c2',
      pads: '#12468a',
      gloves: '#f8fafc',
      collar: '#f26a21',
      numberColor: '#ffffff',
      pattern: 'stripes',
    },
    TEST: {
      primary: '#f1f3f0',
      secondary: '#dce2df',
      accent: '#0f4fa8',
      trouser: '#eff1ee',
      helmet: '#0a2d61',
      cap: '#0a2d61',
      pads: '#f4f6f3',
      gloves: '#f8fafc',
      collar: '#0f4fa8',
      numberColor: '#0f4fa8',
      pattern: 'classic',
    },
  },
  AUS: {
    id: 'AUS',
    name: 'Australia',
    shortCode: 'AUS',
    T20: {
      primary: '#103b2a',
      secondary: '#f2c12e',
      accent: '#1a6646',
      trouser: '#0d3123',
      helmet: '#0c3826',
      cap: '#0d4a31',
      pads: '#0d3123',
      gloves: '#f2c12e',
      collar: '#f2c12e',
      numberColor: '#f2c12e',
      pattern: 'chevron',
    },
    ODI: {
      primary: '#f2bd1d',
      secondary: '#125937',
      accent: '#ffe066',
      trouser: '#e0ad12',
      helmet: '#0c3826',
      cap: '#0d4a31',
      pads: '#f2bd1d',
      gloves: '#f8fafc',
      collar: '#125937',
      numberColor: '#125937',
      pattern: 'stripes',
    },
    TEST: {
      primary: '#f3f2eb',
      secondary: '#e2dfd5',
      accent: '#0d4a31',
      trouser: '#f1f0e8',
      helmet: '#0d4a31',
      cap: '#0d4a31', // classic green Test cap
      pads: '#f4f3ec',
      gloves: '#f8fafc',
      collar: '#0d4a31',
      numberColor: '#0d4a31',
      pattern: 'classic',
    },
  },
  ENG: {
    id: 'ENG',
    name: 'England',
    shortCode: 'ENG',
    T20: {
      primary: '#cf1b2c',
      secondary: '#94111d',
      accent: '#f8fafc',
      trouser: '#b01624',
      helmet: '#10203a',
      cap: '#94111d',
      pads: '#b01624',
      gloves: '#f8fafc',
      collar: '#10203a',
      numberColor: '#ffffff',
      pattern: 'gradient',
    },
    ODI: {
      primary: '#163561',
      secondary: '#c82333',
      accent: '#3b82f6',
      trouser: '#10284a',
      helmet: '#10203a',
      cap: '#10203a',
      pads: '#163561',
      gloves: '#f8fafc',
      collar: '#c82333',
      numberColor: '#ffffff',
      pattern: 'chevron',
    },
    TEST: {
      primary: '#f2f3f0',
      secondary: '#dfe2de',
      accent: '#10203a',
      trouser: '#f0f1ee',
      helmet: '#10203a',
      cap: '#10203a',
      pads: '#f3f4f1',
      gloves: '#f8fafc',
      collar: '#10203a',
      numberColor: '#10203a',
      pattern: 'classic',
    },
  },
  PAK: {
    id: 'PAK',
    name: 'Pakistan',
    shortCode: 'PAK',
    T20: {
      primary: '#0f5c35',
      secondary: '#1e8a4c',
      accent: '#d9a441',
      trouser: '#0b4527',
      helmet: '#0a3d23',
      cap: '#0f5c35',
      pads: '#0b4527',
      gloves: '#f8fafc',
      collar: '#d9a441',
      numberColor: '#f8fafc',
      pattern: 'chevron',
    },
    ODI: {
      primary: '#146e3c',
      secondary: '#0a4022',
      accent: '#86d957',
      trouser: '#0e522c',
      helmet: '#0a3d23',
      cap: '#0f5c35',
      pads: '#146e3c',
      gloves: '#f8fafc',
      collar: '#86d957',
      numberColor: '#ffffff',
      pattern: 'gradient',
    },
    TEST: {
      primary: '#f2f3ef',
      secondary: '#dfe2dc',
      accent: '#0f5c35',
      trouser: '#f0f1ed',
      helmet: '#0a3d23',
      cap: '#0a3d23',
      pads: '#f3f4f0',
      gloves: '#f8fafc',
      collar: '#0f5c35',
      numberColor: '#0f5c35',
      pattern: 'classic',
    },
  },
  NZ: {
    id: 'NZ',
    name: 'New Zealand',
    shortCode: 'NZ',
    T20: {
      primary: '#161a1f',
      secondary: '#2e3845',
      accent: '#cbd5e1',
      trouser: '#12161b',
      helmet: '#101419',
      cap: '#101419',
      pads: '#161a1f',
      gloves: '#f1f5f9',
      collar: '#cbd5e1',
      numberColor: '#f1f5f9',
      pattern: 'stripes',
    },
    ODI: {
      primary: '#1a1f26',
      secondary: '#0f1318',
      accent: '#e2e8f0',
      trouser: '#12161b',
      helmet: '#101419',
      cap: '#101419',
      pads: '#1a1f26',
      gloves: '#f1f5f9',
      collar: '#e2e8f0',
      numberColor: '#f1f5f9',
      pattern: 'gradient',
    },
    TEST: {
      primary: '#f2f3f0',
      secondary: '#e0e2df',
      accent: '#1a1f26',
      trouser: '#f0f1ee',
      helmet: '#101419',
      cap: '#101419',
      pads: '#f3f4f1',
      gloves: '#f8fafc',
      collar: '#1a1f26',
      numberColor: '#1a1f26',
      pattern: 'classic',
    },
  },
  SA: {
    id: 'SA',
    name: 'South Africa',
    shortCode: 'SA',
    T20: {
      primary: '#116336',
      secondary: '#eab308',
      accent: '#1e8a4d',
      trouser: '#0c4726',
      helmet: '#0c4726',
      cap: '#116336',
      pads: '#0c4726',
      gloves: '#f8fafc',
      collar: '#eab308',
      numberColor: '#facc15',
      pattern: 'chevron',
    },
    ODI: {
      primary: '#16753f',
      secondary: '#eab308',
      accent: '#0c4726',
      trouser: '#0e522c',
      helmet: '#0c4726',
      cap: '#116336',
      pads: '#16753f',
      gloves: '#f8fafc',
      collar: '#eab308',
      numberColor: '#ffffff',
      pattern: 'stripes',
    },
    TEST: {
      primary: '#f2f3f0',
      secondary: '#dfe2dd',
      accent: '#116336',
      trouser: '#f0f1ee',
      helmet: '#0c4726',
      cap: '#0c4726',
      pads: '#f3f4f1',
      gloves: '#f8fafc',
      collar: '#116336',
      numberColor: '#116336',
      pattern: 'classic',
    },
  },
};

export function getTeamKitPalette(teamId: string, format: MatchFormat): KitPalette {
  const team = TEAM_KITS[teamId] ?? TEAM_KITS.IND;
  return team[format];
}
