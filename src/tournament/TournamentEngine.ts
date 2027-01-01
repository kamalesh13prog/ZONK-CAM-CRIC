import type { MatchFormat } from '@/core/types';
import { getTeamMeta } from '@/database/playersDatabase';
import type { TeamId } from '@/database/types';
import { squadManager } from '@/teams/SquadManager';
import {
  ballsToOversDecimal,
  calculateNetRunRate,
  computeNrrOvers,
  formatBallsAsOvers,
  getFormatBallsQuota,
} from './NetRunRateCalculator';
import { computeTournamentAwards } from './TournamentAwards';
import { computeTournamentRecords, computeTournamentStats } from './TournamentStatistics';
import { tournamentStorage } from './TournamentStorage';
import {
  TOURNAMENT_PRESETS,
  TOURNAMENT_VENUES,
  type AggregatedPlayerStat,
  type FixtureResult,
  type InningsScoreSummary,
  type PlayerMatchStatLine,
  type PointsTableRow,
  type TournamentAwardItem,
  type TournamentFixture,
  type TournamentHistoryEntry,
  type TournamentRecords,
  type TournamentStage,
  type TournamentState,
  type TournamentStructure,
  type TournamentTypeId,
} from './types';

export { formatBallsAsOvers, ballsToOversDecimal };

export interface CreateTournamentOptions {
  type: TournamentTypeId;
  name?: string;
  edition?: string;
  format: MatchFormat;
  structure: TournamentStructure;
  teams: TeamId[];
  groupAssignments?: Record<string, 'A' | 'B'>;
  stadiumId: string;
  includeQuarters?: boolean;
  includeSemis?: boolean;
  includeThirdPlace?: boolean;
}

/**
 * Pure, modular, IndexedDB-persisted International Tournament Manager.
 * Strictly NO Career Mode, NO fake pre-seeded stats, NO random awards.
 * Integrates directly with the existing Phase 1-3 Teams, Squads & MatchEngine.
 */
export class TournamentEngine {
  private state: TournamentState | null = null;
  private savedList: TournamentState[] = [];
  private history: TournamentHistoryEntry[] = [];
  private listeners = new Set<() => void>();

  onChange(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  private emit(): void {
    if (this.state) {
      this.state.updatedAt = new Date().toISOString();
      const idx = this.savedList.findIndex((t) => t.id === this.state!.id);
      if (idx >= 0) this.savedList[idx] = this.state;
      else this.savedList.unshift(this.state);
      void tournamentStorage.saveTournament(this.state);
    }
    this.listeners.forEach((cb) => cb());
  }

  async loadSaved(): Promise<TournamentState | null> {
    this.savedList = await tournamentStorage.loadAllSaved();
    this.history = await tournamentStorage.loadHistory();
    if (this.savedList.length > 0) {
      this.state = this.savedList[0];
      this.listeners.forEach((cb) => cb());
      return this.state;
    }
    return null;
  }

  getSavedTournaments(): TournamentState[] {
    return [...this.savedList];
  }

  getHistory(): TournamentHistoryEntry[] {
    return [...this.history];
  }

  getState(): TournamentState | null {
    return this.state;
  }

  switchToTournament(tournamentId: string): TournamentState | null {
    const found = this.savedList.find((t) => t.id === tournamentId);
    if (!found) return null;
    this.state = found;
    this.listeners.forEach((cb) => cb());
    return found;
  }

  async deleteSavedTournament(tournamentId: string): Promise<void> {
    this.savedList = await tournamentStorage.deleteTournament(tournamentId);
    if (this.state?.id === tournamentId) {
      this.state = this.savedList[0] ?? null;
    }
    this.listeners.forEach((cb) => cb());
  }

  async deleteHistoryEntry(entryId: string): Promise<void> {
    this.history = await tournamentStorage.deleteHistoryEntry(entryId);
    this.listeners.forEach((cb) => cb());
  }

  clearTournament(): void {
    if (this.state) {
      void tournamentStorage.deleteTournament(this.state.id);
      this.savedList = this.savedList.filter((t) => t.id !== this.state!.id);
    }
    this.state = null;
    this.listeners.forEach((cb) => cb());
  }

  createTournament(opts: CreateTournamentOptions): TournamentState {
    const preset = TOURNAMENT_PRESETS.find((p) => p.id === opts.type) ?? TOURNAMENT_PRESETS[0];
    const uniqueTeams = Array.from(new Set(opts.teams));
    const minTeams = opts.type === 'custom' ? 2 : preset.minTeams;
    if (uniqueTeams.length < minTeams) {
      throw new Error(`Please select at least ${minTeams} unique international teams.`);
    }

    const usesGroups =
      (opts.structure === 'groups' || opts.structure === 'group_knockout') && uniqueTeams.length >= 4;
    const structure: TournamentStructure =
      uniqueTeams.length <= 3 && (opts.structure === 'groups' || opts.structure === 'group_knockout')
        ? 'round_robin'
        : opts.structure;

    // Build validated non-duplicate group assignments (auto-split if not provided)
    const groupAssignments: Record<string, 'A' | 'B'> = {};
    const half = Math.ceil(uniqueTeams.length / 2);
    uniqueTeams.forEach((t, i) => {
      const assigned = opts.groupAssignments?.[t];
      groupAssignments[t] = assigned === 'A' || assigned === 'B' ? assigned : i < half ? 'A' : 'B';
    });
    if (usesGroups) {
      const aCount = uniqueTeams.filter((t) => groupAssignments[t] === 'A').length;
      const bCount = uniqueTeams.filter((t) => groupAssignments[t] === 'B').length;
      if (aCount < 2 || bCount < 2) {
        uniqueTeams.forEach((t, i) => {
          groupAssignments[t] = i < half ? 'A' : 'B';
        });
      }
    }

    const includeQuarters = Boolean(
      opts.includeQuarters && uniqueTeams.length >= 8 && structure !== 'groups',
    );
    const includeSemis =
      structure === 'knockout'
        ? uniqueTeams.length >= 4
        : opts.includeSemis ?? uniqueTeams.length >= 4;
    const includeThirdPlace = Boolean(opts.includeThirdPlace && includeSemis);

    const tournamentId = `trn_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    const fixtures = this.generateFixtures(
      tournamentId,
      opts.type,
      uniqueTeams,
      groupAssignments,
      opts.format,
      structure,
      opts.stadiumId,
      includeQuarters,
      includeSemis,
      includeThirdPlace,
    );

    const initialStage: TournamentStage =
      structure === 'knockout'
        ? includeQuarters && uniqueTeams.length >= 8
          ? 'quarter_final'
          : uniqueTeams.length >= 4
            ? 'semi_final'
            : 'final'
        : 'group';

    const year = new Date().getFullYear();
    this.state = {
      id: tournamentId,
      edition: opts.edition?.trim() || `${year} Edition`,
      type: opts.type,
      name: opts.name?.trim() || preset.name,
      format: opts.format,
      structure,
      teams: uniqueTeams,
      groupAssignments,
      stadiumId: opts.stadiumId,
      includeQuarters,
      includeSemis,
      includeThirdPlace,
      fixtures,
      stage: initialStage,
      championTeamId: null,
      runnerUpTeamId: null,
      playerOfTheTournamentId: null,
      playerOfTheTournamentName: null,
      activeFixtureId: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    this.emit();
    return this.state;
  }

  private generateFixtures(
    tournamentId: string,
    type: TournamentTypeId,
    teams: TeamId[],
    groupAssignments: Record<string, 'A' | 'B'>,
    format: MatchFormat,
    structure: TournamentStructure,
    defaultStadiumId: string,
    includeQuarters: boolean,
    includeSemis: boolean,
    includeThirdPlace: boolean,
  ): TournamentFixture[] {
    const fixtures: TournamentFixture[] = [];
    const seenPairs = new Set<string>();
    let matchNumber = 1;
    const venueCycle = (n: number) =>
      n === 1 ? defaultStadiumId : TOURNAMENT_VENUES[(n - 1) % TOURNAMENT_VENUES.length].id;

    const addGroupPairs = (groupTeams: TeamId[], groupName: string, doubleRR = false) => {
      const rounds = doubleRR ? 2 : 1;
      for (let r = 0; r < rounds; r++) {
        for (let i = 0; i < groupTeams.length; i++) {
          for (let j = i + 1; j < groupTeams.length; j++) {
            const a = r === 0 ? groupTeams[i] : groupTeams[j];
            const b = r === 0 ? groupTeams[j] : groupTeams[i];
            if (a === b) continue; // Prevent self-play
            const key = `${groupName}:${r}:${a}:${b}`;
            if (seenPairs.has(key)) continue; // Prevent duplicate fixtures
            seenPairs.add(key);

            fixtures.push({
              id: `m_${matchNumber}`,
              tournamentId,
              matchNumber,
              stage: 'group',
              stageLabel:
                groupName === 'ALL'
                  ? `League Match ${matchNumber}`
                  : `Group ${groupName} · M${matchNumber}`,
              groupName,
              teamA: a,
              teamB: b,
              format,
              stadiumId: venueCycle(matchNumber),
              status: 'ready',
              tossWinner: null,
              tossDecision: null,
              result: null,
            });
            matchNumber++;
          }
        }
      }
    };

    const usesGroups =
      (structure === 'groups' || structure === 'group_knockout') && teams.length >= 4;

    if (usesGroups) {
      const groupA = teams.filter((t) => groupAssignments[t] === 'A');
      const groupB = teams.filter((t) => groupAssignments[t] === 'B');
      addGroupPairs(groupA, 'A', false);
      addGroupPairs(groupB, 'B', false);
    } else if (structure === 'round_robin' || structure === 'double_round_robin') {
      addGroupPairs(teams, 'ALL', structure === 'double_round_robin' || type === 'tri_series');
    }

    const pushKnockout = (
      id: string,
      stage: TournamentFixture['stage'],
      stageLabel: string,
      groupName: string,
      teamA: TeamId | null,
      teamB: TeamId | null,
    ) => {
      fixtures.push({
        id,
        tournamentId,
        matchNumber: matchNumber++,
        stage,
        stageLabel,
        groupName,
        teamA,
        teamB,
        format,
        stadiumId: defaultStadiumId,
        status: teamA && teamB ? 'ready' : 'upcoming',
        tossWinner: null,
        tossDecision: null,
        result: null,
      });
    };

    if (structure === 'knockout') {
      if (includeQuarters && teams.length >= 8) {
        pushKnockout('qf_1', 'quarter_final', 'Quarter-Final 1', 'QF1', teams[0], teams[7]);
        pushKnockout('qf_2', 'quarter_final', 'Quarter-Final 2', 'QF2', teams[3], teams[4]);
        pushKnockout('qf_3', 'quarter_final', 'Quarter-Final 3', 'QF3', teams[1], teams[6]);
        pushKnockout('qf_4', 'quarter_final', 'Quarter-Final 4', 'QF4', teams[2], teams[5]);
        pushKnockout('sf_1', 'semi_final', 'Semi-Final 1', 'SF1', null, null);
        pushKnockout('sf_2', 'semi_final', 'Semi-Final 2', 'SF2', null, null);
      } else if (teams.length >= 4) {
        pushKnockout('sf_1', 'semi_final', 'Semi-Final 1', 'SF1', teams[0], teams[3]);
        pushKnockout('sf_2', 'semi_final', 'Semi-Final 2', 'SF2', teams[1], teams[2]);
      }
      if (includeThirdPlace && teams.length >= 4) {
        pushKnockout('third_1', 'third_place', '3rd-Place Playoff', '3RD', null, null);
      }
      pushKnockout(
        'final_1',
        'final',
        'Grand Final',
        'FINAL',
        teams.length === 2 ? teams[0] : null,
        teams.length === 2 ? teams[1] : null,
      );
    } else if (structure !== 'groups') {
      if (includeQuarters && teams.length >= 8) {
        pushKnockout('qf_1', 'quarter_final', 'Quarter-Final 1', 'QF1', null, null);
        pushKnockout('qf_2', 'quarter_final', 'Quarter-Final 2', 'QF2', null, null);
        pushKnockout('qf_3', 'quarter_final', 'Quarter-Final 3', 'QF3', null, null);
        pushKnockout('qf_4', 'quarter_final', 'Quarter-Final 4', 'QF4', null, null);
      }
      if (includeSemis && teams.length >= 4) {
        pushKnockout('sf_1', 'semi_final', 'Semi-Final 1', 'SF1', null, null);
        pushKnockout('sf_2', 'semi_final', 'Semi-Final 2', 'SF2', null, null);
      }
      if (includeThirdPlace && includeSemis && teams.length >= 4) {
        pushKnockout('third_1', 'third_place', '3rd-Place Playoff', '3RD', null, null);
      }
      pushKnockout('final_1', 'final', 'Grand Final', 'FINAL', null, null);
    } else {
      // 'groups' still ends cleanly with SF + Final (or Final) if teams >= 4
      if (includeSemis && teams.length >= 4) {
        pushKnockout('sf_1', 'semi_final', 'Semi-Final 1', 'SF1', null, null);
        pushKnockout('sf_2', 'semi_final', 'Semi-Final 2', 'SF2', null, null);
      }
      if (includeThirdPlace && includeSemis && teams.length >= 4) {
        pushKnockout('third_1', 'third_place', '3rd-Place Playoff', '3RD', null, null);
      }
      pushKnockout('final_1', 'final', 'Grand Final', 'FINAL', null, null);
    }

    return fixtures;
  }

  setFixtureVenue(fixtureId: string, stadiumId: string): void {
    const f = this.state?.fixtures.find((x) => x.id === fixtureId);
    if (!f || !TOURNAMENT_VENUES.some((v) => v.id === stadiumId)) return;
    f.stadiumId = stadiumId;
    this.emit();
  }

  performToss(
    fixtureId: string,
    decision?: 'bat' | 'bowl',
  ): { winnerId: TeamId; decision: 'bat' | 'bowl' } | null {
    const f = this.state?.fixtures.find((x) => x.id === fixtureId);
    if (!f || !f.teamA || !f.teamB) return null;
    const winnerId = Math.random() < 0.5 ? f.teamA : f.teamB;
    const chosen = decision ?? (Math.random() < 0.55 ? 'bat' : 'bowl');
    f.tossWinner = winnerId;
    f.tossDecision = chosen;
    this.state!.activeFixtureId = fixtureId;
    this.emit();
    return { winnerId, decision: chosen };
  }

  setTossDecision(fixtureId: string, decision: 'bat' | 'bowl'): void {
    const f = this.state?.fixtures.find((x) => x.id === fixtureId);
    if (!f || !f.tossWinner) return;
    f.tossDecision = decision;
    this.emit();
  }

  setActiveFixture(fixtureId: string | null): void {
    if (!this.state) return;
    this.state.activeFixtureId = fixtureId;
    const f = fixtureId ? this.state.fixtures.find((x) => x.id === fixtureId) : undefined;
    if (f && (f.status === 'upcoming' || f.status === 'ready')) {
      f.status = 'in_progress';
    }
    this.emit();
  }

  /** Marks a group fixture as No Result / Abandoned (awards 1 pt each, excluded from NRR). */
  markFixtureNoResult(fixtureId: string, kind: 'no_result' | 'abandoned' = 'no_result'): void {
    const f = this.state?.fixtures.find((x) => x.id === fixtureId);
    if (!f || !f.teamA || !f.teamB || f.stage !== 'group' || f.status === 'completed') return;
    f.status = kind;
    f.result = {
      teamAScore: { teamId: f.teamA, runs: 0, wickets: 0, balls: 0, oversText: '0.0', nrrOvers: 0 },
      teamBScore: { teamId: f.teamB, runs: 0, wickets: 0, balls: 0, oversText: '0.0', nrrOvers: 0 },
      winnerId: null,
      outcome: 'no_result',
      summaryText: kind === 'abandoned' ? 'MATCH ABANDONED (1 pt each)' : 'NO RESULT (1 pt each)',
      playerOfTheMatchId: null,
      playerOfTheMatchName: 'N/A',
      playerStats: [],
      source: 'played',
    };
    this.advanceTournamentProgression();
    this.emit();
  }

  /** Computes official ICC points table & Net Run Rate from completed/NR group fixtures. */
  getPointsTable(groupFilter?: string): PointsTableRow[] {
    if (!this.state) return [];
    const rows = new Map<string, PointsTableRow>();
    const usesGroups =
      (this.state.structure === 'groups' || this.state.structure === 'group_knockout') &&
      this.state.teams.length >= 4;

    for (const teamId of this.state.teams) {
      const gName = usesGroups ? this.state.groupAssignments[teamId] ?? 'A' : 'ALL';
      if (groupFilter && gName !== groupFilter) continue;
      rows.set(teamId, {
        teamId,
        groupName: gName,
        played: 0,
        won: 0,
        lost: 0,
        tied: 0,
        noResult: 0,
        points: 0,
        runsScored: 0,
        ballsFaced: 0,
        oversFaced: 0,
        runsConceded: 0,
        ballsBowled: 0,
        oversBowled: 0,
        nrr: 0,
        qualified: false,
      });
    }

    for (const f of this.state.fixtures) {
      if (f.stage !== 'group' || !f.result || !f.teamA || !f.teamB) continue;
      if (f.status !== 'completed' && f.status !== 'no_result' && f.status !== 'abandoned') continue;
      const rA = rows.get(f.teamA);
      const rB = rows.get(f.teamB);
      const res = f.result;

      const applySide = (
        row: PointsTableRow | undefined,
        myId: TeamId,
        myScore: InningsScoreSummary,
        oppScore: InningsScoreSummary,
      ) => {
        if (!row) return;
        row.played += 1;
        if (res.outcome === 'no_result') {
          row.noResult += 1;
          row.points += 1;
          return;
        }
        row.runsScored += myScore.runs;
        row.ballsFaced += myScore.balls;
        row.oversFaced += myScore.nrrOvers;
        row.runsConceded += oppScore.runs;
        row.ballsBowled += oppScore.balls;
        row.oversBowled += oppScore.nrrOvers;

        if (res.outcome === 'tie') {
          row.tied += 1;
          row.points += 1;
        } else if (res.winnerId === myId) {
          row.won += 1;
          row.points += 2;
        } else {
          row.lost += 1;
        }
      };

      applySide(rA, f.teamA, res.teamAScore, res.teamBScore);
      applySide(rB, f.teamB, res.teamBScore, res.teamAScore);
    }

    const list = Array.from(rows.values()).map((r) => ({
      ...r,
      nrr: calculateNetRunRate(r.runsScored, r.oversFaced, r.runsConceded, r.oversBowled),
    }));

    list.sort(
      (a, b) =>
        b.points - a.points ||
        b.nrr - a.nrr ||
        b.won - a.won ||
        b.runsScored - a.runsScored,
    );

    const qualCount = groupFilter
      ? this.state.includeQuarters
        ? 4
        : 2
      : this.state.includeQuarters
        ? 8
        : this.state.includeSemis
          ? 4
          : 2;

    list.forEach((r, idx) => {
      r.qualified = r.played > 0 && idx < qualCount;
    });

    return list;
  }

  getStatistics(): AggregatedPlayerStat[] {
    if (!this.state) return [];
    return computeTournamentStats(this.state.fixtures);
  }

  getRecords(): TournamentRecords {
    const empty: TournamentRecords = {
      highestTeamTotal: null,
      lowestTeamTotal: null,
      highestIndividualScore: null,
      bestBowlingFigures: null,
      mostSixes: null,
      mostFours: null,
      highestSuccessfulChase: null,
      biggestWinningMargin: null,
    };
    if (!this.state) return empty;
    return computeTournamentRecords(this.state.fixtures, this.getStatistics());
  }

  getAwards(): TournamentAwardItem[] {
    return computeTournamentAwards(this.getStatistics());
  }

  /**
   * Simulates a match realistically using each team's actual Playing XI ratings
   * (batting, bowling & fielding ratings from the Phase 3 international database).
   */
  simulateFixture(fixtureId: string): FixtureResult | null {
    if (!this.state) return null;
    const f = this.state.fixtures.find((x) => x.id === fixtureId);
    if (!f || !f.teamA || !f.teamB || f.status === 'completed') return null;

    const quotaBalls = getFormatBallsQuota(f.format);
    const maxOvers = quotaBalls / 6;

    const xiA = squadManager.getPlayingXI(f.teamA);
    const xiB = squadManager.getPlayingXI(f.teamB);

    const avg = (arr: number[]) => (arr.length ? arr.reduce((s, v) => s + v, 0) / arr.length : 75);
    const batStrA = avg(xiA.slice(0, 7).map((p) => p.battingRating));
    const bowlStrA = avg(xiA.slice(-5).map((p) => p.bowlingRating));
    const batStrB = avg(xiB.slice(0, 7).map((p) => p.battingRating));
    const bowlStrB = avg(xiB.slice(-5).map((p) => p.bowlingRating));

    const stats: PlayerMatchStatLine[] = [];
    const buildInnings = (
      battingTeam: TeamId,
      batXI: typeof xiA,
      bowlXI: typeof xiA,
      batStr: number,
      oppBowlStr: number,
      targetToChase: number | null,
    ): InningsScoreSummary => {
      const skillDelta = (batStr - oppBowlStr) / 100;
      const baseRunRate =
        f.format === 'T20'
          ? 7.8 + skillDelta * 2.8 + (Math.random() - 0.5) * 2.2
          : f.format === 'ODI'
            ? 5.5 + skillDelta * 1.9 + (Math.random() - 0.5) * 1.5
            : 3.3 + skillDelta * 1.1 + (Math.random() - 0.5) * 0.9;

      let totalRuns = Math.max(
        Math.round(maxOvers * 2.8),
        Math.round(maxOvers * Math.max(2.2, baseRunRate)),
      );
      let wickets = Math.min(
        10,
        Math.max(2, Math.round(5.5 - skillDelta * 3.5 + (Math.random() - 0.5) * 4.5)),
      );
      let balls =
        wickets === 10
          ? Math.max(Math.round(quotaBalls * 0.72), quotaBalls - Math.round(Math.random() * 24))
          : quotaBalls;

      if (targetToChase !== null && totalRuns >= targetToChase) {
        totalRuns = targetToChase + Math.floor(Math.random() * 5);
        wickets = Math.min(9, Math.max(1, wickets - 1));
        balls = Math.max(
          Math.round(quotaBalls * 0.55),
          Math.round(quotaBalls * (0.76 + Math.random() * 0.22)),
        );
      }

      const batLines: PlayerMatchStatLine[] = batXI.map((p, idx) => ({
        playerId: p.id,
        playerName: p.fullName,
        teamId: battingTeam,
        runs: 0,
        ballsFaced: 0,
        fours: 0,
        sixes: 0,
        dismissed: idx < wickets,
        wickets: 0,
        runsConceded: 0,
        ballsBowled: 0,
        maidens: 0,
        catches: 0,
        runOuts: 0,
        stumpings: 0,
      }));

      let runsLeft = totalRuns;
      let ballsLeft = balls;
      const battersUsed = Math.min(batXI.length, Math.max(3, wickets + 2));
      for (let i = 0; i < battersUsed && runsLeft > 0; i++) {
        const w = (batXI[i].battingRating / 100) * (1.35 - i * 0.08);
        const share =
          i === battersUsed - 1
            ? runsLeft
            : Math.min(
                runsLeft,
                Math.round(totalRuns * Math.max(0.05, w * 0.24 * (0.65 + Math.random() * 0.7))),
              );
        const bf = Math.max(
          1,
          Math.min(
            ballsLeft,
            Math.round(share / (f.format === 'T20' ? 1.25 : f.format === 'ODI' ? 0.9 : 0.56)),
          ),
        );
        batLines[i].runs = share;
        batLines[i].ballsFaced = bf;
        batLines[i].fours = Math.floor((share * 0.36) / 4);
        batLines[i].sixes =
          f.format === 'TEST' ? Math.floor(Math.random() * 2) : Math.floor((share * 0.16) / 6);
        runsLeft -= share;
        ballsLeft = Math.max(0, ballsLeft - bf);
      }

      const bowlers = bowlXI.slice(-5);
      let wktLeft = wickets;
      let bowlRunsLeft = totalRuns;
      const perBowlerBalls = Math.floor(balls / bowlers.length);
      bowlers.forEach((b, idx) => {
        const line = stats.find((x) => x.playerId === b.id);
        const targetObj: PlayerMatchStatLine = line ?? {
          playerId: b.id,
          playerName: b.fullName,
          teamId: b.country,
          runs: 0,
          ballsFaced: 0,
          fours: 0,
          sixes: 0,
          dismissed: false,
          wickets: 0,
          runsConceded: 0,
          ballsBowled: 0,
          maidens: 0,
          catches: 0,
          runOuts: 0,
          stumpings: 0,
        };
        const wk =
          idx === bowlers.length - 1
            ? wktLeft
            : Math.min(wktLeft, Math.floor(Math.random() * Math.min(4, wktLeft + 1)));
        const rc =
          idx === bowlers.length - 1
            ? bowlRunsLeft
            : Math.min(
                bowlRunsLeft,
                Math.round(totalRuns / bowlers.length + (Math.random() - 0.5) * 14),
              );
        targetObj.wickets += wk;
        targetObj.runsConceded += Math.max(0, rc);
        targetObj.ballsBowled += perBowlerBalls;
        if (rc < perBowlerBalls * 0.5 && f.format !== 'T20') {
          targetObj.maidens = (targetObj.maidens ?? 0) + 1;
        }
        wktLeft -= wk;
        bowlRunsLeft -= Math.max(0, rc);
        if (!line) stats.push(targetObj);
      });

      const catchCount = Math.max(0, Math.floor(wickets * 0.6));
      for (let c = 0; c < catchCount; c++) {
        const fPlayer = bowlXI[Math.floor(Math.random() * bowlXI.length)];
        const existing = stats.find((x) => x.playerId === fPlayer.id);
        if (existing) existing.catches += 1;
        else {
          stats.push({
            playerId: fPlayer.id,
            playerName: fPlayer.fullName,
            teamId: fPlayer.country,
            runs: 0,
            ballsFaced: 0,
            fours: 0,
            sixes: 0,
            dismissed: false,
            wickets: 0,
            runsConceded: 0,
            ballsBowled: 0,
            maidens: 0,
            catches: 1,
            runOuts: 0,
            stumpings: 0,
          });
        }
      }

      // Wicketkeeper stumping / run-out realism
      const keeper = bowlXI.find((p) => /wicketkeeper/i.test(p.role)) ?? bowlXI[0];
      if (keeper && wickets >= 4 && Math.random() < 0.4) {
        const kLine = stats.find((x) => x.playerId === keeper.id);
        if (kLine) kLine.stumpings = (kLine.stumpings ?? 0) + 1;
      }
      if (wickets >= 5 && Math.random() < 0.35) {
        const rPlayer = bowlXI[Math.floor(Math.random() * bowlXI.length)];
        const rLine = stats.find((x) => x.playerId === rPlayer.id);
        if (rLine) rLine.runOuts = (rLine.runOuts ?? 0) + 1;
      }

      for (const bl of batLines) {
        const existing = stats.find((x) => x.playerId === bl.playerId);
        if (existing) {
          existing.runs += bl.runs;
          existing.ballsFaced += bl.ballsFaced;
          existing.fours += bl.fours;
          existing.sixes += bl.sixes;
          existing.dismissed = existing.dismissed || bl.dismissed;
        } else {
          stats.push(bl);
        }
      }

      return {
        teamId: battingTeam,
        runs: totalRuns,
        wickets,
        balls,
        oversText: formatBallsAsOvers(balls),
        nrrOvers: computeNrrOvers(balls, wickets, maxOvers),
      };
    };

    const innA = buildInnings(f.teamA, xiA, xiB, batStrA, bowlStrB, null);
    const innB = buildInnings(f.teamB, xiB, xiA, batStrB, bowlStrA, innA.runs + 1);

    let winnerId: TeamId | null = null;
    let outcome: FixtureResult['outcome'] = 'tie';
    let summaryText = 'MATCH TIED!';

    if (innA.runs > innB.runs) {
      winnerId = f.teamA;
      outcome = 'win';
      summaryText = `${getTeamMeta(f.teamA).shortCode} won by ${innA.runs - innB.runs} runs`;
    } else if (innB.runs > innA.runs) {
      winnerId = f.teamB;
      outcome = 'win';
      summaryText = `${getTeamMeta(f.teamB).shortCode} won by ${Math.max(1, 10 - innB.wickets)} wickets`;
    }

    const sortedImpact = [...stats].sort(
      (a, b) =>
        b.runs + b.sixes * 4 + b.wickets * 24 + b.catches * 10 -
        (a.runs + a.sixes * 4 + a.wickets * 24 + a.catches * 10),
    );
    const potm = sortedImpact[0] ?? null;

    const result: FixtureResult = {
      teamAScore: innA,
      teamBScore: innB,
      winnerId,
      outcome,
      summaryText,
      playerOfTheMatchId: potm?.playerId ?? null,
      playerOfTheMatchName: potm?.playerName ?? 'TBD',
      playerStats: stats,
      source: 'simulated',
      batFirstTeamId: f.teamA,
    };

    this.recordFixtureResult(fixtureId, result);
    return result;
  }

  /** Records a completed match result (played live in 3D or simulated) and progresses brackets! */
  recordFixtureResult(fixtureId: string, result: FixtureResult): void {
    if (!this.state) return;
    const f = this.state.fixtures.find((x) => x.id === fixtureId);
    if (!f) return;

    f.result = result;
    f.status = 'completed';
    if (this.state.activeFixtureId === fixtureId) {
      this.state.activeFixtureId = null;
    }

    this.advanceTournamentProgression();
    this.emit();
  }

  private advanceTournamentProgression(): void {
    if (!this.state) return;
    const groupFixtures = this.state.fixtures.filter((f) => f.stage === 'group');
    const isResolved = (f: TournamentFixture) =>
      f.status === 'completed' || f.status === 'no_result' || f.status === 'abandoned';
    const allGroupsDone = groupFixtures.every(isResolved);

    const qfs = this.state.fixtures.filter((f) => f.stage === 'quarter_final');
    const sf1 = this.state.fixtures.find((f) => f.id === 'sf_1');
    const sf2 = this.state.fixtures.find((f) => f.id === 'sf_2');
    const thirdMatch = this.state.fixtures.find((f) => f.id === 'third_1');
    const finalMatch = this.state.fixtures.find((f) => f.id === 'final_1');

    const readyUp = (f: TournamentFixture | undefined, a: TeamId | null, b: TeamId | null) => {
      if (!f || !a || !b) return;
      f.teamA = a;
      f.teamB = b;
      if (f.status === 'upcoming') f.status = 'ready';
    };

    const usesGroups =
      (this.state.structure === 'groups' || this.state.structure === 'group_knockout') &&
      this.state.teams.length >= 4;

    // 1. Seed Quarter-Finals once group stage completes
    if (groupFixtures.length > 0 && allGroupsDone && qfs.length === 4 && !qfs[0].teamA) {
      if (usesGroups) {
        const tA = this.getPointsTable('A');
        const tB = this.getPointsTable('B');
        readyUp(qfs[0], tA[0]?.teamId ?? null, tB[3]?.teamId ?? null);
        readyUp(qfs[1], tA[1]?.teamId ?? null, tB[2]?.teamId ?? null);
        readyUp(qfs[2], tB[0]?.teamId ?? null, tA[3]?.teamId ?? null);
        readyUp(qfs[3], tB[1]?.teamId ?? null, tA[2]?.teamId ?? null);
      } else {
        const t = this.getPointsTable();
        readyUp(qfs[0], t[0]?.teamId ?? null, t[7]?.teamId ?? null);
        readyUp(qfs[1], t[3]?.teamId ?? null, t[4]?.teamId ?? null);
        readyUp(qfs[2], t[1]?.teamId ?? null, t[6]?.teamId ?? null);
        readyUp(qfs[3], t[2]?.teamId ?? null, t[5]?.teamId ?? null);
      }
      this.state.stage = 'quarter_final';
    }

    // 2. Seed Semi-Finals from Quarter-Finals OR from Group/League table
    if (sf1 && sf2 && (!sf1.teamA || !sf1.teamB)) {
      if (qfs.length === 4 && qfs.every((q) => q.status === 'completed')) {
        const w = (q: TournamentFixture) => q.result?.winnerId ?? q.teamA;
        readyUp(sf1, w(qfs[0]), w(qfs[1]));
        readyUp(sf2, w(qfs[2]), w(qfs[3]));
        this.state.stage = 'semi_final';
      } else if (qfs.length === 0 && groupFixtures.length > 0 && allGroupsDone) {
        if (usesGroups) {
          const tableA = this.getPointsTable('A');
          const tableB = this.getPointsTable('B');
          readyUp(sf1, tableA[0]?.teamId ?? this.state.teams[0], tableB[1]?.teamId ?? this.state.teams[1]);
          readyUp(sf2, tableB[0]?.teamId ?? this.state.teams[2], tableA[1]?.teamId ?? this.state.teams[3]);
        } else {
          const table = this.getPointsTable();
          readyUp(sf1, table[0]?.teamId ?? this.state.teams[0], table[3]?.teamId ?? this.state.teams[3]);
          readyUp(sf2, table[1]?.teamId ?? this.state.teams[1], table[2]?.teamId ?? this.state.teams[2]);
        }
        this.state.stage = 'semi_final';
      }
    }

    // 3. Direct Final if no semis
    if (!sf1 && qfs.length === 0 && groupFixtures.length > 0 && allGroupsDone && finalMatch && !finalMatch.teamA) {
      const table = this.getPointsTable();
      readyUp(finalMatch, table[0]?.teamId ?? this.state.teams[0], table[1]?.teamId ?? this.state.teams[1]);
      this.state.stage = 'final';
    }

    // 4. Seed 3rd-Place & Final once both Semi-Finals complete
    if (sf1 && sf2 && sf1.status === 'completed' && sf2.status === 'completed') {
      const w1 = sf1.result?.winnerId ?? sf1.teamA;
      const w2 = sf2.result?.winnerId ?? sf2.teamA;
      const l1 = w1 === sf1.teamA ? sf1.teamB : sf1.teamA;
      const l2 = w2 === sf2.teamA ? sf2.teamB : sf2.teamA;
      if (thirdMatch && (!thirdMatch.teamA || !thirdMatch.teamB)) {
        readyUp(thirdMatch, l1, l2);
        if (this.state.stage !== 'final') this.state.stage = 'third_place';
      }
      if (finalMatch && (!finalMatch.teamA || !finalMatch.teamB)) {
        readyUp(finalMatch, w1, w2);
        this.state.stage = 'final';
      }
    }

    // 5. Crown Champion, Runner-Up, Player of the Tournament & archive to History!
    if (finalMatch && finalMatch.status === 'completed' && finalMatch.result) {
      const champion = finalMatch.result.winnerId ?? finalMatch.teamA!;
      const runnerUp = champion === finalMatch.teamA ? finalMatch.teamB : finalMatch.teamA;
      this.state.stage = 'completed';
      this.state.championTeamId = champion;
      this.state.runnerUpTeamId = runnerUp ?? null;

      const awards = this.getAwards();
      const pott = awards.find((a) => a.id === 'pott');
      this.state.playerOfTheTournamentId = pott?.playerId ?? null;
      this.state.playerOfTheTournamentName = pott?.playerName ?? null;

      const entry: TournamentHistoryEntry = {
        id: `hist_${this.state.id}`,
        tournamentId: this.state.id,
        name: this.state.name,
        edition: this.state.edition,
        type: this.state.type,
        format: this.state.format,
        teams: [...this.state.teams],
        championTeamId: champion,
        runnerUpTeamId: runnerUp ?? null,
        finalSummary: finalMatch.result.summaryText,
        playerOfTheTournamentName: this.state.playerOfTheTournamentName ?? 'TBD',
        completedAt: new Date().toISOString(),
        snapshot: JSON.parse(JSON.stringify(this.state)) as TournamentState,
      };
      if (!this.history.some((h) => h.tournamentId === entry.tournamentId)) {
        this.history.unshift(entry);
        void tournamentStorage.archiveToHistory(entry);
      }
    }
  }
}

export const tournamentEngine = new TournamentEngine();
