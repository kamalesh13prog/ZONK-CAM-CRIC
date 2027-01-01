import { getPlayerById, getPlayersByTeam, getTeamMeta } from '@/database/playersDatabase';
import type { InternationalPlayerRecord, TeamId } from '@/database/types';
import type { MatchFormat } from '@/core/types';
import type { BowlingStyle } from '@/physics/CricketBallPhysics';

export interface TeamSquadConfig {
  teamId: TeamId;
  playingXiIds: string[];
  captainId: string | null;
  viceCaptainId: string | null;
  wicketkeeperId: string | null;
  activeBowlerId: string | null;
  /** Optional custom GLB asset ID overrides per player ID (connected to assetRegistry) */
  playerModelOverrides: Record<string, string>;
}

export interface SquadSelectionState {
  format: MatchFormat;
  battingTeamId: TeamId;
  bowlingTeamId: TeamId;
  squads: Record<string, TeamSquadConfig>;
}

const STORAGE_KEY = 'zonk-cricket-squads-v1';

function buildDefaultSquad(teamId: TeamId): TeamSquadConfig {
  const pool = getPlayersByTeam(teamId);
  const males = pool.filter((p) => p.gender === 'male');
  const source = males.length >= 11 ? males : pool;

  // Smart balanced XI selection: top batsmen, 1 WK, all-rounders, and bowlers
  const wk = source.find((p) => p.role === 'Wicketkeeper');
  const xi: InternationalPlayerRecord[] = [];
  if (wk) xi.push(wk);
  for (const p of source) {
    if (xi.length >= 11) break;
    if (!xi.some((x) => x.id === p.id)) xi.push(p);
  }

  const bowler =
    xi.find((p) => p.role === 'Bowler') ??
    xi.find((p) => p.role === 'All-rounder') ??
    xi[0];

  return {
    teamId,
    playingXiIds: xi.map((p) => p.id),
    captainId: xi[0]?.id ?? null,
    viceCaptainId: xi[1]?.id ?? xi[0]?.id ?? null,
    wicketkeeperId: wk?.id ?? xi[0]?.id ?? null,
    activeBowlerId: bowler?.id ?? null,
    playerModelOverrides: {},
  };
}

function loadInitialState(): SquadSelectionState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as SquadSelectionState;
      if (parsed && parsed.battingTeamId && parsed.bowlingTeamId && parsed.squads) {
        return parsed;
      }
    }
  } catch {
    // Ignore storage read errors
  }
  return {
    format: 'T20',
    battingTeamId: 'IND',
    bowlingTeamId: 'ENG',
    squads: {
      IND: buildDefaultSquad('IND'),
      ENG: buildDefaultSquad('ENG'),
    },
  };
}

export function isSpinBowlingStyle(style: string): boolean {
  return /off-break|leg-break|orthodox|wrist-spin/i.test(style);
}

/**
 * Manages international team selection, Playing XI, substitutes, captain, wicketkeeper,
 * bowling options, validation, GLB model overrides, and persistence.
 */
export class SquadManager {
  private state: SquadSelectionState = loadInitialState();
  private listeners = new Set<() => void>();

  onChange(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  private emit(): void {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch {
      // Ignore storage quota errors
    }
    this.listeners.forEach((cb) => cb());
  }

  getState(): SquadSelectionState {
    return this.state;
  }

  getFormat(): MatchFormat {
    return this.state.format;
  }

  setFormat(format: MatchFormat): void {
    this.state.format = format;
    this.emit();
  }

  getBattingTeamId(): TeamId {
    return this.state.battingTeamId;
  }

  getBowlingTeamId(): TeamId {
    return this.state.bowlingTeamId;
  }

  ensureSquad(teamId: TeamId): TeamSquadConfig {
    if (!this.state.squads[teamId]) {
      this.state.squads[teamId] = buildDefaultSquad(teamId);
    } else if (!this.state.squads[teamId].viceCaptainId) {
      const s = this.state.squads[teamId];
      s.viceCaptainId = s.playingXiIds.find((id) => id !== s.captainId) ?? s.playingXiIds[0] ?? null;
    }
    return this.state.squads[teamId];
  }

  setBattingTeam(teamId: TeamId): void {
    this.ensureSquad(teamId);
    if (this.state.bowlingTeamId === teamId) {
      // Swap cleanly so batting and bowling sides are always distinct
      this.state.bowlingTeamId = this.state.battingTeamId;
    }
    this.state.battingTeamId = teamId;
    this.emit();
  }

  setBowlingTeam(teamId: TeamId): void {
    this.ensureSquad(teamId);
    if (this.state.battingTeamId === teamId) {
      this.state.battingTeamId = this.state.bowlingTeamId;
    }
    this.state.bowlingTeamId = teamId;
    this.emit();
  }

  swapTeams(): void {
    const tmp = this.state.battingTeamId;
    this.state.battingTeamId = this.state.bowlingTeamId;
    this.state.bowlingTeamId = tmp;
    this.emit();
  }

  getPlayingXI(teamId: TeamId): InternationalPlayerRecord[] {
    const squad = this.ensureSquad(teamId);
    return squad.playingXiIds
      .map((id) => getPlayerById(id))
      .filter((p): p is InternationalPlayerRecord => Boolean(p));
  }

  getSubstitutes(teamId: TeamId): InternationalPlayerRecord[] {
    const squad = this.ensureSquad(teamId);
    const inXi = new Set(squad.playingXiIds);
    return getPlayersByTeam(teamId).filter((p) => !inXi.has(p.id));
  }

  /** Swaps a Playing XI player with a substitute cleanly (prevents duplicates & invalid XI sizes). */
  replacePlayer(teamId: TeamId, outPlayerId: string, inPlayerId: string): { ok: boolean; error?: string } {
    const squad = this.ensureSquad(teamId);
    const outIdx = squad.playingXiIds.indexOf(outPlayerId);
    if (outIdx < 0) return { ok: false, error: 'Player to replace is not in Playing XI.' };
    if (squad.playingXiIds.includes(inPlayerId)) {
      return { ok: false, error: 'Duplicate player is already in Playing XI.' };
    }
    const incoming = getPlayerById(inPlayerId);
    if (!incoming || incoming.country !== teamId) {
      return { ok: false, error: 'Replacement player does not belong to this team.' };
    }
    squad.playingXiIds[outIdx] = inPlayerId;
    if (squad.captainId === outPlayerId) squad.captainId = inPlayerId;
    if (squad.viceCaptainId === outPlayerId) squad.viceCaptainId = inPlayerId;
    if (squad.wicketkeeperId === outPlayerId) squad.wicketkeeperId = inPlayerId;
    if (squad.activeBowlerId === outPlayerId) squad.activeBowlerId = inPlayerId;
    this.emit();
    return { ok: true };
  }

  setCaptain(teamId: TeamId, playerId: string): boolean {
    const squad = this.ensureSquad(teamId);
    if (!squad.playingXiIds.includes(playerId)) return false;
    squad.captainId = playerId;
    this.emit();
    return true;
  }

  setViceCaptain(teamId: TeamId, playerId: string): boolean {
    const squad = this.ensureSquad(teamId);
    if (!squad.playingXiIds.includes(playerId)) return false;
    squad.viceCaptainId = playerId;
    this.emit();
    return true;
  }

  setWicketkeeper(teamId: TeamId, playerId: string): boolean {
    const squad = this.ensureSquad(teamId);
    if (!squad.playingXiIds.includes(playerId)) return false;
    squad.wicketkeeperId = playerId;
    this.emit();
    return true;
  }

  setActiveBowler(teamId: TeamId, playerId: string): boolean {
    const squad = this.ensureSquad(teamId);
    if (!squad.playingXiIds.includes(playerId)) return false;
    squad.activeBowlerId = playerId;
    this.emit();
    return true;
  }

  /** Reorders Playing XI batting order cleanly (prevents duplicates & preserves C/WK). */
  movePlayerInOrder(teamId: TeamId, fromIdx: number, toIdx: number): boolean {
    const squad = this.ensureSquad(teamId);
    if (
      fromIdx < 0 ||
      toIdx < 0 ||
      fromIdx >= squad.playingXiIds.length ||
      toIdx >= squad.playingXiIds.length ||
      fromIdx === toIdx
    ) {
      return false;
    }
    const [moved] = squad.playingXiIds.splice(fromIdx, 1);
    squad.playingXiIds.splice(toIdx, 0, moved);
    this.emit();
    return true;
  }

  getBowlingOptions(teamId: TeamId): InternationalPlayerRecord[] {
    const xi = this.getPlayingXI(teamId);
    const opts = xi.filter(
      (p) => p.role === 'Bowler' || p.role === 'All-rounder' || p.bowlingStyle !== 'None',
    );
    return opts.length > 0 ? opts : xi;
  }

  getActiveBowler(teamId: TeamId): InternationalPlayerRecord | null {
    const squad = this.ensureSquad(teamId);
    const p = squad.activeBowlerId ? getPlayerById(squad.activeBowlerId) : undefined;
    if (p && squad.playingXiIds.includes(p.id)) return p;
    return this.getBowlingOptions(teamId)[0] ?? null;
  }

  getActiveBowlerDeliveryStyle(teamId: TeamId): BowlingStyle {
    const b = this.getActiveBowler(teamId);
    if (!b) return 'pace';
    return isSpinBowlingStyle(b.bowlingStyle) ? 'spin' : 'pace';
  }

  setPlayerModelOverride(teamId: TeamId, playerId: string, glbAssetId: string | null): void {
    const squad = this.ensureSquad(teamId);
    if (glbAssetId) squad.playerModelOverrides[playerId] = glbAssetId;
    else delete squad.playerModelOverrides[playerId];
    this.emit();
  }

  getPlayerModelOverride(teamId: TeamId, playerId: string): string | null {
    return this.ensureSquad(teamId).playerModelOverrides[playerId] ?? null;
  }

  getActiveOnPitchInfo(): {
    striker: InternationalPlayerRecord | null;
    nonstriker: InternationalPlayerRecord | null;
    bowler: InternationalPlayerRecord | null;
    keeper: InternationalPlayerRecord | null;
    strikerModelId: string | null;
    bowlerModelId: string | null;
  } {
    const batXi = this.getPlayingXI(this.state.battingTeamId);
    const bowlSquad = this.ensureSquad(this.state.bowlingTeamId);
    const striker = batXi.find((p) => p.role === 'Batsman' || p.role === 'All-rounder') ?? batXi[0] ?? null;
    const nonstriker = batXi.find((p) => p.id !== striker?.id) ?? batXi[1] ?? null;
    const bowler = this.getActiveBowler(this.state.bowlingTeamId);
    const keeper =
      (bowlSquad.wicketkeeperId ? getPlayerById(bowlSquad.wicketkeeperId) : undefined) ??
      this.getPlayingXI(this.state.bowlingTeamId).find((p) => p.role === 'Wicketkeeper') ??
      null;

    return {
      striker,
      nonstriker,
      bowler,
      keeper,
      strikerModelId: striker ? this.getPlayerModelOverride(this.state.battingTeamId, striker.id) : null,
      bowlerModelId: bowler ? this.getPlayerModelOverride(this.state.bowlingTeamId, bowler.id) : null,
    };
  }

  validateSquad(teamId: TeamId): { valid: boolean; errors: string[] } {
    const squad = this.ensureSquad(teamId);
    const errors: string[] = [];
    const teamName = getTeamMeta(teamId).name;
    const unique = new Set(squad.playingXiIds);

    if (squad.playingXiIds.length !== 11) {
      errors.push(`${teamName} Playing XI must contain exactly 11 players (currently ${squad.playingXiIds.length}).`);
    }
    if (unique.size !== squad.playingXiIds.length) {
      errors.push(`${teamName} Playing XI contains duplicate players.`);
    }
    if (!squad.captainId || !unique.has(squad.captainId)) {
      errors.push(`${teamName} requires a Captain selected from the Playing XI.`);
    }
    if (!squad.wicketkeeperId || !unique.has(squad.wicketkeeperId)) {
      errors.push(`${teamName} requires a Wicketkeeper selected from the Playing XI.`);
    }
    if (this.state.battingTeamId === this.state.bowlingTeamId) {
      errors.push('Batting and Bowling teams must be different countries.');
    }
    return { valid: errors.length === 0, errors };
  }
}

export const squadManager = new SquadManager();
