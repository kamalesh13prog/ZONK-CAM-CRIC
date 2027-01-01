import type { ActiveDelivery, BattingShotType } from '@/physics/CricketBallPhysics';
import type { DifficultyConfig, PlayerSkillProfile } from './types';
import type { StrategyDirective } from './MatchStrategyAI';

export interface BattingDecision {
  shot: BattingShotType | 'leave';
  /** Ideal delta-Z offset (meters) where AI swings; 0 = dead-on sweet spot */
  timingOffsetZ: number;
  confidence: number;
  reason: string;
}

/**
 * Intelligent Batting AI reading REAL delivery telemetry (speed, pitch length,
 * line, swing, spin, bounce) + batter personality + match strategy + difficulty.
 * Produces realistic leaves, defensive blocks, drives, sweeps, pulls, cuts & edges
 * instead of hitting continuous boundaries!
 */
export function chooseAiBattingShot(
  delivery: ActiveDelivery,
  batter: PlayerSkillProfile,
  strategy: StrategyDirective,
  difficulty: DifficultyConfig,
): BattingDecision {
  const bz = delivery.bounceTarget.z;
  const bx = delivery.bounceTarget.x;
  const isWideOutsideOff = bx > 0.66;
  const isWideLeg = bx < -0.66;
  const isFullOrYorker = bz >= 6.4;
  const isShort = bz <= 0.35;
  const isGoodLength = !isFullOrYorker && !isShort;
  const isFast = delivery.speedKmh >= 134;
  const isSpin = delivery.preset.style === 'spin';

  const aggr =
    strategy.battingAggression * 0.55 +
    batter.riskTolerance * 0.45 -
    strategy.wicketPreservationWeight * 0.22;

  // Compute realistic candidate shot based on line, length & style
  let shot: BattingShotType | 'leave' = 'defensive';
  let reason = 'Playing with a straight bat';

  if (isWideOutsideOff && aggr < 0.52 && Math.random() < 0.72) {
    shot = 'leave';
    reason = 'Left harmlessly outside off stump';
  } else if (isWideLeg && delivery.isWideTarget && Math.random() < 0.85) {
    shot = 'leave';
    reason = 'Watching the wide down leg';
  } else if (isFullOrYorker) {
    if (delivery.preset.id === 'yorker' && Math.random() < 0.62 - aggr * 0.25) {
      shot = 'defensive';
      reason = 'Digging out the yorker';
    } else if (aggr > 0.66) {
      shot = bx > 0.15 ? 'lofted_drive' : 'straight_drive';
      reason = 'Attacking full delivery down the ground';
    } else {
      shot = bx > 0.18 ? 'cover_drive' : bx < -0.15 ? 'on_drive' : 'straight_drive';
      reason = 'Timed drive to full length';
    }
  } else if (isShort) {
    if (bx > 0.28) {
      shot = Math.random() < 0.35 ? 'square_cut' : 'cut_shot';
      reason = 'Cutting width outside off';
    } else if (isFast && delivery.preset.id === 'bouncer' && aggr > 0.62) {
      shot = Math.random() < 0.45 ? 'hook_shot' : 'pull_shot';
      reason = 'Taking on the bouncer';
    } else if (aggr < 0.35 && Math.random() < 0.48) {
      shot = 'leave';
      reason = 'Ducking / leaving short delivery';
    } else {
      shot = 'pull_shot';
      reason = 'Pulling short length to leg side';
    }
  } else if (isGoodLength) {
    if (isSpin) {
      if (aggr > 0.68 && Math.random() < 0.28) {
        shot = 'reverse_sweep';
        reason = 'Innovative reverse sweep vs spin';
      } else if (aggr > 0.52 && bx <= 0.15) {
        shot = 'sweep';
        reason = 'Sweeping spin off a good length';
      } else if (Math.random() < 0.42 - aggr * 0.22) {
        shot = 'defensive';
        reason = 'Respecting the turning ball';
      } else {
        shot = bx > 0.15 ? 'cover_drive' : 'on_drive';
        reason = 'Using soft hands against spin';
      }
    } else {
      if (Math.random() < 0.48 - aggr * 0.28) {
        shot = 'defensive';
        reason = 'Solid forward defence to good length';
      } else if (bx > 0.25) {
        shot = Math.random() < 0.3 ? 'square_cut' : 'cover_drive';
        reason = 'Driving through the covers';
      } else if (bx < -0.15) {
        shot = 'on_drive';
        reason = 'Working straight/on-side';
      } else {
        shot = aggr > 0.72 && Math.random() < 0.42 ? 'lofted_drive' : 'straight_drive';
        reason = 'Straight bat down the ground';
      }
    }
  }

  // Timing offset reflects real delivery movement + batter skill + difficulty (NOT guaranteed perfection!)
  const movementDifficulty =
    (Math.abs(delivery.preset.swingAccelX) * 0.08 +
      Math.abs(delivery.preset.bounceDeviationX) * 0.06 +
      (isFast ? 0.1 : 0.04)) *
    (1.25 - batter.technique / 120);

  const skillFactor = 1.28 - (batter.timing + batter.reactionSpeed) / 210;
  const spread = (difficulty.timingErrorSpread + movementDifficulty) * skillFactor;
  // Slightly imperfect choice on lower difficulty IQ
  if (Math.random() > difficulty.shotSelectionIQ && shot !== 'leave') {
    shot = Math.random() < 0.5 ? 'defensive' : shot;
  }
  const timingOffsetZ = (Math.random() - 0.5) * 2.0 * Math.max(0.08, Math.min(1.1, spread));

  return {
    shot,
    timingOffsetZ,
    confidence: Math.max(0.15, Math.min(0.95, 1 - Math.abs(timingOffsetZ) * 0.85)),
    reason,
  };
}
