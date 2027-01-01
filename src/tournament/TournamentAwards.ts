import type { AggregatedPlayerStat, TournamentAwardItem } from './types';

/**
 * Deterministic, transparent Tournament Awards calculator.
 * Zero random winners — every award maps directly to real match statistics.
 */
export function computeTournamentAwards(stats: AggregatedPlayerStat[]): TournamentAwardItem[] {
  if (stats.length === 0) return [];

  const pott = [...stats].sort((a, b) => b.impactPoints - a.impactPoints)[0];
  const bestBat = [...stats].sort((a, b) => b.runs - a.runs || b.battingAvg - a.battingAvg)[0];
  const bestBowl = [...stats]
    .filter((s) => s.wickets > 0)
    .sort((a, b) => b.wickets - a.wickets || a.economy - b.economy || a.runsConceded - b.runsConceded)[0];
  const dualAllRounder = [...stats]
    .filter((s) => s.runs > 0 && s.wickets > 0)
    .sort((a, b) => (b.runs + b.wickets * 26) - (a.runs + a.wickets * 26))[0];
  const bestAllRounder =
    dualAllRounder ??
    [...stats]
      .filter((s) => /all-rounder/i.test(s.role) && (s.runs > 0 || s.wickets > 0))
      .sort((a, b) => (b.runs + b.wickets * 26) - (a.runs + a.wickets * 26))[0];
  const bestWk = [...stats]
    .filter((s) => /wicketkeeper/i.test(s.role))
    .sort((a, b) => (b.catches + b.stumpings * 2) * 18 + b.runs - ((a.catches + a.stumpings * 2) * 18 + a.runs))[0];
  const mostSixes = [...stats].filter((s) => s.sixes > 0).sort((a, b) => b.sixes - a.sixes || b.runs - a.runs)[0];
  const mostFours = [...stats].filter((s) => s.fours > 0).sort((a, b) => b.fours - a.fours || b.runs - a.runs)[0];
  const bestBowlPerf = [...stats]
    .filter((s) => s.bestBowlingWickets > 0)
    .sort((a, b) => b.bestBowlingWickets - a.bestBowlingWickets || a.bestBowlingRuns - b.bestBowlingRuns)[0];
  const highScore = [...stats].sort((a, b) => b.highScore - a.highScore || b.strikeRate - a.strikeRate)[0];

  const awards: TournamentAwardItem[] = [
    {
      id: 'pott',
      title: 'Player of the Tournament',
      icon: '🏅',
      playerId: pott?.playerId ?? null,
      playerName: pott?.playerName ?? 'TBD',
      teamId: pott?.teamId ?? null,
      metricValue: pott ? `${pott.impactPoints} Impact Pts` : '-',
      criteria: 'Runs + 2×4s + 4×6s + 12×50s + 28×100s + 24×Wkts + 10×Catches',
    },
    {
      id: 'best_batter',
      title: 'Best Batter (Golden Bat)',
      icon: '🏏',
      playerId: bestBat?.playerId ?? null,
      playerName: bestBat?.playerName ?? 'TBD',
      teamId: bestBat?.teamId ?? null,
      metricValue: bestBat ? `${bestBat.runs} runs (Avg ${bestBat.battingAvg})` : '-',
      criteria: 'Most tournament runs (tie-breaker: batting average)',
    },
    {
      id: 'best_bowler',
      title: 'Best Bowler (Golden Ball)',
      icon: '🔴',
      playerId: bestBowl?.playerId ?? null,
      playerName: bestBowl?.playerName ?? 'TBD',
      teamId: bestBowl?.teamId ?? null,
      metricValue: bestBowl ? `${bestBowl.wickets} wkts (Econ ${bestBowl.economy})` : '-',
      criteria: 'Most tournament wickets (tie-breaker: economy rate)',
    },
    {
      id: 'best_allrounder',
      title: 'Best All-Rounder',
      icon: '⚡',
      playerId: bestAllRounder?.playerId ?? null,
      playerName: bestAllRounder?.playerName ?? 'TBD',
      teamId: bestAllRounder?.teamId ?? null,
      metricValue: bestAllRounder ? `${bestAllRounder.runs}r · ${bestAllRounder.wickets}w` : '-',
      criteria: 'Highest (Runs + 26×Wickets) among players who batted & took wickets',
    },
    {
      id: 'best_wk',
      title: 'Best Wicketkeeper',
      icon: '🧤',
      playerId: bestWk?.playerId ?? null,
      playerName: bestWk?.playerName ?? 'TBD',
      teamId: bestWk?.teamId ?? null,
      metricValue: bestWk ? `${bestWk.catches + bestWk.stumpings} dis · ${bestWk.runs}r` : '-',
      criteria: 'Highest combined dismissals + batting runs among Wicketkeepers',
    },
    {
      id: 'most_sixes',
      title: 'Most Sixes',
      icon: '🚀',
      playerId: mostSixes?.playerId ?? null,
      playerName: mostSixes?.playerName ?? 'TBD',
      teamId: mostSixes?.teamId ?? null,
      metricValue: mostSixes ? `${mostSixes.sixes} × 6` : '-',
      criteria: 'Total sixes hit in completed tournament matches',
    },
    {
      id: 'most_fours',
      title: 'Most Fours',
      icon: '✨',
      playerId: mostFours?.playerId ?? null,
      playerName: mostFours?.playerName ?? 'TBD',
      teamId: mostFours?.teamId ?? null,
      metricValue: mostFours ? `${mostFours.fours} × 4` : '-',
      criteria: 'Total fours hit in completed tournament matches',
    },
    {
      id: 'best_bowling_perf',
      title: 'Best Bowling Performance',
      icon: '🎯',
      playerId: bestBowlPerf?.playerId ?? null,
      playerName: bestBowlPerf?.playerName ?? 'TBD',
      teamId: bestBowlPerf?.teamId ?? null,
      metricValue: bestBowlPerf
        ? `${bestBowlPerf.bestBowlingWickets}/${bestBowlPerf.bestBowlingRuns}`
        : '-',
      criteria: 'Best single-match wickets / runs conceded figures',
    },
    {
      id: 'highest_score',
      title: 'Highest Individual Score',
      icon: '💯',
      playerId: highScore?.playerId ?? null,
      playerName: highScore?.playerName ?? 'TBD',
      teamId: highScore?.teamId ?? null,
      metricValue: highScore ? `${highScore.highScore} runs` : '-',
      criteria: 'Highest single-match individual batting score',
    },
  ];

  return awards;
}
