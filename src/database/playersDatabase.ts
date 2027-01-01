import type {
  CompactPlayerTuple,
  InternationalPlayerRecord,
  InternationalTeamMeta,
  PlayerRole,
  TeamId,
} from './types';
import { TEAM_PLAYERS_GROUP_A } from './teams/groupA';
import { TEAM_PLAYERS_GROUP_B } from './teams/groupB';
import { TEAM_PLAYERS_GROUP_C } from './teams/groupC';
import { TEAM_PLAYERS_GROUP_D } from './teams/groupD';

export const INTERNATIONAL_TEAMS: InternationalTeamMeta[] = [
  { id: 'IND', name: 'India', shortCode: 'IND', region: 'Asia' },
  { id: 'AUS', name: 'Australia', shortCode: 'AUS', region: 'Oceania' },
  { id: 'ENG', name: 'England', shortCode: 'ENG', region: 'Europe' },
  { id: 'PAK', name: 'Pakistan', shortCode: 'PAK', region: 'Asia' },
  { id: 'NZ', name: 'New Zealand', shortCode: 'NZ', region: 'Oceania' },
  { id: 'SA', name: 'South Africa', shortCode: 'SA', region: 'Africa' },
  { id: 'SL', name: 'Sri Lanka', shortCode: 'SL', region: 'Asia' },
  { id: 'BAN', name: 'Bangladesh', shortCode: 'BAN', region: 'Asia' },
  { id: 'AFG', name: 'Afghanistan', shortCode: 'AFG', region: 'Asia' },
  { id: 'WI', name: 'West Indies', shortCode: 'WI', region: 'Americas' },
  { id: 'IRE', name: 'Ireland', shortCode: 'IRE', region: 'Europe' },
  { id: 'ZIM', name: 'Zimbabwe', shortCode: 'ZIM', region: 'Africa' },
];

const ROLE_MAP: Record<CompactPlayerTuple[1], PlayerRole> = {
  BAT: 'Batsman',
  BOWL: 'Bowler',
  AR: 'All-rounder',
  WK: 'Wicketkeeper',
};

function computeOverall(role: PlayerRole, bat: number, bowl: number, field: number): number {
  if (role === 'Batsman') return Math.round(bat * 0.78 + field * 0.14 + bowl * 0.08);
  if (role === 'Bowler') return Math.round(bowl * 0.78 + field * 0.12 + bat * 0.1);
  if (role === 'Wicketkeeper') return Math.round(bat * 0.62 + field * 0.34 + bowl * 0.04);
  return Math.round(bat * 0.44 + bowl * 0.44 + field * 0.12);
}

function hydrateTuple(teamId: TeamId, t: CompactPlayerTuple): InternationalPlayerRecord {
  const [fullName, rCode, bStyle, bowlStyle, jerseyNumber, gCode, bat, bowl, field] = t;
  const role = ROLE_MAP[rCode];
  const slug = `${teamId}_${fullName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;
  return {
    id: slug,
    fullName,
    country: teamId,
    role,
    battingStyle: bStyle === 'R' ? 'RHB' : 'LHB',
    bowlingStyle: bowlStyle,
    jerseyNumber,
    gender: gCode === 'M' ? 'male' : 'female',
    overallRating: computeOverall(role, bat, bowl, field),
    battingRating: bat,
    bowlingRating: bowl,
    fieldingRating: field,
  };
}

const RAW_BY_TEAM: Record<string, CompactPlayerTuple[]> = {
  ...TEAM_PLAYERS_GROUP_A,
  ...TEAM_PLAYERS_GROUP_B,
  ...TEAM_PLAYERS_GROUP_C,
  ...TEAM_PLAYERS_GROUP_D,
};

const playerMap = new Map<string, InternationalPlayerRecord>();
const playersByTeam = new Map<TeamId, InternationalPlayerRecord[]>();

function ingestTeamPlayers(teamId: TeamId, tuples: CompactPlayerTuple[]): void {
  const list = playersByTeam.get(teamId) ?? [];
  for (const tuple of tuples) {
    const rec = hydrateTuple(teamId, tuple);
    if (playerMap.has(rec.id)) continue;
    playerMap.set(rec.id, rec);
    list.push(rec);
  }
  playersByTeam.set(teamId, list);
}

for (const [teamId, tuples] of Object.entries(RAW_BY_TEAM)) {
  ingestTeamPlayers(teamId, tuples);
}

/** Register an additional international team dynamically without changing engine code. */
export function registerInternationalTeam(
  meta: InternationalTeamMeta,
  players: CompactPlayerTuple[] = [],
): void {
  if (!INTERNATIONAL_TEAMS.some((t) => t.id === meta.id)) {
    INTERNATIONAL_TEAMS.push(meta);
  }
  if (players.length > 0) {
    ingestTeamPlayers(meta.id, players);
  }
}

export function getAllPlayers(): InternationalPlayerRecord[] {
  return Array.from(playerMap.values());
}

export function getPlayerById(id: string): InternationalPlayerRecord | undefined {
  return playerMap.get(id);
}

export function getPlayersByTeam(teamId: TeamId): InternationalPlayerRecord[] {
  return playersByTeam.get(teamId) ?? [];
}

export function getTeamMeta(teamId: TeamId): InternationalTeamMeta {
  return INTERNATIONAL_TEAMS.find((t) => t.id === teamId) ?? INTERNATIONAL_TEAMS[0];
}

export function getDatabaseStats(): { teamCount: number; playerCount: number } {
  return {
    teamCount: INTERNATIONAL_TEAMS.length,
    playerCount: playerMap.size,
  };
}
