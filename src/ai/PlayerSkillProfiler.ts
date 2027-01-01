import type { InternationalPlayerRecord } from '@/database/types';
import type { BatterPersonality, PlayerSkillProfile } from './types';

function clampSkill(val: number): number {
  return Math.round(Math.max(30, Math.min(99, val)));
}

/** Deterministic small hash from player id so profiles are consistent across runs. */
function stableHash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 1000) / 1000;
}

/**
 * Derives realistic skill profiles & batting personalities directly from the
 * real Phase 3 international player database (zero invented player names!).
 */
export function buildPlayerSkillProfile(p: InternationalPlayerRecord | null | undefined): PlayerSkillProfile {
  if (!p) {
    return {
      playerId: 'default',
      fullName: 'International Player',
      personality: 'balanced',
      battingSkill: 76,
      bowlingSkill: 72,
      timing: 76,
      power: 74,
      technique: 76,
      defense: 75,
      reactionSpeed: 76,
      fieldingSkill: 76,
      catching: 75,
      throwing: 74,
      stamina: 80,
      consistency: 75,
      riskTolerance: 0.5,
      boundaryPreference: 0.5,
    };
  }

  const h = stableHash(p.id);
  const bat = p.battingRating;
  const bowl = p.bowlingRating;
  const fld = p.fieldingRating;

  let personality: BatterPersonality = 'balanced';
  if (p.role === 'Bowler') {
    personality = 'defensive';
  } else if (bat >= 90 && h > 0.55) {
    personality = 'technical';
  } else if (bat >= 85 && h > 0.72) {
    personality = 'power_hitter';
  } else if (p.role === 'All-rounder' && bat >= 76 && h > 0.5) {
    personality = 'finisher';
  } else if (p.role === 'Wicketkeeper' && bat >= 82) {
    personality = 'aggressive';
  } else if (h < 0.2) {
    personality = 'test_specialist';
  } else if (h > 0.8) {
    personality = 'aggressive';
  }

  const riskByP: Record<BatterPersonality, number> = {
    aggressive: 0.76,
    power_hitter: 0.84,
    finisher: 0.72,
    balanced: 0.52,
    technical: 0.42,
    test_specialist: 0.28,
    defensive: 0.22,
  };
  const bndByP: Record<BatterPersonality, number> = {
    power_hitter: 0.86,
    aggressive: 0.74,
    finisher: 0.7,
    balanced: 0.5,
    technical: 0.48,
    test_specialist: 0.28,
    defensive: 0.2,
  };

  return {
    playerId: p.id,
    fullName: p.fullName,
    personality,
    battingSkill: clampSkill(bat),
    bowlingSkill: clampSkill(bowl),
    timing: clampSkill(bat + (personality === 'technical' ? 6 : personality === 'power_hitter' ? -2 : 1)),
    power: clampSkill(bat + (personality === 'power_hitter' ? 9 : personality === 'finisher' ? 5 : personality === 'defensive' ? -10 : 0)),
    technique: clampSkill(bat + (personality === 'technical' || personality === 'test_specialist' ? 7 : -1)),
    defense: clampSkill(bat + (personality === 'test_specialist' ? 10 : personality === 'defensive' ? 4 : personality === 'power_hitter' ? -8 : 0)),
    reactionSpeed: clampSkill((bat + fld) * 0.5 + (h - 0.5) * 10),
    fieldingSkill: clampSkill(fld),
    catching: clampSkill(fld + (p.role === 'Wicketkeeper' ? 8 : 0)),
    throwing: clampSkill(fld + (p.role === 'All-rounder' ? 4 : 0)),
    stamina: clampSkill(75 + (p.overallRating - 75) * 0.6 + (h - 0.5) * 12),
    consistency: clampSkill(p.overallRating + (personality === 'technical' || personality === 'test_specialist' ? 5 : 0)),
    riskTolerance: riskByP[personality],
    boundaryPreference: bndByP[personality],
  };
}
