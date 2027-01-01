import type { MatchFormat } from '@/core/types';
import type { BowlingPlanId, FieldFormationId } from './types';

export interface MatchSituationContext {
  format: MatchFormat;
  innings: 1 | 2 | 3 | 4;
  runs: number;
  wickets: number;
  oversCompleted: number;
  ballsInOver: number;
  maxOvers: number;
  targetRuns: number | null;
  currentRunRate: number;
  requiredRunRate: number | null;
  leadRuns: number; // for Test matches (positive = batting team leads)
}

export interface StrategyDirective {
  phaseName: string;
  battingAggression: number; // 0..1
  wicketPreservationWeight: number; // 0..1
  recommendedField: FieldFormationId;
  recommendedBowlingPlan: BowlingPlanId;
  shouldDeclare: boolean;
  shouldEnforceFollowOn: boolean;
}

/**
 * Format-aware Match Strategy AI distinguishing T20, ODI & 4-innings Test cricket!
 */
export function evaluateMatchStrategy(ctx: MatchSituationContext): StrategyDirective {
  const oversPlayed = ctx.oversCompleted + ctx.ballsInOver / 6;
  const oversLeft = Math.max(0.1, ctx.maxOvers - oversPlayed);
  const wktsLeft = Math.max(0, 10 - ctx.wickets);

  // ── T20 Strategy ──────────────────────────────────────────────────────────
  if (ctx.format === 'T20') {
    const isPowerplay = ctx.oversCompleted < 6;
    const isDeath = ctx.oversCompleted >= 15;
    let aggr = isPowerplay ? 0.72 : isDeath ? 0.9 : 0.62;
    if (ctx.requiredRunRate !== null) {
      if (ctx.requiredRunRate > 10.5) aggr = Math.min(0.96, aggr + 0.22);
      else if (ctx.requiredRunRate < 6.0) aggr = Math.max(0.45, aggr - 0.16);
    }
    if (wktsLeft <= 3) aggr = Math.max(0.42, aggr - 0.18);

    return {
      phaseName: isPowerplay ? 'T20 Powerplay' : isDeath ? 'T20 Death Overs' : 'T20 Middle Overs',
      battingAggression: aggr,
      wicketPreservationWeight: wktsLeft <= 4 ? 0.78 : isDeath ? 0.22 : 0.48,
      recommendedField: isPowerplay ? 'powerplay' : isDeath ? 'death' : ctx.wickets >= 5 ? 'attacking' : 'defensive',
      recommendedBowlingPlan: isPowerplay ? 'early_wicket' : isDeath ? 'death_overs' : 'pressure_build',
      shouldDeclare: false,
      shouldEnforceFollowOn: false,
    };
  }

  // ── ODI Strategy ──────────────────────────────────────────────────────────
  if (ctx.format === 'ODI') {
    const isPP = ctx.oversCompleted < 10;
    const isMiddle = ctx.oversCompleted >= 10 && ctx.oversCompleted < 40;
    const isDeath = ctx.oversCompleted >= 40;
    let aggr = isPP ? 0.6 : isDeath ? 0.85 : 0.48;
    if (ctx.requiredRunRate !== null) {
      if (ctx.requiredRunRate > 7.5) aggr = Math.min(0.94, aggr + 0.25);
      else if (ctx.requiredRunRate < 4.2) aggr = Math.max(0.35, aggr - 0.14);
    }
    if (isMiddle && ctx.wickets >= 4) aggr = Math.max(0.34, aggr - 0.14);

    return {
      phaseName: isPP ? 'ODI Powerplay' : isDeath ? 'ODI Death Overs' : 'ODI Consolidation',
      battingAggression: aggr,
      wicketPreservationWeight: isMiddle ? 0.72 : isDeath ? 0.28 : 0.62,
      recommendedField: isPP ? 'powerplay' : isDeath ? 'death' : ctx.wickets >= 6 ? 'attacking' : 'defensive',
      recommendedBowlingPlan: isPP ? 'early_wicket' : isDeath ? 'death_overs' : 'change_of_pace',
      shouldDeclare: false,
      shouldEnforceFollowOn: false,
    };
  }

  // ── TEST Strategy (4-innings, session awareness, declaration & follow-on) ──
  const session = ctx.oversCompleted < 30 ? 'Morning Session' : ctx.oversCompleted < 60 ? 'Afternoon Session' : 'Evening Session';
  let aggr = 0.28;
  if (ctx.innings === 3 && ctx.leadRuns > 280) aggr = 0.62;
  if (ctx.innings === 4 && ctx.requiredRunRate !== null) {
    aggr = ctx.requiredRunRate > 4.2 && oversLeft < 20 ? 0.66 : 0.36;
  }
  const shouldDeclare =
    (ctx.innings === 1 && ctx.runs >= 430 && ctx.oversCompleted >= 75) ||
    (ctx.innings === 3 && ctx.leadRuns >= 340 && ctx.oversCompleted >= 35);
  const shouldEnforceFollowOn = ctx.innings === 2 && ctx.leadRuns <= -200;

  return {
    phaseName: `Test · ${session}`,
    battingAggression: aggr,
    wicketPreservationWeight: 0.88,
    recommendedField: ctx.oversCompleted < 20 ? 'pace' : ctx.wickets >= 5 ? 'attacking' : 'spin',
    recommendedBowlingPlan: ctx.oversCompleted < 15 ? 'early_wicket' : ctx.wickets >= 5 ? 'target_weakness' : 'pressure_build',
    shouldDeclare,
    shouldEnforceFollowOn,
  };
}
