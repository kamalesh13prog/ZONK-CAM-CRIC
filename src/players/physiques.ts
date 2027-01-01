export type PlayerGender = 'male' | 'female';

export type PhysiqueArchetypeId =
  | 'lean_batsman'
  | 'muscular_hitter'
  | 'tall_pace_bowler'
  | 'strong_allrounder'
  | 'athletic_spinner'
  | 'agile_keeper'
  | 'female_batsman'
  | 'female_pace_bowler'
  | 'female_allrounder'
  | 'female_keeper';

/**
 * Reusable anatomical proportion profile for a cricketer.
 * All ratios are normalized multipliers against an average 1.78m athletic base rig.
 * Used as generic archetype configurations (never claimed as exact real-world player measurements).
 */
export interface PlayerPhysique {
  id: PhysiqueArchetypeId;
  label: string;
  gender: PlayerGender;
  heightScale: number; // overall stature multiplier
  shoulderWidth: number; // bi-acromial width
  chestWidth: number; // ribcage lateral scale
  chestDepth: number; // anteroposterior chest/pec depth
  waistWidth: number; // narrower athletic taper
  hipWidth: number; // pelvic width
  hipDepth: number; // glute/hip fullness
  neckThickness: number;
  armMuscle: number; // deltoid/bicep/forearm girth
  armLength: number;
  legMuscle: number; // quad/calf girth
  legLength: number;
  headScale: number;
  jawWidth: number; // slightly softer jawline on female physiques
  bustContour: number; // subtle athletic chest contour (0..1)
  facialHair: 'none' | 'stubble' | 'beard';
  hairStyle: 'short' | 'fade' | 'medium' | 'ponytail' | 'bun';
}

export const PHYSIQUE_ARCHETYPES: Record<PhysiqueArchetypeId, PlayerPhysique> = {
  lean_batsman: {
    id: 'lean_batsman',
    label: 'Lean Athletic Batsman',
    gender: 'male',
    heightScale: 0.99,
    shoulderWidth: 0.98,
    chestWidth: 0.96,
    chestDepth: 0.96,
    waistWidth: 0.88,
    hipWidth: 0.94,
    hipDepth: 0.95,
    neckThickness: 0.95,
    armMuscle: 0.93,
    armLength: 1.0,
    legMuscle: 0.96,
    legLength: 1.01,
    headScale: 0.98,
    jawWidth: 1.0,
    bustContour: 0,
    facialHair: 'beard',
    hairStyle: 'fade',
  },
  muscular_hitter: {
    id: 'muscular_hitter',
    label: 'Muscular Power Hitter',
    gender: 'male',
    heightScale: 1.03,
    shoulderWidth: 1.14,
    chestWidth: 1.13,
    chestDepth: 1.12,
    waistWidth: 0.98,
    hipWidth: 1.02,
    hipDepth: 1.05,
    neckThickness: 1.1,
    armMuscle: 1.2,
    armLength: 1.01,
    legMuscle: 1.16,
    legLength: 0.99,
    headScale: 1.0,
    jawWidth: 1.08,
    bustContour: 0,
    facialHair: 'stubble',
    hairStyle: 'short',
  },
  tall_pace_bowler: {
    id: 'tall_pace_bowler',
    label: 'Tall Fast Bowler',
    gender: 'male',
    heightScale: 1.08,
    shoulderWidth: 1.04,
    chestWidth: 0.98,
    chestDepth: 0.96,
    waistWidth: 0.86,
    hipWidth: 0.93,
    hipDepth: 0.94,
    neckThickness: 0.96,
    armMuscle: 0.96,
    armLength: 1.07,
    legMuscle: 0.95,
    legLength: 1.08,
    headScale: 0.96,
    jawWidth: 1.02,
    bustContour: 0,
    facialHair: 'stubble',
    hairStyle: 'short',
  },
  strong_allrounder: {
    id: 'strong_allrounder',
    label: 'Strong All-Rounder',
    gender: 'male',
    heightScale: 1.02,
    shoulderWidth: 1.08,
    chestWidth: 1.06,
    chestDepth: 1.05,
    waistWidth: 0.93,
    hipWidth: 0.98,
    hipDepth: 1.0,
    neckThickness: 1.04,
    armMuscle: 1.1,
    armLength: 1.02,
    legMuscle: 1.08,
    legLength: 1.02,
    headScale: 0.99,
    jawWidth: 1.04,
    bustContour: 0,
    facialHair: 'stubble',
    hairStyle: 'medium',
  },
  athletic_spinner: {
    id: 'athletic_spinner',
    label: 'Athletic Spin Bowler',
    gender: 'male',
    heightScale: 0.97,
    shoulderWidth: 0.95,
    chestWidth: 0.93,
    chestDepth: 0.92,
    waistWidth: 0.87,
    hipWidth: 0.92,
    hipDepth: 0.93,
    neckThickness: 0.92,
    armMuscle: 0.9,
    armLength: 1.01,
    legMuscle: 0.92,
    legLength: 1.0,
    headScale: 0.98,
    jawWidth: 0.96,
    bustContour: 0,
    facialHair: 'none',
    hairStyle: 'fade',
  },
  agile_keeper: {
    id: 'agile_keeper',
    label: 'Agile Wicketkeeper',
    gender: 'male',
    heightScale: 0.96,
    shoulderWidth: 1.01,
    chestWidth: 1.0,
    chestDepth: 0.99,
    waistWidth: 0.91,
    hipWidth: 0.98,
    hipDepth: 1.04,
    neckThickness: 0.98,
    armMuscle: 1.02,
    armLength: 0.98,
    legMuscle: 1.12,
    legLength: 0.95,
    headScale: 0.99,
    jawWidth: 1.0,
    bustContour: 0,
    facialHair: 'none',
    hairStyle: 'short',
  },
  female_batsman: {
    id: 'female_batsman',
    label: 'Female Top-Order Batter',
    gender: 'female',
    heightScale: 0.93,
    shoulderWidth: 0.86,
    chestWidth: 0.88,
    chestDepth: 0.9,
    waistWidth: 0.78,
    hipWidth: 1.03,
    hipDepth: 1.04,
    neckThickness: 0.82,
    armMuscle: 0.82,
    armLength: 0.96,
    legMuscle: 0.94,
    legLength: 0.98,
    headScale: 0.95,
    jawWidth: 0.86,
    bustContour: 0.65,
    facialHair: 'none',
    hairStyle: 'ponytail',
  },
  female_pace_bowler: {
    id: 'female_pace_bowler',
    label: 'Female Fast Bowler',
    gender: 'female',
    heightScale: 0.97,
    shoulderWidth: 0.9,
    chestWidth: 0.91,
    chestDepth: 0.92,
    waistWidth: 0.8,
    hipWidth: 1.04,
    hipDepth: 1.05,
    neckThickness: 0.84,
    armMuscle: 0.88,
    armLength: 1.01,
    legMuscle: 0.98,
    legLength: 1.03,
    headScale: 0.94,
    jawWidth: 0.88,
    bustContour: 0.6,
    facialHair: 'none',
    hairStyle: 'ponytail',
  },
  female_allrounder: {
    id: 'female_allrounder',
    label: 'Female All-Rounder',
    gender: 'female',
    heightScale: 0.94,
    shoulderWidth: 0.92,
    chestWidth: 0.94,
    chestDepth: 0.94,
    waistWidth: 0.82,
    hipWidth: 1.06,
    hipDepth: 1.07,
    neckThickness: 0.85,
    armMuscle: 0.92,
    armLength: 0.98,
    legMuscle: 1.02,
    legLength: 0.99,
    headScale: 0.95,
    jawWidth: 0.88,
    bustContour: 0.7,
    facialHair: 'none',
    hairStyle: 'bun',
  },
  female_keeper: {
    id: 'female_keeper',
    label: 'Female Wicketkeeper',
    gender: 'female',
    heightScale: 0.91,
    shoulderWidth: 0.86,
    chestWidth: 0.89,
    chestDepth: 0.9,
    waistWidth: 0.79,
    hipWidth: 1.05,
    hipDepth: 1.08,
    neckThickness: 0.82,
    armMuscle: 0.85,
    armLength: 0.95,
    legMuscle: 1.03,
    legLength: 0.94,
    headScale: 0.95,
    jawWidth: 0.85,
    bustContour: 0.65,
    facialHair: 'none',
    hairStyle: 'ponytail',
  },
};

export const PHYSIQUE_LIST: PlayerPhysique[] = Object.values(PHYSIQUE_ARCHETYPES);

export function resolvePhysique(
  id: PhysiqueArchetypeId | undefined,
  fallback: PhysiqueArchetypeId = 'lean_batsman',
): PlayerPhysique {
  return (id && PHYSIQUE_ARCHETYPES[id]) || PHYSIQUE_ARCHETYPES[fallback];
}
