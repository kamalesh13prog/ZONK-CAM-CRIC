import type { MatchFormat } from '@/core/types';
import type { TeamId } from '@/database/types';

export type TournamentTypeId =
  | 'icc_cwc'
  | 'icc_t20_wc'
  | 'icc_champions'
  | 'asia_cup'
  | 'tri_series'
  | 'custom';

export type TournamentStructure =
  | 'round_robin'
  | 'double_round_robin'
  | 'groups'
  | 'group_knockout'
  | 'knockout';

export type TournamentStage =
  | 'group'
  | 'quarter_final'
  | 'semi_final'
  | 'third_place'
  | 'final'
  | 'completed';

export type FixtureStage =
  | 'group'
  | 'quarter_final'
  | 'semi_final'
  | 'third_place'
  | 'final';

export type FixtureStatus =
  | 'upcoming'
  | 'ready'
  | 'in_progress'
  | 'completed'
  | 'abandoned'
  | 'no_result';

export interface StadiumVenue {
  id: string;
  name: string;
  city: string;
  country: string;
}

export const TOURNAMENT_VENUES: StadiumVenue[] = [
  { id: 'zonk_oval', name: 'ZONK CAM International Oval', city: 'Mumbai', country: 'IND' },
  { id: 'mcg', name: 'Melbourne Cricket Ground', city: 'Melbourne', country: 'AUS' },
  { id: 'lords', name: "Lord's Cricket Ground", city: 'London', country: 'ENG' },
  { id: 'gaddafi', name: 'Gaddafi Stadium', city: 'Lahore', country: 'PAK' },
  { id: 'eden_park', name: 'Eden Park', city: 'Auckland', country: 'NZ' },
  { id: 'newlands', name: 'Newlands Cricket Ground', city: 'Cape Town', country: 'SA' },
  { id: 'premadasa', name: 'R. Premadasa Stadium', city: 'Colombo', country: 'SL' },
  { id: 'shere_bangla', name: 'Sher-e-Bangla Stadium', city: 'Dhaka', country: 'BAN' },
  { id: 'kensington', name: 'Kensington Oval', city: 'Bridgetown', country: 'WI' },
  { id: 'malahide', name: 'Malahide Cricket Club', city: 'Dublin', country: 'IRE' },
  { id: 'harare', name: 'Harare Sports Club', city: 'Harare', country: 'ZIM' },
];

export interface TournamentPresetMeta {
  id: TournamentTypeId;
  name: string;
  shortName: string;
  accentColor: string;
  defaultFormat: MatchFormat;
  defaultStructure: TournamentStructure;
  defaultTeams: TeamId[];
  minTeams: number;
  maxTeams: number;
  description: string;
  structureLabel: string;
}

export const TOURNAMENT_PRESETS: TournamentPresetMeta[] = [
  {
    id: 'icc_cwc',
    name: 'ICC Cricket World Cup',
    shortName: 'World Cup',
    accentColor: '#38bdf8',
    defaultFormat: 'ODI',
    defaultStructure: 'round_robin',
    defaultTeams: ['IND', 'AUS', 'ENG', 'PAK', 'NZ', 'SA', 'SL', 'BAN', 'AFG', 'WI'],
    minTeams: 4,
    maxTeams: 12,
    description: '10-nation premier ODI championship · Round-robin → Semi-Finals → Final.',
    structureLabel: 'Round-Robin + SF + Final',
  },
  {
    id: 'icc_t20_wc',
    name: 'ICC T20 World Cup',
    shortName: 'T20 WC',
    accentColor: '#f43f5e',
    defaultFormat: 'T20',
    defaultStructure: 'group_knockout',
    defaultTeams: ['IND', 'AUS', 'ENG', 'PAK', 'NZ', 'SA', 'SL', 'BAN', 'AFG', 'WI', 'IRE', 'ZIM'],
    minTeams: 6,
    maxTeams: 12,
    description: '12 nations in two groups · Group stage → Semi-Finals → Final.',
    structureLabel: '2 Groups + SF + Final',
  },
  {
    id: 'icc_champions',
    name: 'ICC Champions Trophy',
    shortName: 'Champions',
    accentColor: '#f5b942',
    defaultFormat: 'ODI',
    defaultStructure: 'group_knockout',
    defaultTeams: ['IND', 'AUS', 'ENG', 'PAK', 'NZ', 'SA', 'SL', 'AFG'],
    minTeams: 4,
    maxTeams: 8,
    description: 'Elite 8-team two-group ODI tournament · Semi-Finals → Final.',
    structureLabel: '2 Groups + SF + Final',
  },
  {
    id: 'asia_cup',
    name: 'Asia Cup',
    shortName: 'Asia Cup',
    accentColor: '#10b981',
    defaultFormat: 'T20',
    defaultStructure: 'round_robin',
    defaultTeams: ['IND', 'PAK', 'SL', 'BAN', 'AFG'],
    minTeams: 3,
    maxTeams: 6,
    description: 'Continental rivalry tournament · Round-robin → Final.',
    structureLabel: 'Round-Robin + Final',
  },
  {
    id: 'tri_series',
    name: 'International Tri-Series',
    shortName: 'Tri-Series',
    accentColor: '#a78bfa',
    defaultFormat: 'ODI',
    defaultStructure: 'double_round_robin',
    defaultTeams: ['IND', 'AUS', 'ENG'],
    minTeams: 3,
    maxTeams: 3,
    description: '3-team double round-robin series culminating in a Grand Final.',
    structureLabel: 'Double RR + Final',
  },
  {
    id: 'custom',
    name: 'Custom Tournament',
    shortName: 'Custom',
    accentColor: '#2de2a6',
    defaultFormat: 'T20',
    defaultStructure: 'round_robin',
    defaultTeams: ['IND', 'AUS', 'ENG', 'SA'],
    minTeams: 2,
    maxTeams: 12,
    description: 'Choose any 2–12 nations, format (T20 / ODI / Test), venue & knockout rules.',
    structureLabel: 'Custom Rules',
  },
];

export interface PlayerMatchStatLine {
  playerId: string;
  playerName: string;
  teamId: TeamId;
  runs: number;
  ballsFaced: number;
  fours: number;
  sixes: number;
  dismissed: boolean;
  wickets: number;
  runsConceded: number;
  ballsBowled: number;
  maidens?: number;
  catches: number;
  runOuts?: number;
  stumpings?: number;
}

export interface InningsScoreSummary {
  teamId: TeamId;
  runs: number;
  wickets: number;
  balls: number; // legal balls bowled
  oversText: string;
  /** Overs counted for NRR (all-out counts full quota) */
  nrrOvers: number;
}

export interface FixtureResult {
  teamAScore: InningsScoreSummary;
  teamBScore: InningsScoreSummary;
  winnerId: TeamId | null;
  outcome: 'win' | 'tie' | 'no_result';
  summaryText: string;
  playerOfTheMatchId: string | null;
  playerOfTheMatchName: string;
  playerStats: PlayerMatchStatLine[];
  source: 'played' | 'simulated';
  batFirstTeamId?: TeamId;
}

export interface TournamentFixture {
  id: string;
  tournamentId: string;
  matchNumber: number;
  stage: FixtureStage;
  stageLabel: string;
  groupName: string; // 'A', 'B', 'ALL', 'QF1'..'QF4', 'SF1', 'SF2', '3RD', 'FINAL'
  teamA: TeamId | null;
  teamB: TeamId | null;
  format: MatchFormat;
  stadiumId: string;
  status: FixtureStatus;
  tossWinner: TeamId | null;
  tossDecision: 'bat' | 'bowl' | null;
  result: FixtureResult | null;
}

export interface PointsTableRow {
  teamId: TeamId;
  groupName: string;
  played: number;
  won: number;
  lost: number;
  tied: number;
  noResult: number;
  points: number;
  runsScored: number;
  ballsFaced: number;
  oversFaced: number;
  runsConceded: number;
  ballsBowled: number;
  oversBowled: number;
  nrr: number;
  qualified: boolean;
}

export interface AggregatedPlayerStat {
  playerId: string;
  playerName: string;
  teamId: TeamId;
  role: string;
  matches: number;
  innings: number;
  runs: number;
  ballsFaced: number;
  fours: number;
  sixes: number;
  fifties: number;
  hundreds: number;
  dismissals: number;
  highScore: number;
  wickets: number;
  runsConceded: number;
  ballsBowled: number;
  maidens: number;
  bestBowlingWickets: number;
  bestBowlingRuns: number;
  catches: number;
  runOuts: number;
  stumpings: number;
  battingAvg: number;
  strikeRate: number;
  bowlingAvg: number;
  economy: number;
  bowlingStrikeRate: number;
  impactPoints: number;
}

export interface TournamentRecords {
  highestTeamTotal: { teamId: TeamId; runs: number; wickets: number; oversText: string; oppId: TeamId } | null;
  lowestTeamTotal: { teamId: TeamId; runs: number; wickets: number; oversText: string; oppId: TeamId } | null;
  highestIndividualScore: { playerName: string; teamId: TeamId; runs: number; balls: number } | null;
  bestBowlingFigures: { playerName: string; teamId: TeamId; wickets: number; runs: number } | null;
  mostSixes: { playerName: string; teamId: TeamId; count: number } | null;
  mostFours: { playerName: string; teamId: TeamId; count: number } | null;
  highestSuccessfulChase: { teamId: TeamId; runs: number; wickets: number; target: number; oppId: TeamId } | null;
  biggestWinningMargin: { winnerId: TeamId; marginText: string; oppId: TeamId } | null;
}

export interface TournamentAwardItem {
  id: string;
  title: string;
  icon: string;
  playerId: string | null;
  playerName: string;
  teamId: TeamId | null;
  metricValue: string;
  criteria: string;
}

export interface TournamentState {
  id: string;
  edition: string;
  type: TournamentTypeId;
  name: string;
  format: MatchFormat;
  structure: TournamentStructure;
  teams: TeamId[];
  groupAssignments: Record<string, 'A' | 'B'>;
  stadiumId: string;
  includeQuarters: boolean;
  includeSemis: boolean;
  includeThirdPlace: boolean;
  fixtures: TournamentFixture[];
  stage: TournamentStage;
  championTeamId: TeamId | null;
  runnerUpTeamId: TeamId | null;
  playerOfTheTournamentId: string | null;
  playerOfTheTournamentName: string | null;
  activeFixtureId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TournamentHistoryEntry {
  id: string;
  tournamentId: string;
  name: string;
  edition: string;
  type: TournamentTypeId;
  format: MatchFormat;
  teams: TeamId[];
  championTeamId: TeamId;
  runnerUpTeamId: TeamId | null;
  finalSummary: string;
  playerOfTheTournamentName: string;
  completedAt: string;
  snapshot: TournamentState;
}
