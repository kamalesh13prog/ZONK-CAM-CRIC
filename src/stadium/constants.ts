/**
 * Shared regulation and architectural dimensions for the international oval stadium.
 * All units are metres. Pitch runs along the Z axis (North pavilion = -Z, South end = +Z).
 */
export const STADIUM_DIMS = {
  // Playing field oval (semi-axes)
  fieldRadiusX: 66,
  fieldRadiusZ: 74,
  boundaryInset: 2.8,
  circle30YardRadius: 27.43,

  // Central pitch & square
  pitchLength: 20.12, // 22 yards between stumps
  pitchWidth: 3.05,
  pitchStripPaddingZ: 2.5, // extension behind stumps
  squareWidth: 18,
  squareLength: 26,
  stumpHeight: 0.711,
  stumpSpacing: 0.088,

  // Bowl geometry (elliptical radii measured outward from field edge)
  perimeterWallRadiusX: 67.2,
  perimeterWallRadiusZ: 75.2,
  lowerTierInnerX: 70.5,
  lowerTierInnerZ: 78.5,
  lowerTierOuterX: 88.5,
  lowerTierOuterZ: 96.5,
  lowerTierBaseY: 1.2,
  lowerTierTopY: 11.4,

  concourseInnerX: 88.2,
  concourseInnerZ: 96.2,
  concourseOuterX: 92.4,
  concourseOuterZ: 100.4,
  concourseY: 11.6,

  upperTierInnerX: 90.0,
  upperTierInnerZ: 98.0,
  upperTierOuterX: 108.0,
  upperTierOuterZ: 116.0,
  upperTierBaseY: 12.6,
  upperTierTopY: 25.0,

  roofInnerX: 78.0,
  roofInnerZ: 86.0,
  roofOuterX: 112.5,
  roofOuterZ: 120.5,
  roofInnerY: 29.5,
  roofOuterY: 26.8,

  // Floodlights
  floodlightHeight: 54,
  floodlightRadiusX: 95,
  floodlightRadiusZ: 103,

  // Pavilion angular opening around North end (-Z, angle = -PI/2)
  pavilionAngleCenter: -Math.PI / 2,
  pavilionHalfSpanRad: 0.34, // ~39 degrees total opening

  // Ground apron / surrounding park
  apronRadiusX: 165,
  apronRadiusZ: 175,
} as const;

export function ellipsePoint(
  angle: number,
  radiusX: number,
  radiusZ: number,
  y = 0,
): [number, number, number] {
  return [Math.cos(angle) * radiusX, y, Math.sin(angle) * radiusZ];
}

export function isInsidePavilionGap(angle: number, padding = 0): boolean {
  let diff = angle - STADIUM_DIMS.pavilionAngleCenter;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return Math.abs(diff) < STADIUM_DIMS.pavilionHalfSpanRad + padding;
}
