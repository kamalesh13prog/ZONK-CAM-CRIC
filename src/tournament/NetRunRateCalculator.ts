import type { MatchFormat } from '@/core/types';

/**
 * Pure ICC Net Run Rate (NRR) & Cricket Balls/Overs Utility.
 * Enforces exact cricket overs notation where 19.5 overs = 19 overs + 5 balls = 119 balls,
 * NOT 19.5 decimal overs!
 */
export function getFormatBallsQuota(format: MatchFormat): number {
  if (format === 'T20') return 20 * 6;
  if (format === 'ODI') return 50 * 6;
  return 90 * 6; // Test innings session quota
}

export function getFormatOversQuota(format: MatchFormat): number {
  return getFormatBallsQuota(format) / 6;
}

/** Converts integer legal balls (e.g., 119) into cricket overs string ("19.5"). */
export function formatBallsAsOvers(balls: number): string {
  const safe = Math.max(0, Math.floor(balls));
  const ov = Math.floor(safe / 6);
  const rem = safe % 6;
  return `${ov}.${rem}`;
}

/** Converts integer legal balls (e.g., 119) into exact mathematical overs (119 / 6 = 19.8333...). */
export function ballsToOversDecimal(balls: number): number {
  const safe = Math.max(0, Math.floor(balls));
  return safe / 6;
}

/** Converts cricket overs string like "19.5" into integer legal balls (119). */
export function oversTextToBalls(oversText: string): number {
  const parts = String(oversText).trim().split('.');
  const ov = Math.max(0, parseInt(parts[0] || '0', 10) || 0);
  const rem = Math.min(5, Math.max(0, parseInt(parts[1] || '0', 10) || 0));
  return ov * 6 + rem;
}

/**
 * Computes official ICC NRR overs for an innings:
 * - If a team is bowled out (10 wickets), FULL format overs quota is used.
 * - Otherwise, exact legal balls / 6 is used.
 */
export function computeNrrOvers(balls: number, wickets: number, maxOvers: number): number {
  if (wickets >= 10) return maxOvers;
  return ballsToOversDecimal(balls);
}

/**
 * Computes Net Run Rate = (total runs scored / total overs faced) - (total runs conceded / total overs bowled).
 * Rounded to 3 decimal places per ICC convention.
 */
export function calculateNetRunRate(
  runsScored: number,
  oversFaced: number,
  runsConceded: number,
  oversBowled: number,
): number {
  const rrFor = oversFaced > 0 ? runsScored / oversFaced : 0;
  const rrAgainst = oversBowled > 0 ? runsConceded / oversBowled : 0;
  return Number((rrFor - rrAgainst).toFixed(3));
}
