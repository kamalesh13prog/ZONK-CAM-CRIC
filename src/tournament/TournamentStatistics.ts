import { getPlayerById } from '@/database/playersDatabase';
import type { TeamId } from '@/database/types';
import type {
  AggregatedPlayerStat,
  TournamentFixture,
  TournamentRecords,
} from './types';

/**
 * Computes full Batting, Bowling & Fielding statistics strictly from completed
 * tournament fixtures. Zero fake or pre-seeded data.
 */
export function computeTournamentStats(fixtures: TournamentFixture[]): AggregatedPlayerStat[] {
  const map = new Map<string, AggregatedPlayerStat>();

  for (const f of fixtures) {
    if (f.status !== 'completed' || !f.result) continue;
    for (const s of f.result.playerStats) {
      let agg = map.get(s.playerId);
      if (!agg) {
        const dbPlayer = getPlayerById(s.playerId);
        agg = {
          playerId: s.playerId,
          playerName: s.playerName,
          teamId: s.teamId,
          role: dbPlayer?.role ?? 'All-rounder',
          matches: 0,
          innings: 0,
          runs: 0,
          ballsFaced: 0,
          fours: 0,
          sixes: 0,
          fifties: 0,
          hundreds: 0,
          dismissals: 0,
          highScore: 0,
          wickets: 0,
          runsConceded: 0,
          ballsBowled: 0,
          maidens: 0,
          bestBowlingWickets: 0,
          bestBowlingRuns: 999,
          catches: 0,
          runOuts: 0,
          stumpings: 0,
          battingAvg: 0,
          strikeRate: 0,
          bowlingAvg: 0,
          economy: 0,
          bowlingStrikeRate: 0,
          impactPoints: 0,
        };
        map.set(s.playerId, agg);
      }

      agg.matches += 1;
      if (s.ballsFaced > 0 || s.runs > 0 || s.dismissed) {
        agg.innings += 1;
      }
      agg.runs += s.runs;
      agg.ballsFaced += s.ballsFaced;
      agg.fours += s.fours;
      agg.sixes += s.sixes;
      if (s.runs >= 100) agg.hundreds += 1;
      else if (s.runs >= 50) agg.fifties += 1;
      if (s.dismissed) agg.dismissals += 1;
      if (s.runs > agg.highScore) agg.highScore = s.runs;

      agg.wickets += s.wickets;
      agg.runsConceded += s.runsConceded;
      agg.ballsBowled += s.ballsBowled;
      agg.maidens += s.maidens ?? 0;
      agg.catches += s.catches;
      agg.runOuts += s.runOuts ?? 0;
      agg.stumpings += s.stumpings ?? 0;

      if (
        s.wickets > agg.bestBowlingWickets ||
        (s.wickets === agg.bestBowlingWickets && s.wickets > 0 && s.runsConceded < agg.bestBowlingRuns)
      ) {
        agg.bestBowlingWickets = s.wickets;
        agg.bestBowlingRuns = s.runsConceded;
      }
    }
  }

  return Array.from(map.values()).map((a) => {
    const oversDecimal = a.ballsBowled / 6;
    return {
      ...a,
      bestBowlingRuns: a.bestBowlingWickets > 0 ? a.bestBowlingRuns : 0,
      battingAvg: a.dismissals > 0 ? Number((a.runs / a.dismissals).toFixed(2)) : a.runs,
      strikeRate: a.ballsFaced > 0 ? Number(((a.runs / a.ballsFaced) * 100).toFixed(1)) : 0,
      bowlingAvg: a.wickets > 0 ? Number((a.runsConceded / a.wickets).toFixed(2)) : 0,
      economy: oversDecimal > 0 ? Number((a.runsConceded / oversDecimal).toFixed(2)) : 0,
      bowlingStrikeRate: a.wickets > 0 ? Number((a.ballsBowled / a.wickets).toFixed(1)) : 0,
      impactPoints:
        a.runs +
        a.fours * 2 +
        a.sixes * 4 +
        a.fifties * 12 +
        a.hundreds * 28 +
        a.wickets * 24 +
        a.catches * 10 +
        a.runOuts * 12 +
        a.stumpings * 14,
    };
  });
}

/** Computes team & individual tournament records strictly from completed fixtures. */
export function computeTournamentRecords(
  fixtures: TournamentFixture[],
  stats: AggregatedPlayerStat[],
): TournamentRecords {
  let highestTeamTotal: TournamentRecords['highestTeamTotal'] = null;
  let lowestTeamTotal: TournamentRecords['lowestTeamTotal'] = null;
  let highestSuccessfulChase: TournamentRecords['highestSuccessfulChase'] = null;
  let biggestWinningMargin: TournamentRecords['biggestWinningMargin'] = null;
  let bestRunMargin = -1;

  for (const f of fixtures) {
    if (f.status !== 'completed' || !f.result || !f.teamA || !f.teamB) continue;
    const r = f.result;
    const entries: Array<{ score: typeof r.teamAScore; oppId: TeamId }> = [
      { score: r.teamAScore, oppId: f.teamB },
      { score: r.teamBScore, oppId: f.teamA },
    ];

    for (const { score, oppId } of entries) {
      if (!highestTeamTotal || score.runs > highestTeamTotal.runs) {
        highestTeamTotal = {
          teamId: score.teamId,
          runs: score.runs,
          wickets: score.wickets,
          oversText: score.oversText,
          oppId,
        };
      }
      if (score.balls > 0 && (!lowestTeamTotal || score.runs < lowestTeamTotal.runs)) {
        lowestTeamTotal = {
          teamId: score.teamId,
          runs: score.runs,
          wickets: score.wickets,
          oversText: score.oversText,
          oppId,
        };
      }
    }

    // Successful chase check (team batting second wins)
    if (r.outcome === 'win' && r.winnerId) {
      const batFirstId = r.batFirstTeamId ?? f.teamA;
      const chasingId = batFirstId === f.teamA ? f.teamB : f.teamA;
      const firstScore = batFirstId === f.teamA ? r.teamAScore : r.teamBScore;
      const chaseScore = chasingId === f.teamA ? r.teamAScore : r.teamBScore;

      if (r.winnerId === chasingId) {
        if (!highestSuccessfulChase || chaseScore.runs > highestSuccessfulChase.runs) {
          highestSuccessfulChase = {
            teamId: chasingId,
            runs: chaseScore.runs,
            wickets: chaseScore.wickets,
            target: firstScore.runs + 1,
            oppId: batFirstId,
          };
        }
      } else {
        const margin = firstScore.runs - chaseScore.runs;
        if (margin > bestRunMargin) {
          bestRunMargin = margin;
          biggestWinningMargin = {
            winnerId: batFirstId,
            marginText: `${margin} runs`,
            oppId: chasingId,
          };
        }
      }
    }
  }

  const topBat = [...stats].sort((a, b) => b.highScore - a.highScore)[0];
  const topBowl = [...stats]
    .filter((s) => s.bestBowlingWickets > 0)
    .sort((a, b) => b.bestBowlingWickets - a.bestBowlingWickets || a.bestBowlingRuns - b.bestBowlingRuns)[0];
  const topSix = [...stats].filter((s) => s.sixes > 0).sort((a, b) => b.sixes - a.sixes)[0];
  const topFour = [...stats].filter((s) => s.fours > 0).sort((a, b) => b.fours - a.fours)[0];

  return {
    highestTeamTotal,
    lowestTeamTotal,
    highestIndividualScore: topBat
      ? { playerName: topBat.playerName, teamId: topBat.teamId, runs: topBat.highScore, balls: topBat.ballsFaced }
      : null,
    bestBowlingFigures: topBowl
      ? {
          playerName: topBowl.playerName,
          teamId: topBowl.teamId,
          wickets: topBowl.bestBowlingWickets,
          runs: topBowl.bestBowlingRuns,
        }
      : null,
    mostSixes: topSix ? { playerName: topSix.playerName, teamId: topSix.teamId, count: topSix.sixes } : null,
    mostFours: topFour ? { playerName: topFour.playerName, teamId: topFour.teamId, count: topFour.fours } : null,
    highestSuccessfulChase,
    biggestWinningMargin,
  };
}
