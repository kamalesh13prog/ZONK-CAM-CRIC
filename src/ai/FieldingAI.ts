import { BOUNDARY_RX, BOUNDARY_RZ, BATTING_CREASE_Z } from '@/physics/CricketBallPhysics';
import type { DifficultyConfig, FieldFormationId, PlayerSkillProfile } from './types';

export interface FielderSpot {
  role: string;
  x: number;
  z: number;
}

/** 6 realistic international field formations (9 outfielders; keeper + bowler separate). */
export const FIELD_FORMATIONS: Record<FieldFormationId, { label: string; spots: FielderSpot[] }> = {
  attacking: {
    label: 'Attacking',
    spots: [
      { role: 'First Slip', x: 2.2, z: 12.2 },
      { role: 'Second Slip', x: 3.8, z: 11.8 },
      { role: 'Gully', x: 7.4, z: 9.8 },
      { role: 'Point', x: 14.5, z: 5.5 },
      { role: 'Cover', x: 18.0, z: -2.5 },
      { role: 'Mid-off', x: 12.5, z: -15.5 },
      { role: 'Mid-on', x: -12.0, z: -15.0 },
      { role: 'Short Leg', x: -3.2, z: 7.8 },
      { role: 'Fine Leg', x: -18.5, z: 24.0 },
    ],
  },
  defensive: {
    label: 'Defensive',
    spots: [
      { role: 'Deep Point', x: 46.0, z: 4.0 },
      { role: 'Deep Cover', x: 44.0, z: -16.0 },
      { role: 'Long-off', x: 18.0, z: -48.0 },
      { role: 'Long-on', x: -18.0, z: -48.0 },
      { role: 'Deep Mid-wkt', x: -46.0, z: -14.0 },
      { role: 'Deep Sq Leg', x: -44.0, z: 12.0 },
      { role: 'Cover', x: 22.0, z: -3.0 },
      { role: 'Mid-wicket', x: -21.0, z: -2.0 },
      { role: 'Third Man', x: 34.0, z: 32.0 },
    ],
  },
  powerplay: {
    label: 'Powerplay',
    spots: [
      { role: 'Slip', x: 2.6, z: 12.0 },
      { role: 'Point', x: 17.0, z: 6.0 },
      { role: 'Extra Cover', x: 22.0, z: -7.0 },
      { role: 'Mid-off', x: 12.0, z: -19.0 },
      { role: 'Mid-on', x: -12.0, z: -19.0 },
      { role: 'Mid-wicket', x: -20.0, z: -4.0 },
      { role: 'Square Leg', x: -19.0, z: 8.0 },
      { role: 'Fine Leg', x: -26.0, z: 32.0 },
      { role: 'Third Man', x: 30.0, z: 34.0 },
    ],
  },
  death: {
    label: 'Death Overs',
    spots: [
      { role: 'Long-off', x: 16.0, z: -50.0 },
      { role: 'Long-on', x: -16.0, z: -50.0 },
      { role: 'Deep Mid-wkt', x: -46.0, z: -18.0 },
      { role: 'Deep Cover', x: 46.0, z: -16.0 },
      { role: 'Deep Point', x: 48.0, z: 6.0 },
      { role: 'Deep Sq Leg', x: -46.0, z: 12.0 },
      { role: 'Fine Leg', x: -30.0, z: 36.0 },
      { role: 'Short Third', x: 16.0, z: 19.0 },
      { role: 'Cover Ring', x: 22.0, z: -4.0 },
    ],
  },
  spin: {
    label: 'Spin Field',
    spots: [
      { role: 'Slip', x: 2.2, z: 11.4 },
      { role: 'Short Leg', x: -2.8, z: 7.4 },
      { role: 'Silly Point', x: 3.1, z: 6.8 },
      { role: 'Point', x: 16.0, z: 5.0 },
      { role: 'Cover', x: 20.0, z: -6.0 },
      { role: 'Long-off', x: 18.0, z: -46.0 },
      { role: 'Long-on', x: -18.0, z: -46.0 },
      { role: 'Deep Mid-wkt', x: -44.0, z: -12.0 },
      { role: 'Square Leg', x: -21.0, z: 8.0 },
    ],
  },
  pace: {
    label: 'Pace Field',
    spots: [
      { role: 'First Slip', x: 2.3, z: 12.4 },
      { role: 'Second Slip', x: 4.1, z: 11.9 },
      { role: 'Point', x: 18.0, z: 5.5 },
      { role: 'Cover', x: 21.0, z: -5.5 },
      { role: 'Mid-off', x: 11.5, z: -18.5 },
      { role: 'Mid-on', x: -11.5, z: -18.5 },
      { role: 'Square Leg', x: -20.0, z: 8.5 },
      { role: 'Fine Leg', x: -28.0, z: 34.0 },
      { role: 'Third Man', x: 32.0, z: 33.0 },
    ],
  },
  middle_overs: {
    label: 'Middle Overs',
    spots: [
      { role: 'Point', x: 18.0, z: 5.0 },
      { role: 'Cover', x: 22.0, z: -6.0 },
      { role: 'Deep Cover', x: 44.0, z: -16.0 },
      { role: 'Long-off', x: 16.0, z: -48.0 },
      { role: 'Long-on', x: -16.0, z: -48.0 },
      { role: 'Deep Mid-wkt', x: -46.0, z: -14.0 },
      { role: 'Mid-wicket', x: -20.0, z: -2.0 },
      { role: 'Square Leg', x: -22.0, z: 10.0 },
      { role: 'Third Man', x: 36.0, z: 32.0 },
    ],
  },
  test_attacking: {
    label: 'Test Attacking',
    spots: [
      { role: 'First Slip', x: 2.1, z: 12.2 },
      { role: 'Second Slip', x: 3.6, z: 11.8 },
      { role: 'Third Slip', x: 5.1, z: 11.2 },
      { role: 'Gully', x: 7.5, z: 9.4 },
      { role: 'Short Leg', x: -2.8, z: 7.4 },
      { role: 'Silly Point', x: 3.2, z: 6.9 },
      { role: 'Cover', x: 16.5, z: -2.0 },
      { role: 'Mid-off', x: 10.5, z: -16.5 },
      { role: 'Mid-on', x: -10.5, z: -16.5 },
    ],
  },
  test_defensive: {
    label: 'Test Defensive',
    spots: [
      { role: 'First Slip', x: 2.3, z: 12.4 },
      { role: 'Deep Point', x: 46.0, z: 6.0 },
      { role: 'Cover', x: 24.0, z: -6.0 },
      { role: 'Deep Cover', x: 44.0, z: -18.0 },
      { role: 'Mid-off', x: 14.0, z: -24.0 },
      { role: 'Long-on', x: -18.0, z: -46.0 },
      { role: 'Deep Mid-wkt', x: -45.0, z: -12.0 },
      { role: 'Deep Sq Leg', x: -44.0, z: 14.0 },
      { role: 'Fine Leg', x: -30.0, z: 36.0 },
    ],
  },
};

export interface FieldingOutcome {
  runs: number;
  caught: boolean;
  runOut: boolean;
  divingSave: boolean;
  directHit: boolean;
  nearestRole: string;
  throwAccuracy: number;
  description: string;
}

/**
 * Evaluates realistic ball interception, catches, diving boundary saves,
 * throwing accuracy, backup relay & run-out direct-hit attempts against
 * the active field formation!
 */
export function evaluateFieldingOutcome(
  ballX: number,
  ballZ: number,
  maxHeightY: number,
  wasLoftedAirBall: boolean,
  crossedBoundary: boolean,
  wasEdge: boolean,
  formationId: FieldFormationId,
  fielderAvg: PlayerSkillProfile,
  difficulty: DifficultyConfig,
): FieldingOutcome {
  const formation = FIELD_FORMATIONS[formationId];
  let nearest = formation.spots[0];
  let nearestDist = Infinity;

  for (const spot of formation.spots) {
    const d = Math.hypot(ballX - spot.x, ballZ - spot.z);
    if (d < nearestDist) {
      nearestDist = d;
      nearest = spot;
    }
  }

  // Keeper catch check for edges near the crease
  if (wasEdge && Math.abs(ballZ - BATTING_CREASE_Z) < 12) {
    const catchProb = Math.min(0.92, Math.max(0.25, 0.52 + fielderAvg.catching / 220 + difficulty.catchProbabilityBonus));
    if (Math.random() < catchProb) {
      return {
        runs: 0,
        caught: true,
        runOut: false,
        divingSave: false,
        directHit: false,
        nearestRole: 'Wicketkeeper',
        throwAccuracy: 0.95,
        description: 'Edged and cleanly taken by the keeper!',
      };
    }
  }

  // Outfield / ring catch check on lofted ball before bounce/rope
  if (wasLoftedAirBall && !crossedBoundary && maxHeightY >= 0.7 && nearestDist <= 11.5 * difficulty.fieldingSpeedScale) {
    const catchProb = Math.min(
      0.88,
      Math.max(0.18, 0.64 - nearestDist * 0.032 + fielderAvg.catching / 280 + difficulty.catchProbabilityBonus),
    );
    if (Math.random() < catchProb) {
      return {
        runs: 0,
        caught: true,
        runOut: false,
        divingSave: nearestDist > 6.5,
        directHit: false,
        nearestRole: nearest.role,
        throwAccuracy: 0.9,
        description: `Caught at ${nearest.role}!`,
      };
    }
  }

  // Boundary crossed (4 or 6)
  if (crossedBoundary) {
    return {
      runs: wasLoftedAirBall ? 6 : 4,
      caught: false,
      runOut: false,
      divingSave: false,
      directHit: false,
      nearestRole: nearest.role,
      throwAccuracy: 0.75,
      description: wasLoftedAirBall ? 'Cleared the rope for SIX!' : 'Raced away for FOUR!',
    };
  }

  // Diving boundary save / ground fielding interception
  const normDist = Math.hypot(ballX / BOUNDARY_RX, ballZ / BOUNDARY_RZ);
  const divingSave = normDist > 0.78 && nearestDist < 12.5 * difficulty.fieldingSpeedScale;
  const distFromPitch = Math.hypot(ballX, ballZ - BATTING_CREASE_Z);
  let runs = 0;
  if (distFromPitch < 11) runs = 0;
  else if (distFromPitch < 26) runs = 1;
  else if (distFromPitch < 44) runs = 2;
  else runs = 3;

  // Tight fielder saves a run!
  if (nearestDist < 5.5 && runs >= 2) runs -= 1;
  if (divingSave && runs >= 3) runs = 2;

  const throwAccuracy = Math.min(0.98, Math.max(0.45, fielderAvg.throwing / 108));
  const directHit = runs >= 2 && Math.random() < difficulty.directHitChance * throwAccuracy;
  const runOut = directHit && Math.random() < 0.24;

  return {
    runs: runOut ? Math.max(0, runs - 1) : runs,
    caught: false,
    runOut,
    divingSave,
    directHit,
    nearestRole: nearest.role,
    throwAccuracy,
    description: runOut
      ? `DIRECT HIT from ${nearest.role}! RUN OUT!`
      : divingSave
        ? `Brilliant diving stop by ${nearest.role}!`
        : `Fielded cleanly by ${nearest.role}.`,
  };
}
