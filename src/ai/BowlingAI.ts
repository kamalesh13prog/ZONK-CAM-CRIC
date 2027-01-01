import type { BowlingStyle, DeliveryTypeId } from '@/physics/CricketBallPhysics';
import type { BowlingPlanId, DifficultyConfig, PlayerSkillProfile } from './types';
import type { StrategyDirective } from './MatchStrategyAI';

export interface BowlingDecision {
  deliveryId: DeliveryTypeId;
  plan: BowlingPlanId;
  accuracyJitterScale: number;
  note: string;
}

const PACE_BY_PLAN: Record<BowlingPlanId, DeliveryTypeId[]> = {
  early_wicket: ['outswinger', 'inswinger', 'good_length', 'full_length'],
  defensive: ['good_length', 'wide_yorker', 'slower_ball', 'fast_seam'],
  death_overs: ['yorker', 'wide_yorker', 'slower_ball', 'bouncer'],
  spin_attack: ['good_length', 'slower_ball', 'fast_seam'],
  pressure_build: ['good_length', 'outswinger', 'fast_seam', 'inswinger'],
  change_of_pace: ['slower_ball', 'bouncer', 'full_length', 'yorker'],
  target_weakness: ['bouncer', 'inswinger', 'outswinger', 'yorker'],
};

const SPIN_BY_PLAN: Record<BowlingPlanId, DeliveryTypeId[]> = {
  early_wicket: ['off_spin', 'leg_spin', 'googly'],
  defensive: ['left_arm_orthodox', 'off_spin', 'good_length'],
  death_overs: ['googly', 'left_arm_orthodox', 'wide_yorker'],
  spin_attack: ['off_spin', 'leg_spin', 'googly', 'left_arm_orthodox', 'left_arm_wrist_spin'],
  pressure_build: ['left_arm_orthodox', 'off_spin', 'leg_spin'],
  change_of_pace: ['googly', 'left_arm_wrist_spin', 'off_spin'],
  target_weakness: ['googly', 'leg_spin', 'off_spin', 'left_arm_wrist_spin'],
};

/**
 * Tactical Bowling AI analysing batter personality/weaknesses, match strategy,
 * previous balls (anti-repetition memory), and difficulty accuracy.
 */
export class BowlingAI {
  private readonly recentDeliveries: DeliveryTypeId[] = [];

  reset(): void {
    this.recentDeliveries.length = 0;
  }

  chooseDelivery(
    style: BowlingStyle,
    bowler: PlayerSkillProfile,
    batter: PlayerSkillProfile,
    strategy: StrategyDirective,
    difficulty: DifficultyConfig,
  ): BowlingDecision {
    let plan: BowlingPlanId = strategy.recommendedBowlingPlan;
    if (style === 'spin' && plan === 'pressure_build') plan = 'spin_attack';
    if (batter.personality === 'power_hitter' && plan !== 'death_overs') plan = 'change_of_pace';
    if (batter.personality === 'defensive' || batter.personality === 'test_specialist') plan = 'target_weakness';

    const pool = (style === 'pace' ? PACE_BY_PLAN[plan] : SPIN_BY_PLAN[plan]).slice();
    // Anti-repetition: strongly prefer deliveries not bowled in the last 2 balls
    const lastTwo = new Set(this.recentDeliveries.slice(-2));
    const fresh = pool.filter((d) => !lastTwo.has(d));
    const candidates = fresh.length > 0 ? fresh : pool;

    let chosen = candidates[Math.floor(Math.random() * candidates.length)];
    // Target batter weakness subtly
    if (batter.personality === 'power_hitter' && candidates.includes('wide_yorker') && Math.random() < 0.45) {
      chosen = 'wide_yorker';
    } else if (batter.defense < 70 && candidates.includes('yorker') && Math.random() < 0.4) {
      chosen = 'yorker';
    }

    this.recentDeliveries.push(chosen);
    if (this.recentDeliveries.length > 6) this.recentDeliveries.shift();

    const skillFactor = 1.25 - bowler.bowlingSkill / 140;
    const accuracyJitterScale = Math.max(0.35, (1.18 - difficulty.bowlingAccuracy) * skillFactor * 1.45);

    return {
      deliveryId: chosen,
      plan,
      accuracyJitterScale,
      note: `${plan.replace(/_/g, ' ')} · ${chosen.replace(/_/g, ' ')}`,
    };
  }
}
