export type TeamId =
  | 'IND'
  | 'AUS'
  | 'ENG'
  | 'PAK'
  | 'NZ'
  | 'SA'
  | 'SL'
  | 'BAN'
  | 'AFG'
  | 'WI'
  | 'IRE'
  | 'ZIM'
  | (string & {});

export type PlayerRole = 'Batsman' | 'Bowler' | 'All-rounder' | 'Wicketkeeper';

export type BattingStyle = 'RHB' | 'LHB';

export type BowlingStyleDesc =
  | 'Right-arm fast'
  | 'Right-arm fast-medium'
  | 'Right-arm medium'
  | 'Left-arm fast'
  | 'Left-arm fast-medium'
  | 'Left-arm medium'
  | 'Right-arm off-break'
  | 'Right-arm leg-break'
  | 'Left-arm orthodox'
  | 'Left-arm wrist-spin'
  | 'None';

export interface InternationalPlayerRecord {
  id: string;
  fullName: string;
  country: TeamId;
  role: PlayerRole;
  battingStyle: BattingStyle;
  bowlingStyle: BowlingStyleDesc;
  jerseyNumber: number | null;
  gender: 'male' | 'female';
  /** Gameplay-balanced attributes (0–99), not claimed as official real-world stats */
  overallRating: number;
  battingRating: number;
  bowlingRating: number;
  fieldingRating: number;
  /** Optional custom portrait URL if user supplies a licensed image */
  photoUrl?: string;
  /** Optional GLB asset ID in assetRegistry */
  glbAssetId?: string;
}

/** Compact tuple format for keeping the real player database readable & tiny over the wire. */
export type CompactPlayerTuple = [
  fullName: string,
  role: 'BAT' | 'BOWL' | 'AR' | 'WK',
  batStyle: 'R' | 'L',
  bowlStyle: BowlingStyleDesc,
  jersey: number | null,
  gender: 'M' | 'F',
  bat: number,
  bowl: number,
  field: number,
];

export interface InternationalTeamMeta {
  id: TeamId;
  name: string;
  shortCode: string;
  region: 'Asia' | 'Oceania' | 'Europe' | 'Africa' | 'Americas';
}
