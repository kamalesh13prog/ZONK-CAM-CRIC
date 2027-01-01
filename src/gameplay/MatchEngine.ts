import type { MatchFormat } from '@/core/types';

export type BallEventKind =
  | 'dot'
  | 'runs'
  | 'four'
  | 'six'
  | 'wicket'
  | 'wide'
  | 'no_ball';

export interface BallEventRecord {
  kind: BallEventKind;
  runs: number;
  label: string;
  badge: string;
}

export interface MatchScoreSnapshot {
  format: MatchFormat;
  battingTeam: string;
  bowlingTeam: string;
  innings: 1 | 2;
  runs: number;
  wickets: number;
  ballsInOver: number;
  oversCompleted: number;
  maxOvers: number;
  oversText: string;
  targetRuns: number | null;
  freeHit: boolean;
  status: 'ready' | 'playing' | 'innings_break' | 'finished';
  resultText: string;
  bestRuns: number;
  currentOverBadges: string[];
  lastEvent: BallEventRecord | null;
}

const BEST_RUNS_STORAGE_KEY = 'zonk-cricket-best-runs-v1';

function readBestRuns(): number {
  try {
    const raw = window.localStorage.getItem(BEST_RUNS_STORAGE_KEY);
    const num = raw ? Number(raw) : 0;
    return Number.isFinite(num) && num >= 0 ? Math.floor(num) : 0;
  } catch {
    return 0;
  }
}

function saveBestRuns(runs: number): void {
  try {
    window.localStorage.setItem(BEST_RUNS_STORAGE_KEY, String(runs));
  } catch {
    // Ignore storage quota errors
  }
}

export function getMaxOversForFormat(format: MatchFormat): number {
  if (format === 'T20') return 20;
  if (format === 'ODI') return 50;
  return 90; // Test session innings cap
}

/**
 * Cricket Match State Engine handling automatic run calculation, boundaries, sixes,
 * wickets, wides, no-balls (with free-hit rule), over progression, innings transitions,
 * and persistent personal best score.
 */
export class MatchEngine {
  private format: MatchFormat;
  private battingTeamCode = 'IND';
  private bowlingTeamCode = 'ENG';
  private innings: 1 | 2 = 1;
  private runs = 0;
  private wickets = 0;
  private ballsInOver = 0;
  private oversCompleted = 0;
  private targetRuns: number | null = null;
  private freeHit = false;
  private status: MatchScoreSnapshot['status'] = 'ready';
  private resultText = '';
  private bestRuns = readBestRuns();
  private currentOverBadges: string[] = [];
  private lastEvent: BallEventRecord | null = null;

  constructor(initialFormat: MatchFormat = 'T20') {
    this.format = initialFormat;
  }

  setFormat(format: MatchFormat): void {
    this.format = format;
    this.resetMatch();
  }

  setTeams(battingTeamCode: string, bowlingTeamCode: string): void {
    this.battingTeamCode = battingTeamCode;
    this.bowlingTeamCode = bowlingTeamCode;
  }

  startMatch(): void {
    if (this.status === 'ready' || this.status === 'finished') {
      this.resetMatch();
    }
    this.status = 'playing';
  }

  startSecondInnings(): void {
    if (this.status !== 'innings_break') return;
    this.targetRuns = this.runs + 1;
    this.innings = 2;
    this.runs = 0;
    this.wickets = 0;
    this.ballsInOver = 0;
    this.oversCompleted = 0;
    this.freeHit = false;
    this.currentOverBadges = [];
    this.lastEvent = null;
    this.resultText = '';
    this.status = 'playing';
  }

  resetMatch(): void {
    this.innings = 1;
    this.runs = 0;
    this.wickets = 0;
    this.ballsInOver = 0;
    this.oversCompleted = 0;
    this.targetRuns = null;
    this.freeHit = false;
    this.currentOverBadges = [];
    this.lastEvent = null;
    this.resultText = '';
    this.status = 'playing';
  }

  recordWide(): BallEventRecord {
    this.runs += 1;
    this.updateBest();
    const rec: BallEventRecord = { kind: 'wide', runs: 1, label: 'WIDE BALL · +1', badge: 'WD' };
    this.currentOverBadges.push('WD');
    this.lastEvent = rec;
    this.checkWinCondition();
    return rec;
  }

  recordNoBall(runsScored = 0): BallEventRecord {
    const total = 1 + Math.max(0, runsScored);
    this.runs += total;
    this.freeHit = true;
    this.updateBest();
    const label = runsScored > 0 ? `NO BALL · +${total} (FREE HIT)` : 'NO BALL · FREE HIT';
    const badge = runsScored > 0 ? `NB+${runsScored}` : 'NB';
    const rec: BallEventRecord = { kind: 'no_ball', runs: total, label, badge };
    this.currentOverBadges.push(badge);
    this.lastEvent = rec;
    this.checkWinCondition();
    return rec;
  }

  recordRuns(runs: number, isNoBall = false): BallEventRecord {
    if (isNoBall) {
      return this.recordNoBall(runs);
    }
    this.runs += runs;
    this.freeHit = false;
    this.updateBest();

    let rec: BallEventRecord;
    if (runs === 6) {
      rec = { kind: 'six', runs: 6, label: 'SIX! MAXIMUM!', badge: '6' };
    } else if (runs === 4) {
      rec = { kind: 'four', runs: 4, label: 'FOUR! BOUNDARY!', badge: '4' };
    } else if (runs === 0) {
      rec = { kind: 'dot', runs: 0, label: 'DOT BALL', badge: '0' };
    } else {
      rec = { kind: 'runs', runs, label: `${runs} RUN${runs === 1 ? '' : 'S'}`, badge: String(runs) };
    }

    this.advanceLegalBall(rec.badge);
    this.lastEvent = rec;
    this.checkInningsOrWin();
    return rec;
  }

  recordWicket(reason = 'BOWLED!', isNoBall = false): BallEventRecord {
    if (isNoBall || this.freeHit) {
      const rec = this.recordRuns(0, isNoBall);
      return { ...rec, label: isNoBall ? 'NO BALL · NOT OUT (FREE HIT)' : 'FREE HIT · NOT OUT!' };
    }
    this.wickets += 1;
    this.freeHit = false;
    const rec: BallEventRecord = { kind: 'wicket', runs: 0, label: `WICKET! ${reason}`, badge: 'W' };
    this.advanceLegalBall('W');
    this.lastEvent = rec;
    this.checkInningsOrWin();
    return rec;
  }

  private advanceLegalBall(badge: string): void {
    this.ballsInOver += 1;
    this.currentOverBadges.push(badge);
    if (this.ballsInOver >= 6) {
      this.ballsInOver = 0;
      this.oversCompleted += 1;
      if (this.currentOverBadges.length > 6) {
        this.currentOverBadges = this.currentOverBadges.slice(-6);
      }
    }
  }

  private updateBest(): void {
    if (this.runs > this.bestRuns) {
      this.bestRuns = this.runs;
      saveBestRuns(this.bestRuns);
    }
  }

  private checkWinCondition(): void {
    if (this.innings === 2 && this.targetRuns !== null && this.runs >= this.targetRuns) {
      const wicketsLeft = Math.max(1, 10 - this.wickets);
      this.status = 'finished';
      this.resultText = `${this.bowlingTeamCode} won by ${wicketsLeft} wicket${wicketsLeft === 1 ? '' : 's'}!`;
    }
  }

  private checkInningsOrWin(): void {
    this.checkWinCondition();
    if (this.status === 'finished') return;

    const maxOvers = getMaxOversForFormat(this.format);
    const inningsOver = this.wickets >= 10 || this.oversCompleted >= maxOvers;
    if (!inningsOver) return;

    if (this.innings === 1) {
      this.status = 'innings_break';
      this.resultText = `Innings complete · Target ${this.runs + 1}`;
    } else {
      this.status = 'finished';
      if (this.targetRuns !== null) {
        const diff = this.targetRuns - 1 - this.runs;
        if (diff > 0) this.resultText = `${this.battingTeamCode} won by ${diff} run${diff === 1 ? '' : 's'}!`;
        else this.resultText = 'MATCH TIED!';
      } else {
        this.resultText = 'MATCH COMPLETE!';
      }
    }
  }

  getSnapshot(): MatchScoreSnapshot {
    const maxOvers = getMaxOversForFormat(this.format);
    return {
      format: this.format,
      battingTeam: this.innings === 1 ? this.battingTeamCode : this.bowlingTeamCode,
      bowlingTeam: this.innings === 1 ? this.bowlingTeamCode : this.battingTeamCode,
      innings: this.innings,
      runs: this.runs,
      wickets: this.wickets,
      ballsInOver: this.ballsInOver,
      oversCompleted: this.oversCompleted,
      maxOvers,
      oversText: `${this.oversCompleted}.${this.ballsInOver}`,
      targetRuns: this.targetRuns,
      freeHit: this.freeHit,
      status: this.status,
      resultText: this.resultText,
      bestRuns: this.bestRuns,
      currentOverBadges: [...this.currentOverBadges],
      lastEvent: this.lastEvent,
    };
  }
}
