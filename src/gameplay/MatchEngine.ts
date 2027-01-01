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

export interface BattingCardRow {
  playerId: string;
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  dismissal: string;
  notOut: boolean;
}

export interface BowlingCardRow {
  playerId: string;
  name: string;
  balls: number;
  oversText: string;
  maidens: number;
  runs: number;
  wickets: number;
  economy: number;
  wides: number;
  noBalls: number;
}

export interface FallOfWicketEntry {
  wicketNumber: number;
  runs: number;
  oversText: string;
  batterName: string;
  reason: string;
}

export interface CompletedInningsRecord {
  inningsNumber: 1 | 2 | 3 | 4;
  battingTeam: string;
  bowlingTeam: string;
  runs: number;
  wickets: number;
  oversText: string;
  declared: boolean;
  extrasWides: number;
  extrasNoBalls: number;
  battingCard: BattingCardRow[];
  bowlingCard: BowlingCardRow[];
  fallOfWickets: FallOfWicketEntry[];
}

export interface MatchScoreSnapshot {
  format: MatchFormat;
  battingTeam: string;
  bowlingTeam: string;
  innings: 1 | 2 | 3 | 4;
  maxInnings: 2 | 4;
  runs: number;
  wickets: number;
  ballsInOver: number;
  oversCompleted: number;
  maxOvers: number;
  oversText: string;
  targetRuns: number | null;
  followOnEnforced: boolean;
  currentRunRate: number;
  requiredRunRate: number | null;
  partnershipRuns: number;
  partnershipBalls: number;
  extrasWides: number;
  extrasNoBalls: number;
  strikerName: string;
  nonStrikerName: string;
  bowlerName: string;
  freeHit: boolean;
  status: 'ready' | 'playing' | 'innings_break' | 'finished';
  resultText: string;
  bestRuns: number;
  currentOverBadges: string[];
  lastEvent: BallEventRecord | null;
  battingCard: BattingCardRow[];
  bowlingCard: BowlingCardRow[];
  fallOfWickets: FallOfWicketEntry[];
  completedInnings: CompletedInningsRecord[];
  playerOfTheMatchName: string;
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
  return 90; // Test innings session cap
}

function fmtOvers(balls: number): string {
  return `${Math.floor(balls / 6)}.${balls % 6}`;
}

/**
 * Full Cricket Match State Engine supporting:
 * - T20 (2 innings), ODI (2 innings), and authentic 4-innings TEST matches!
 * - Declarations, Follow-On (200+ run deficit after innings 2), Draw, Win & Tie.
 * - Real player identity scorecards (batting, bowling, maidens, extras, FOW, partnerships).
 * - Wides, No-Balls & Free Hits, persistent personal best score.
 */
export class MatchEngine {
  private format: MatchFormat;
  private teamACode = 'IND';
  private teamBCode = 'ENG';
  private innings: 1 | 2 | 3 | 4 = 1;
  private batOrder: string[] = ['IND', 'ENG', 'IND', 'ENG'];
  private followOnEnforced = false;
  private runs = 0;
  private wickets = 0;
  private ballsInOver = 0;
  private oversCompleted = 0;
  private runsThisOver = 0;
  private targetRuns: number | null = null;
  private freeHit = false;
  private status: MatchScoreSnapshot['status'] = 'ready';
  private resultText = '';
  private bestRuns = readBestRuns();
  private currentOverBadges: string[] = [];
  private lastEvent: BallEventRecord | null = null;

  private extrasWides = 0;
  private extrasNoBalls = 0;
  private partnershipRuns = 0;
  private partnershipBalls = 0;

  private striker = { id: 'striker', name: 'Striker' };
  private nonStriker = { id: 'nonstriker', name: 'Non-Striker' };
  private bowler = { id: 'bowler', name: 'Bowler' };

  private batMap = new Map<string, BattingCardRow>();
  private bowlMap = new Map<string, BowlingCardRow>();
  private fallOfWickets: FallOfWicketEntry[] = [];
  private completedInnings: CompletedInningsRecord[] = [];
  private playerOfTheMatchName = 'TBD';

  constructor(initialFormat: MatchFormat = 'T20') {
    this.format = initialFormat;
  }

  setFormat(format: MatchFormat): void {
    this.format = format;
    this.resetMatch();
  }

  setTeams(battingTeamCode: string, bowlingTeamCode: string): void {
    this.teamACode = battingTeamCode;
    this.teamBCode = bowlingTeamCode;
    this.batOrder = [battingTeamCode, bowlingTeamCode, battingTeamCode, bowlingTeamCode];
  }

  setActivePlayers(
    striker: { id: string; name: string },
    nonStriker: { id: string; name: string },
    bowler: { id: string; name: string },
  ): void {
    this.striker = striker;
    this.nonStriker = nonStriker;
    this.bowler = bowler;
    this.ensureBatter(striker.id, striker.name);
    this.ensureBatter(nonStriker.id, nonStriker.name);
    this.ensureBowler(bowler.id, bowler.name);
  }

  private currentBattingTeam(): string {
    return this.batOrder[this.innings - 1] ?? this.teamACode;
  }

  private currentBowlingTeam(): string {
    const bat = this.currentBattingTeam();
    return bat === this.teamACode ? this.teamBCode : this.teamACode;
  }

  private ensureBatter(id: string, name: string): BattingCardRow {
    let row = this.batMap.get(id);
    if (!row) {
      row = {
        playerId: id,
        name,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        strikeRate: 0,
        dismissal: 'not out',
        notOut: true,
      };
      this.batMap.set(id, row);
    }
    return row;
  }

  private ensureBowler(id: string, name: string): BowlingCardRow {
    let row = this.bowlMap.get(id);
    if (!row) {
      row = {
        playerId: id,
        name,
        balls: 0,
        oversText: '0.0',
        maidens: 0,
        runs: 0,
        wickets: 0,
        economy: 0,
        wides: 0,
        noBalls: 0,
      };
      this.bowlMap.set(id, row);
    }
    return row;
  }

  startMatch(): void {
    if (this.status === 'ready' || this.status === 'finished') {
      this.resetMatch();
    }
    this.status = 'playing';
  }

  /** Declare current Test innings cleanly! */
  declareInnings(): boolean {
    if (this.format !== 'TEST' || this.status !== 'playing' || this.innings >= 4) return false;
    this.archiveCurrentInnings(true);
    this.prepareNextInnings(false);
    return true;
  }

  startSecondInnings(enforceFollowOn = false): void {
    if (this.status !== 'innings_break') return;
    if (this.completedInnings.length < this.innings) {
      this.archiveCurrentInnings(false);
    }
    this.prepareNextInnings(enforceFollowOn);
  }

  private archiveCurrentInnings(declared: boolean): void {
    const batRows = Array.from(this.batMap.values()).map((r) => ({ ...r }));
    const bowlRows = Array.from(this.bowlMap.values()).map((r) => ({ ...r }));
    this.completedInnings.push({
      inningsNumber: this.innings,
      battingTeam: this.currentBattingTeam(),
      bowlingTeam: this.currentBowlingTeam(),
      runs: this.runs,
      wickets: this.wickets,
      oversText: `${this.oversCompleted}.${this.ballsInOver}`,
      declared,
      extrasWides: this.extrasWides,
      extrasNoBalls: this.extrasNoBalls,
      battingCard: batRows,
      bowlingCard: bowlRows,
      fallOfWickets: this.fallOfWickets.map((f) => ({ ...f })),
    });
  }

  private prepareNextInnings(enforceFollowOn: boolean): void {
    const maxInn = this.format === 'TEST' ? 4 : 2;
    if (this.innings >= maxInn) {
      this.finalizeTestOrLimitedMatch();
      return;
    }

    if (this.format === 'TEST' && this.innings === 2 && enforceFollowOn) {
      const inn1 = this.completedInnings[0];
      const inn2 = this.completedInnings[1];
      if (inn1 && inn2 && inn1.runs - inn2.runs >= 200) {
        this.followOnEnforced = true;
        this.batOrder[2] = this.teamBCode;
        this.batOrder[3] = this.teamACode;
      }
    }

    const nextInn = (this.innings + 1) as 1 | 2 | 3 | 4;
    this.innings = nextInn;

    // Target calculation
    if (this.format !== 'TEST' && nextInn === 2) {
      const inn1 = this.completedInnings[0];
      this.targetRuns = inn1 ? inn1.runs + 1 : 1;
    } else if (this.format === 'TEST' && nextInn === 4) {
      const batTeam = this.batOrder[3];
      const bowlTeam = batTeam === this.teamACode ? this.teamBCode : this.teamACode;
      const bowlTotal = this.completedInnings
        .filter((i) => i.battingTeam === bowlTeam)
        .reduce((s, i) => s + i.runs, 0);
      const batPrev = this.completedInnings
        .filter((i) => i.battingTeam === batTeam)
        .reduce((s, i) => s + i.runs, 0);
      this.targetRuns = Math.max(1, bowlTotal - batPrev + 1);
    } else {
      this.targetRuns = null;
    }

    this.runs = 0;
    this.wickets = 0;
    this.ballsInOver = 0;
    this.oversCompleted = 0;
    this.runsThisOver = 0;
    this.extrasWides = 0;
    this.extrasNoBalls = 0;
    this.partnershipRuns = 0;
    this.partnershipBalls = 0;
    this.freeHit = false;
    this.currentOverBadges = [];
    this.lastEvent = null;
    this.resultText = '';
    this.batMap.clear();
    this.bowlMap.clear();
    this.fallOfWickets = [];
    this.status = 'playing';
  }

  resetMatch(): void {
    this.innings = 1;
    this.batOrder = [this.teamACode, this.teamBCode, this.teamACode, this.teamBCode];
    this.followOnEnforced = false;
    this.runs = 0;
    this.wickets = 0;
    this.ballsInOver = 0;
    this.oversCompleted = 0;
    this.runsThisOver = 0;
    this.extrasWides = 0;
    this.extrasNoBalls = 0;
    this.partnershipRuns = 0;
    this.partnershipBalls = 0;
    this.targetRuns = null;
    this.freeHit = false;
    this.currentOverBadges = [];
    this.lastEvent = null;
    this.resultText = '';
    this.batMap.clear();
    this.bowlMap.clear();
    this.fallOfWickets = [];
    this.completedInnings = [];
    this.playerOfTheMatchName = 'TBD';
    this.status = 'playing';
  }

  recordWide(): BallEventRecord {
    this.runs += 1;
    this.runsThisOver += 1;
    this.extrasWides += 1;
    this.partnershipRuns += 1;
    const bw = this.ensureBowler(this.bowler.id, this.bowler.name);
    bw.runs += 1;
    bw.wides += 1;
    this.recalcBowlRow(bw);
    this.updateBest();
    const rec: BallEventRecord = { kind: 'wide', runs: 1, label: 'WIDE BALL · +1', badge: 'WD' };
    this.currentOverBadges.push('WD');
    this.lastEvent = rec;
    this.checkWinCondition();
    return rec;
  }

  recordNoBall(runsScored = 0): BallEventRecord {
    const offBat = Math.max(0, runsScored);
    const total = 1 + offBat;
    this.runs += total;
    this.runsThisOver += total;
    this.extrasNoBalls += 1;
    this.partnershipRuns += total;
    // Free hit applies ONLY to limited-overs formats (T20 & ODI), NOT Test cricket!
    this.freeHit = this.format !== 'TEST';

    const bl = this.ensureBatter(this.striker.id, this.striker.name);
    bl.runs += offBat;
    bl.balls += 1;
    if (offBat === 4) bl.fours += 1;
    if (offBat === 6) bl.sixes += 1;
    bl.strikeRate = bl.balls > 0 ? Number(((bl.runs / bl.balls) * 100).toFixed(1)) : 0;

    const bw = this.ensureBowler(this.bowler.id, this.bowler.name);
    bw.runs += total;
    bw.noBalls += 1;
    this.recalcBowlRow(bw);

    this.updateBest();
    const label = offBat > 0 ? `NO BALL · +${total} (FREE HIT)` : 'NO BALL · FREE HIT';
    const badge = offBat > 0 ? `NB+${offBat}` : 'NB';
    const rec: BallEventRecord = { kind: 'no_ball', runs: total, label, badge };
    this.currentOverBadges.push(badge);
    this.lastEvent = rec;
    this.checkWinCondition();
    return rec;
  }

  recordRuns(runs: number, isNoBall = false): BallEventRecord {
    if (isNoBall) return this.recordNoBall(runs);
    this.runs += runs;
    this.runsThisOver += runs;
    this.partnershipRuns += runs;
    this.partnershipBalls += 1;
    this.freeHit = false;

    const bl = this.ensureBatter(this.striker.id, this.striker.name);
    bl.runs += runs;
    bl.balls += 1;
    if (runs === 4) bl.fours += 1;
    if (runs === 6) bl.sixes += 1;
    bl.strikeRate = bl.balls > 0 ? Number(((bl.runs / bl.balls) * 100).toFixed(1)) : 0;

    const bw = this.ensureBowler(this.bowler.id, this.bowler.name);
    bw.runs += runs;
    bw.balls += 1;
    this.recalcBowlRow(bw);

    this.updateBest();

    let rec: BallEventRecord;
    if (runs === 6) rec = { kind: 'six', runs: 6, label: 'SIX! MAXIMUM!', badge: '6' };
    else if (runs === 4) rec = { kind: 'four', runs: 4, label: 'FOUR! BOUNDARY!', badge: '4' };
    else if (runs === 0) rec = { kind: 'dot', runs: 0, label: 'DOT BALL', badge: '0' };
    else rec = { kind: 'runs', runs, label: `${runs} RUN${runs === 1 ? '' : 'S'}`, badge: String(runs) };

    this.advanceLegalBall(rec.badge, bw);
    if (runs % 2 === 1) {
      const tmp = this.striker;
      this.striker = this.nonStriker;
      this.nonStriker = tmp;
    }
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

    const bl = this.ensureBatter(this.striker.id, this.striker.name);
    bl.balls += 1;
    bl.dismissal = reason.toLowerCase();
    bl.notOut = false;
    bl.strikeRate = bl.balls > 0 ? Number(((bl.runs / bl.balls) * 100).toFixed(1)) : 0;

    const bw = this.ensureBowler(this.bowler.id, this.bowler.name);
    bw.balls += 1;
    if (!/run\s*out/i.test(reason)) bw.wickets += 1;
    this.recalcBowlRow(bw);

    const ovText = `${this.oversCompleted}.${this.ballsInOver + 1 >= 6 ? 0 : this.ballsInOver + 1}`;
    this.fallOfWickets.push({
      wicketNumber: this.wickets,
      runs: this.runs,
      oversText: ovText,
      batterName: bl.name,
      reason,
    });
    this.partnershipRuns = 0;
    this.partnershipBalls = 0;

    const rec: BallEventRecord = { kind: 'wicket', runs: 0, label: `WICKET! ${reason}`, badge: 'W' };
    this.advanceLegalBall('W', bw);
    this.lastEvent = rec;
    this.checkInningsOrWin();
    return rec;
  }

  private recalcBowlRow(bw: BowlingCardRow): void {
    bw.oversText = fmtOvers(bw.balls);
    const ovDec = bw.balls / 6;
    bw.economy = ovDec > 0 ? Number((bw.runs / ovDec).toFixed(2)) : 0;
  }

  private advanceLegalBall(badge: string, bw: BowlingCardRow): void {
    this.ballsInOver += 1;
    this.currentOverBadges.push(badge);
    if (this.ballsInOver >= 6) {
      if (this.runsThisOver === 0) bw.maidens += 1;
      this.ballsInOver = 0;
      this.oversCompleted += 1;
      this.runsThisOver = 0;
      const tmp = this.striker;
      this.striker = this.nonStriker;
      this.nonStriker = tmp;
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
    const isFinalChase = (this.format !== 'TEST' && this.innings === 2) || (this.format === 'TEST' && this.innings === 4);
    if (isFinalChase && this.targetRuns !== null && this.runs >= this.targetRuns) {
      this.archiveCurrentInnings(false);
      const wktsLeft = Math.max(1, 10 - this.wickets);
      this.status = 'finished';
      this.resultText = `${this.currentBattingTeam()} won by ${wktsLeft} wicket${wktsLeft === 1 ? '' : 's'}!`;
      this.computePotm();
    }
  }

  private checkInningsOrWin(): void {
    this.checkWinCondition();
    if (this.status === 'finished') return;

    const maxOvers = getMaxOversForFormat(this.format);
    const inningsOver = this.wickets >= 10 || this.oversCompleted >= maxOvers;
    if (!inningsOver) return;

    this.archiveCurrentInnings(false);
    const maxInn = this.format === 'TEST' ? 4 : 2;
    if (this.innings < maxInn) {
      // Check Test innings defeat (e.g., team batting 3rd fails to surpass 1st innings lead!)
      if (this.format === 'TEST' && this.innings === 3) {
        const teamBat = this.currentBattingTeam();
        const teamBowl = this.currentBowlingTeam();
        const batTotal = this.completedInnings.filter((i) => i.battingTeam === teamBat).reduce((s, i) => s + i.runs, 0);
        const bowlTotal = this.completedInnings.filter((i) => i.battingTeam === teamBowl).reduce((s, i) => s + i.runs, 0);
        if (this.followOnEnforced && batTotal < bowlTotal) {
          this.status = 'finished';
          this.resultText = `${teamBowl} won by an innings and ${bowlTotal - batTotal} runs!`;
          this.computePotm();
          return;
        }
      }
      this.status = 'innings_break';
      this.resultText = `Innings ${this.innings} complete · ${this.runs}/${this.wickets}`;
    } else {
      this.finalizeTestOrLimitedMatch();
    }
  }

  private finalizeTestOrLimitedMatch(): void {
    this.status = 'finished';
    if (this.targetRuns !== null) {
      const diff = this.targetRuns - 1 - this.runs;
      if (diff > 0) this.resultText = `${this.currentBowlingTeam()} won by ${diff} run${diff === 1 ? '' : 's'}!`;
      else if (this.format === 'TEST' && this.wickets < 10) this.resultText = 'TEST MATCH DRAWN!';
      else this.resultText = 'MATCH TIED!';
    } else {
      this.resultText = this.format === 'TEST' ? 'TEST MATCH DRAWN!' : 'MATCH COMPLETE!';
    }
    this.computePotm();
  }

  private computePotm(): void {
    const score = new Map<string, { name: string; pts: number }>();
    const allInnings = this.completedInnings;
    for (const inn of allInnings) {
      for (const b of inn.battingCard) {
        const cur = score.get(b.playerId) ?? { name: b.name, pts: 0 };
        cur.pts += b.runs + b.sixes * 4 + b.fours * 2;
        score.set(b.playerId, cur);
      }
      for (const bw of inn.bowlingCard) {
        const cur = score.get(bw.playerId) ?? { name: bw.name, pts: 0 };
        cur.pts += bw.wickets * 24 + bw.maidens * 4;
        score.set(bw.playerId, cur);
      }
    }
    const best = Array.from(score.values()).sort((a, b) => b.pts - a.pts)[0];
    this.playerOfTheMatchName = best?.name ?? 'TBD';
  }

  getSnapshot(): MatchScoreSnapshot {
    const maxOvers = getMaxOversForFormat(this.format);
    const totalBalls = this.oversCompleted * 6 + this.ballsInOver;
    const crr = totalBalls > 0 ? Number((this.runs / (totalBalls / 6)).toFixed(2)) : 0;
    const ballsLeft = Math.max(0, maxOvers * 6 - totalBalls);
    const rrr =
      this.targetRuns !== null && ballsLeft > 0
        ? Number(((Math.max(0, this.targetRuns - this.runs)) / (ballsLeft / 6)).toFixed(2))
        : null;

    return {
      format: this.format,
      battingTeam: this.currentBattingTeam(),
      bowlingTeam: this.currentBowlingTeam(),
      innings: this.innings,
      maxInnings: this.format === 'TEST' ? 4 : 2,
      runs: this.runs,
      wickets: this.wickets,
      ballsInOver: this.ballsInOver,
      oversCompleted: this.oversCompleted,
      maxOvers,
      oversText: `${this.oversCompleted}.${this.ballsInOver}`,
      targetRuns: this.targetRuns,
      followOnEnforced: this.followOnEnforced,
      currentRunRate: crr,
      requiredRunRate: rrr,
      partnershipRuns: this.partnershipRuns,
      partnershipBalls: this.partnershipBalls,
      extrasWides: this.extrasWides,
      extrasNoBalls: this.extrasNoBalls,
      strikerName: this.striker.name,
      nonStrikerName: this.nonStriker.name,
      bowlerName: this.bowler.name,
      freeHit: this.freeHit,
      status: this.status,
      resultText: this.resultText,
      bestRuns: this.bestRuns,
      currentOverBadges: [...this.currentOverBadges],
      lastEvent: this.lastEvent,
      battingCard: Array.from(this.batMap.values()).map((r) => ({ ...r })),
      bowlingCard: Array.from(this.bowlMap.values()).map((r) => ({ ...r })),
      fallOfWickets: this.fallOfWickets.map((f) => ({ ...f })),
      completedInnings: this.completedInnings.map((i) => ({ ...i })),
      playerOfTheMatchName: this.playerOfTheMatchName,
    };
  }
}
