export type DifficultyLevel = 'EASY' | 'NORMAL' | 'HARD' | 'PRO';

export type BatterPersonality =
  | 'aggressive'
  | 'defensive'
  | 'balanced'
  | 'power_hitter'
  | 'technical'
  | 'finisher'
  | 'test_specialist';

export type BowlingPlanId =
  | 'early_wicket'
  | 'defensive'
  | 'death_overs'
  | 'spin_attack'
  | 'pressure_build'
  | 'change_of_pace'
  | 'target_weakness';

export type FieldFormationId =
  | 'attacking'
  | 'defensive'
  | 'powerplay'
  | 'middle_overs'
  | 'death'
  | 'spin'
  | 'pace'
  | 'test_attacking'
  | 'test_defensive';

export type GameControlMode = 'human_bat_ai_bowl' | 'ai_bat_human_bowl' | 'ai_vs_ai';

export interface DifficultyConfig {
  level: DifficultyLevel;
  label: string;
  reactionDelayMs: number;
  timingErrorSpread: number; // lower = sharper AI timing
  shotSelectionIQ: number;   // 0..1
  bowlingAccuracy: number;   // 0..1 (reduces scatter jitter)
  fieldingSpeedScale: number;
  catchProbabilityBonus: number;
  directHitChance: number;
}

export const DIFFICULTY_PRESETS: Record<DifficultyLevel, DifficultyConfig> = {
  EASY: {
    level: 'EASY',
    label: 'Easy',
    reactionDelayMs: 280,
    timingErrorSpread: 0.42,
    shotSelectionIQ: 0.52,
    bowlingAccuracy: 0.55,
    fieldingSpeedScale: 0.78,
    catchProbabilityBonus: -0.14,
    directHitChance: 0.08,
  },
  NORMAL: {
    level: 'NORMAL',
    label: 'Normal',
    reactionDelayMs: 170,
    timingErrorSpread: 0.28,
    shotSelectionIQ: 0.72,
    bowlingAccuracy: 0.74,
    fieldingSpeedScale: 0.94,
    catchProbabilityBonus: 0.0,
    directHitChance: 0.18,
  },
  HARD: {
    level: 'HARD',
    label: 'Hard',
    reactionDelayMs: 105,
    timingErrorSpread: 0.18,
    shotSelectionIQ: 0.85,
    bowlingAccuracy: 0.86,
    fieldingSpeedScale: 1.07,
    catchProbabilityBonus: 0.08,
    directHitChance: 0.28,
  },
  PRO: {
    level: 'PRO',
    label: 'Pro',
    reactionDelayMs: 70,
    timingErrorSpread: 0.12,
    shotSelectionIQ: 0.93,
    bowlingAccuracy: 0.93,
    fieldingSpeedScale: 1.15,
    catchProbabilityBonus: 0.12,
    directHitChance: 0.36,
  },
};

export interface PlayerSkillProfile {
  playerId: string;
  fullName: string;
  personality: BatterPersonality;
  battingSkill: number;      // 0..100
  bowlingSkill: number;      // 0..100
  timing: number;            // 0..100
  power: number;             // 0..100
  technique: number;         // 0..100
  defense: number;           // 0..100
  reactionSpeed: number;     // 0..100
  fieldingSkill: number;     // 0..100
  catching: number;          // 0..100
  throwing: number;          // 0..100
  stamina: number;           // 0..100
  consistency: number;       // 0..100
  riskTolerance: number;     // 0..1
  boundaryPreference: number;// 0..1
}
