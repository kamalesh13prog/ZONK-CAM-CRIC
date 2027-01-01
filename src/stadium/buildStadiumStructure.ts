import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import type { TimeOfDayPreset } from '@/core/types';
import { buildFractalTrees } from '@/environment/fractalTrees';
import { createWaterNormalMap } from '@/graphics/environmentTextures';
import {
  createAdvertisingBoardTexture,
  createConcreteTextures,
  createFloodlightFlareTexture,
  createPavilionGlassTextures,
  createRoofTexture,
  createScoreboardTexture,
  createSightScreenTexture,
  createVolumetricBeamTexture,
  drawScoreboardCanvas,
  type ScoreboardDisplayData,
} from '@/graphics/proceduralTextures';
import { STADIUM_DIMS } from './constants';

export interface FloodlightVisuals {
  panelMaterials: THREE.MeshBasicMaterial[];
  flareSprites: THREE.Sprite[];
  beamMeshes: THREE.Mesh[];
  pointLights: THREE.PointLight[];
  headPositions: THREE.Vector3[];
}

export interface StadiumStructureHandle {
  group: THREE.Group;
  floodlights: FloodlightVisuals;
  setBoardScrollEnabled(enabled: boolean): void;
  setVolumetricsEnabled(enabled: boolean): void;
  setPlanarReflectionActive(active: boolean): void;
  setTimeOfDayVisuals(preset: TimeOfDayPreset): void;
  updateScoreboard(score: ScoreboardDisplayData): void;
  applyLightingScalars(params: {
    floodlightsActive: number;
    floodlightLightIntensity: number;
    floodlightFlareOpacity: number;
    floodlightBeamOpacity: number;
    pavilionEmissiveIntensity: number;
    seatingGlowIntensity: number;
    scoreboardEmissiveIntensity: number;
    adBoardEmissiveIntensity: number;
  }): void;
  update(elapsedSeconds: number, dt: number): void;
  dispose(): void;
}

/**
 * Builds an elliptical lofted strip between an inner profile and outer profile,
 * automatically leaving a clean gap for the North Members' Pavilion.
 */
function createArcLoftGeometry(
  innerRX: number,
  innerRZ: number,
  innerY: number,
  outerRX: number,
  outerRZ: number,
  outerY: number,
  arcSegments: number,
  startAngle: number,
  endAngle: number,
  uvRepeatU = 1,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= arcSegments; i++) {
    const t = i / arcSegments;
    const angle = startAngle + (endAngle - startAngle) * t;
    const ca = Math.cos(angle);
    const sa = Math.sin(angle);

    positions.push(ca * innerRX, innerY, sa * innerRZ);
    positions.push(ca * outerRX, outerY, sa * outerRZ);

    uvs.push(t * uvRepeatU, 0);
    uvs.push(t * uvRepeatU, 1);

    if (i < arcSegments) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createSightScreen(
  texture: THREE.CanvasTexture,
  steelMat: THREE.MeshStandardMaterial,
  zPos: number,
  faceSign: 1 | -1,
): THREE.Group {
  const screenGroup = new THREE.Group();
  screenGroup.name = zPos < 0 ? 'north_sight_screen' : 'south_sight_screen';
  screenGroup.position.set(0, 0, zPos);

  const w = 16.5;
  const h = 6.2;

  // Frame backing
  const frame = new THREE.Mesh(new THREE.BoxGeometry(w + 0.5, h + 0.4, 0.36), steelMat);
  frame.position.y = h * 0.5 + 0.65;
  frame.castShadow = true;
  frame.receiveShadow = true;
  screenGroup.add(frame);

  // Slatted crisp white screen face
  const faceMat = new THREE.MeshStandardMaterial({
    map: texture,
    roughness: 0.72,
    metalness: 0.04,
  });
  const face = new THREE.Mesh(new THREE.PlaneGeometry(w, h), faceMat);
  face.position.set(0, h * 0.5 + 0.65, faceSign * 0.2);
  if (faceSign < 0) face.rotation.y = Math.PI;
  face.receiveShadow = true;
  screenGroup.add(face);

  // Rear A-frame truss legs & wheels
  const legGeo = new THREE.BoxGeometry(0.18, 5.2, 0.18);
  const strutGeo = new THREE.BoxGeometry(0.14, 0.16, 2.2);
  for (const x of [-5.2, -1.75, 1.75, 5.2]) {
    const leg = new THREE.Mesh(legGeo, steelMat);
    leg.position.set(x, 2.6, -faceSign * 1.15);
    leg.rotation.x = faceSign * 0.32;
    leg.castShadow = true;
    screenGroup.add(leg);

    const rail = new THREE.Mesh(strutGeo, steelMat);
    rail.position.set(x, 0.35, -faceSign * 0.8);
    screenGroup.add(rail);
  }

  return screenGroup;
}

function createSignCanvasTexture(text: string, bg: string, fg: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = fg;
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, canvas.width - 8, canvas.height - 8);
    ctx.fillStyle = fg;
    ctx.font = '800 34px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, canvas.width * 0.5, canvas.height * 0.52);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createPavilion(
  glassMap: THREE.CanvasTexture,
  glassEmissiveMap: THREE.CanvasTexture,
  concreteMat: THREE.MeshStandardMaterial,
  steelMat: THREE.MeshStandardMaterial,
  disposables: Array<{ dispose(): void }>,
): {
  group: THREE.Group;
  glassMaterial: THREE.MeshPhysicalMaterial;
  waterNormalMap: THREE.CanvasTexture;
  planarReflector: Reflector;
} {
  const pavilion = new THREE.Group();
  pavilion.name = 'members_pavilion';
  // Positioned centered at the North (-Z) opening facing down the pitch (+Z)
  pavilion.position.set(0, 0, -STADIUM_DIMS.fieldRadiusZ - 14.5);

  const whiteTrimMat = new THREE.MeshStandardMaterial({
    color: '#e8edf3',
    roughness: 0.42,
    metalness: 0.08,
  });
  const deckMat = new THREE.MeshStandardMaterial({
    color: '#202b38',
    roughness: 0.72,
    metalness: 0.15,
  });
  const glassMaterial = new THREE.MeshPhysicalMaterial({
    map: glassMap,
    emissive: new THREE.Color('#ffdca4'),
    emissiveMap: glassEmissiveMap,
    emissiveIntensity: 0.25,
    roughness: 0.16,
    metalness: 0.35,
    clearcoat: 1.0,
    clearcoatRoughness: 0.12,
  });
  const darkTunnelMat = new THREE.MeshBasicMaterial({ color: '#070b12' });

  // Main stepped podium base
  const podium = new THREE.Mesh(new THREE.BoxGeometry(58, 2.2, 22), concreteMat);
  podium.position.set(0, 1.1, 0);
  podium.receiveShadow = true;
  podium.castShadow = true;
  pavilion.add(podium);

  // Recessed player race tunnel opening facing straight down the pitch
  const tunnel = new THREE.Mesh(new THREE.BoxGeometry(6.5, 3.0, 1.6), darkTunnelMat);
  tunnel.position.set(0, 1.5, 10.6);
  pavilion.add(tunnel);

  // Home & away ground-level dressing room wings
  const dressingCore = new THREE.Mesh(new THREE.BoxGeometry(52, 13.5, 16), deckMat);
  dressingCore.position.set(0, 8.95, -2.5);
  dressingCore.castShadow = true;
  dressingCore.receiveShadow = true;
  pavilion.add(dressingCore);

  // Reflective glass curtain wall facing the field
  const glassFacade = new THREE.Mesh(new THREE.PlaneGeometry(50, 12.2), glassMaterial);
  glassFacade.position.set(0, 8.95, 5.56);
  pavilion.add(glassFacade);

  // Rear glass wall (looks great in stadium overview)
  const backGlass = new THREE.Mesh(new THREE.PlaneGeometry(48, 11.2), glassMaterial);
  backGlass.position.set(0, 8.95, -10.58);
  backGlass.rotation.y = Math.PI;
  pavilion.add(backGlass);

  // Three crisp cantilevered white balcony decks / sun louvers
  for (const levelY of [2.4, 6.8, 11.2, 15.6]) {
    const slab = new THREE.Mesh(new THREE.BoxGeometry(59, 0.72, 19.5), whiteTrimMat);
    slab.position.set(0, levelY, 0.8);
    slab.castShadow = true;
    slab.receiveShadow = true;
    pavilion.add(slab);
  }

  // Sweeping upper roof canopy crowning the pavilion
  const roof = new THREE.Mesh(new THREE.BoxGeometry(63, 1.1, 24), whiteTrimMat);
  roof.position.set(0, 21.8, 1.4);
  roof.rotation.x = -0.05;
  roof.castShadow = true;
  pavilion.add(roof);

  // Media / broadcast commentary box perched at center top
  const mediaBox = new THREE.Mesh(new THREE.BoxGeometry(24, 4.4, 9.5), deckMat);
  mediaBox.position.set(0, 18.2, -1.5);
  mediaBox.castShadow = true;
  pavilion.add(mediaBox);

  const mediaGlass = new THREE.Mesh(new THREE.PlaneGeometry(22.4, 3.2), glassMaterial);
  mediaGlass.position.set(0, 18.3, 3.3);
  pavilion.add(mediaGlass);

  // Vertical architectural mullions/columns
  const colGeo = new THREE.CylinderGeometry(0.32, 0.36, 21.5, 10);
  for (let i = -4; i <= 4; i++) {
    const col = new THREE.Mesh(colGeo, steelMat);
    col.position.set(i * 6.5, 11.0, 9.2);
    col.castShadow = true;
    pavilion.add(col);
  }

  // Pavilion signage fascia
  const signTex = createSignCanvasTexture('MEMBERS PAVILION · PLAYERS', '#0c2340', '#2de2a6');
  const signMat = new THREE.MeshStandardMaterial({
    map: signTex,
    roughness: 0.4,
    metalness: 0.2,
    emissive: new THREE.Color('#2de2a6'),
    emissiveIntensity: 0.14,
  });
  const signBoard = new THREE.Mesh(new THREE.PlaneGeometry(22, 2.0), signMat);
  signBoard.position.set(0, 15.65, 10.62);
  pavilion.add(signBoard);

  // Reflective courtyard water feature behind the pavilion entrance
  // Combines animated normal-map flow ripples, refraction/IOR/transmission & optional WebGL planar Reflector
  const poolBorder = new THREE.Mesh(new THREE.BoxGeometry(28, 0.42, 10.5), concreteMat);
  poolBorder.position.set(0, 0.2, -20.5);
  pavilion.add(poolBorder);

  const poolFloorGeo = new THREE.PlaneGeometry(26.2, 8.8);
  poolFloorGeo.rotateX(-Math.PI / 2);
  const poolFloorMat = new THREE.MeshStandardMaterial({
    color: '#072a3e',
    roughness: 0.7,
    metalness: 0.05,
  });
  const poolFloor = new THREE.Mesh(poolFloorGeo, poolFloorMat);
  poolFloor.position.set(0, 0.24, -20.5);
  pavilion.add(poolFloor);

  // Real-time planar Reflector (activated only on WebGL fallback to stay WebGPU-safe)
  const reflectorGeo = new THREE.PlaneGeometry(26.2, 8.8);
  const planarReflector = new Reflector(reflectorGeo, {
    clipBias: 0.004,
    textureWidth: 512,
    textureHeight: 256,
    color: 0x6ea8c9,
  });
  planarReflector.rotation.x = -Math.PI / 2;
  planarReflector.position.set(0, 0.42, -20.5);
  planarReflector.visible = false;
  planarReflector.name = 'pavilion_planar_reflector';
  pavilion.add(planarReflector);

  // Animated flow-map / normal-map water surface (removed transmission to eliminate full extra opaque scene pass!)
  const waterNormalMap = createWaterNormalMap();
  const poolWaterGeo = new THREE.PlaneGeometry(26.2, 8.8);
  poolWaterGeo.rotateX(-Math.PI / 2);
  const poolWaterMat = new THREE.MeshPhysicalMaterial({
    color: '#116085',
    normalMap: waterNormalMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughness: 0.06,
    metalness: 0.25,
    ior: 1.33,
    transparent: true,
    opacity: 0.84,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    reflectivity: 0.96,
  });
  const poolWater = new THREE.Mesh(poolWaterGeo, poolWaterMat);
  poolWater.name = 'pavilion_reflection_pool';
  poolWater.position.set(0, 0.45, -20.5);
  pavilion.add(poolWater);

  disposables.push(
    whiteTrimMat,
    deckMat,
    glassMaterial,
    darkTunnelMat,
    signTex,
    signMat,
    poolFloorGeo,
    poolFloorMat,
    reflectorGeo,
    waterNormalMap,
    poolWaterGeo,
    poolWaterMat,
  );

  return { group: pavilion, glassMaterial, waterNormalMap, planarReflector };
}

function createFloodlightTower(
  x: number,
  z: number,
  towerName: string,
  steelMat: THREE.MeshStandardMaterial,
  darkMat: THREE.MeshStandardMaterial,
  flareTex: THREE.CanvasTexture,
  beamTex: THREE.CanvasTexture,
  disposables: Array<{ dispose(): void }>,
): {
  group: THREE.Group;
  panelMat: THREE.MeshBasicMaterial;
  flare: THREE.Sprite;
  beam: THREE.Mesh;
  pointLight: THREE.PointLight;
  headWorldPos: THREE.Vector3;
} {
  const tower = new THREE.Group();
  tower.name = towerName;
  tower.position.set(x, 0, z);

  // Orient tower to face the center pitch (0, 0, 0)
  const yaw = Math.atan2(-x, -z);
  tower.rotation.y = yaw;

  const h = STADIUM_DIMS.floodlightHeight;

  // Tapered main pylon shaft
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 2.55, h, 10), steelMat);
  shaft.position.y = h * 0.5;
  shaft.castShadow = true;
  shaft.receiveShadow = true;
  tower.add(shaft);

  // Concrete plinth base
  const base = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 4.0, 2.6, 12), darkMat);
  base.position.y = 1.3;
  base.receiveShadow = true;
  tower.add(base);

  // Upper truss head mount tilted toward center of oval
  const headPivot = new THREE.Group();
  headPivot.position.set(0, h + 1.2, 1.0);
  headPivot.rotation.x = 0.44;
  tower.add(headPivot);

  const housing = new THREE.Mesh(new THREE.BoxGeometry(16.5, 9.2, 1.6), darkMat);
  housing.castShadow = true;
  headPivot.add(housing);

  // Emissive LED lamp panel grid
  const panelMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#eef6ff'),
  });
  const bankGeo = new THREE.PlaneGeometry(15.2, 7.9);
  const bank = new THREE.Mesh(bankGeo, panelMat);
  bank.position.set(0, 0, 0.86);
  headPivot.add(bank);
  disposables.push(panelMat, bankGeo);

  // Subtle catwalk bars
  const barGeo = new THREE.BoxGeometry(17.2, 0.25, 0.4);
  for (const by of [-4.7, 0, 4.7]) {
    const bar = new THREE.Mesh(barGeo, steelMat);
    bar.position.set(0, by, 1.05);
    headPivot.add(bar);
  }
  disposables.push(barGeo);

  // Additive starburst flare halo for bloom-like brilliance
  const flareMat = new THREE.SpriteMaterial({
    map: flareTex,
    color: '#dceeff',
    transparent: true,
    opacity: 0.08,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const flare = new THREE.Sprite(flareMat);
  flare.position.set(0, h + 1.2, 3.2);
  flare.scale.set(40, 40, 1);
  tower.add(flare);
  disposables.push(flareMat);

  // Volumetric additive light cone sweeping toward the field center
  const beamLength = 122;
  const beamGeo = new THREE.ConeGeometry(34, beamLength, 20, 1, true);
  // Shift apex to origin and orient along +Z of headPivot
  beamGeo.translate(0, -beamLength * 0.5, 0);
  beamGeo.rotateX(-Math.PI / 2);
  const beamMat = new THREE.MeshBasicMaterial({
    map: beamTex,
    color: '#cde4ff',
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const beam = new THREE.Mesh(beamGeo, beamMat);
  beam.position.set(0, 0, 0.9);
  headPivot.add(beam);
  disposables.push(beamGeo, beamMat);

  // Point light positioned slightly inward from head for realistic night bowl & grass wash
  const pointLight = new THREE.PointLight('#dceaff', 0, 210, 1.55);
  pointLight.position.set(0, h - 1.5, 11.0);
  tower.add(pointLight);

  const headWorldPos = new THREE.Vector3(x, h + 1.2, z);
  return { group: tower, panelMat, flare, beam, pointLight, headWorldPos };
}

/**
 * Builds the complete 3D international cricket stadium architecture:
 * - Multi-tier oval seating bowls with concrete/seat textures & stair aisles
 * - Mid-tier fascia LED ribbon & cantilevered white PTFE stadium roofs
 * - Instanced radial steel roof trusses & structural columns
 * - Members' Pavilion & player dressing rooms with glass curtain wall
 * - Dual sight screens behind both batting ends
 * - Continuous scrolling perimeter LED advertising boards
 * - Twin giant digital scoreboards on upper-tier gantries
 * - Four towering floodlight pylons with additive volumetric cones & flares
 * - Surrounding park apron & instanced outer trees
 */
export function buildStadiumStructure(
  initialTimeOfDay: TimeOfDayPreset,
): StadiumStructureHandle {
  const group = new THREE.Group();
  group.name = 'stadium_structure';

  const disposables: Array<{ dispose(): void }> = [];

  // Shared materials
  const concreteTex = createConcreteTextures();
  const concreteMat = new THREE.MeshStandardMaterial({
    map: concreteTex.map,
    bumpMap: concreteTex.bumpMap,
    bumpScale: 0.12,
    roughness: 0.88,
    metalness: 0.04,
    emissive: new THREE.Color('#1d3352'),
    emissiveIntensity: 0.08,
    side: THREE.DoubleSide,
  });
  const outerShellMat = new THREE.MeshStandardMaterial({
    color: '#2d3b4b',
    roughness: 0.78,
    metalness: 0.14,
    side: THREE.DoubleSide,
  });
  const roofTex = createRoofTexture();
  const roofMat = new THREE.MeshStandardMaterial({
    map: roofTex,
    roughness: 0.56,
    metalness: 0.08,
    side: THREE.DoubleSide,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: '#95a5b8',
    roughness: 0.4,
    metalness: 0.65,
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: '#1b2634',
    roughness: 0.48,
    metalness: 0.55,
  });
  disposables.push(
    concreteTex.map,
    concreteTex.bumpMap,
    concreteMat,
    outerShellMat,
    roofTex,
    roofMat,
    steelMat,
    darkMetalMat,
  );

  // Arc span excluding North pavilion opening
  const startAngle = STADIUM_DIMS.pavilionAngleCenter + STADIUM_DIMS.pavilionHalfSpanRad;
  const endAngle = STADIUM_DIMS.pavilionAngleCenter + Math.PI * 2 - STADIUM_DIMS.pavilionHalfSpanRad;
  const arcSegs = 80;

  // 1. Perimeter LED Advertising Boards ringing the oval
  const adTex = createAdvertisingBoardTexture();
  const adGeo = createArcLoftGeometry(
    STADIUM_DIMS.perimeterWallRadiusX,
    STADIUM_DIMS.perimeterWallRadiusZ,
    0.05,
    STADIUM_DIMS.perimeterWallRadiusX + 0.25,
    STADIUM_DIMS.perimeterWallRadiusZ + 0.25,
    1.18,
    96,
    0,
    Math.PI * 2,
    1,
  );
  const adMat = new THREE.MeshStandardMaterial({
    map: adTex,
    emissive: new THREE.Color('#ffffff'),
    emissiveMap: adTex,
    emissiveIntensity: 0.42,
    roughness: 0.35,
    metalness: 0.1,
    side: THREE.DoubleSide,
  });
  const adBoards = new THREE.Mesh(adGeo, adMat);
  adBoards.name = 'perimeter_led_boards';
  group.add(adBoards);
  disposables.push(adTex, adGeo, adMat);

  // 2. Lower Tier Seating Bowl
  const lowerBowlGeo = createArcLoftGeometry(
    STADIUM_DIMS.lowerTierInnerX,
    STADIUM_DIMS.lowerTierInnerZ,
    STADIUM_DIMS.lowerTierBaseY,
    STADIUM_DIMS.lowerTierOuterX,
    STADIUM_DIMS.lowerTierOuterZ,
    STADIUM_DIMS.lowerTierTopY,
    arcSegs,
    startAngle,
    endAngle,
    1,
  );
  const lowerBowl = new THREE.Mesh(lowerBowlGeo, concreteMat);
  lowerBowl.name = 'lower_tier_bowl';
  lowerBowl.receiveShadow = true;
  lowerBowl.castShadow = true;
  group.add(lowerBowl);
  disposables.push(lowerBowlGeo);

  // Front concrete retaining wall under lower tier
  const frontWallGeo = createArcLoftGeometry(
    STADIUM_DIMS.lowerTierInnerX - 0.1,
    STADIUM_DIMS.lowerTierInnerZ - 0.1,
    0,
    STADIUM_DIMS.lowerTierInnerX,
    STADIUM_DIMS.lowerTierInnerZ,
    STADIUM_DIMS.lowerTierBaseY + 0.35,
    arcSegs,
    startAngle,
    endAngle,
    1,
  );
  const frontWall = new THREE.Mesh(frontWallGeo, outerShellMat);
  group.add(frontWall);
  disposables.push(frontWallGeo);

  // Mid-tier hospitality fascia / glowing LED ribbon separating tiers
  const ribbonTex = createAdvertisingBoardTexture();
  const ribbonGeo = createArcLoftGeometry(
    STADIUM_DIMS.upperTierInnerX - 0.6,
    STADIUM_DIMS.upperTierInnerZ - 0.6,
    STADIUM_DIMS.lowerTierTopY + 0.05,
    STADIUM_DIMS.upperTierInnerX - 0.6,
    STADIUM_DIMS.upperTierInnerZ - 0.6,
    STADIUM_DIMS.upperTierBaseY + 0.05,
    arcSegs,
    startAngle,
    endAngle,
    1,
  );
  const ribbonMat = new THREE.MeshStandardMaterial({
    map: ribbonTex,
    emissive: new THREE.Color('#ffffff'),
    emissiveMap: ribbonTex,
    emissiveIntensity: 0.45,
    roughness: 0.3,
    side: THREE.DoubleSide,
  });
  const midRibbon = new THREE.Mesh(ribbonGeo, ribbonMat);
  midRibbon.name = 'mid_tier_led_ribbon';
  group.add(midRibbon);
  disposables.push(ribbonTex, ribbonGeo, ribbonMat);

  // Concourse deck walkway
  const concourseGeo = createArcLoftGeometry(
    STADIUM_DIMS.concourseInnerX,
    STADIUM_DIMS.concourseInnerZ,
    STADIUM_DIMS.concourseY,
    STADIUM_DIMS.concourseOuterX,
    STADIUM_DIMS.concourseOuterZ,
    STADIUM_DIMS.concourseY,
    arcSegs,
    startAngle,
    endAngle,
    1,
  );
  const concourse = new THREE.Mesh(concourseGeo, outerShellMat);
  concourse.receiveShadow = true;
  group.add(concourse);
  disposables.push(concourseGeo);

  // 3. Upper Tier Seating Bowl
  const upperBowlGeo = createArcLoftGeometry(
    STADIUM_DIMS.upperTierInnerX,
    STADIUM_DIMS.upperTierInnerZ,
    STADIUM_DIMS.upperTierBaseY,
    STADIUM_DIMS.upperTierOuterX,
    STADIUM_DIMS.upperTierOuterZ,
    STADIUM_DIMS.upperTierTopY,
    arcSegs,
    startAngle,
    endAngle,
    1,
  );
  const upperBowl = new THREE.Mesh(upperBowlGeo, concreteMat);
  upperBowl.name = 'upper_tier_bowl';
  upperBowl.receiveShadow = true;
  upperBowl.castShadow = true;
  group.add(upperBowl);
  disposables.push(upperBowlGeo);

  // 4. Exterior Stadium Shell Wall (grounds the stadium from Overview angles)
  const outerFacadeGeo = createArcLoftGeometry(
    STADIUM_DIMS.upperTierOuterX + 0.4,
    STADIUM_DIMS.upperTierOuterZ + 0.4,
    0,
    STADIUM_DIMS.upperTierOuterX + 0.4,
    STADIUM_DIMS.upperTierOuterZ + 0.4,
    STADIUM_DIMS.upperTierTopY + 1.8,
    arcSegs,
    startAngle,
    endAngle,
    1,
  );
  const outerFacade = new THREE.Mesh(outerFacadeGeo, outerShellMat);
  outerFacade.name = 'exterior_facade';
  outerFacade.castShadow = true;
  outerFacade.receiveShadow = true;
  group.add(outerFacade);
  disposables.push(outerFacadeGeo);

  // Illuminated subtle vertical architectural ribs around exterior facade (instanced!)
  const ribCount = 38;
  const ribGeo = new THREE.BoxGeometry(0.9, STADIUM_DIMS.upperTierTopY + 2.5, 1.8);
  const ribInstanced = new THREE.InstancedMesh(ribGeo, steelMat, ribCount);
  ribInstanced.name = 'exterior_steel_columns';
  ribInstanced.castShadow = true;
  const dummy = new THREE.Object3D();
  for (let i = 0; i < ribCount; i++) {
    const t = i / (ribCount - 1);
    const a = startAngle + (endAngle - startAngle) * t;
    const x = Math.cos(a) * (STADIUM_DIMS.upperTierOuterX + 0.9);
    const z = Math.sin(a) * (STADIUM_DIMS.upperTierOuterZ + 0.9);
    dummy.position.set(x, (STADIUM_DIMS.upperTierTopY + 2.5) * 0.5, z);
    dummy.rotation.set(0, Math.atan2(-x, -z), 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    ribInstanced.setMatrixAt(i, dummy.matrix);
  }
  ribInstanced.instanceMatrix.needsUpdate = true;
  group.add(ribInstanced);
  disposables.push(ribGeo);

  // 5. Sweeping Cantilevered Stadium Roof Canopy
  const roofGeo = createArcLoftGeometry(
    STADIUM_DIMS.roofInnerX,
    STADIUM_DIMS.roofInnerZ,
    STADIUM_DIMS.roofInnerY,
    STADIUM_DIMS.roofOuterX,
    STADIUM_DIMS.roofOuterZ,
    STADIUM_DIMS.roofOuterY,
    arcSegs,
    startAngle,
    endAngle,
    1,
  );
  const roof = new THREE.Mesh(roofGeo, roofMat);
  roof.name = 'stadium_roof_canopy';
  roof.castShadow = true;
  roof.receiveShadow = true;
  group.add(roof);
  disposables.push(roofGeo);

  // Instanced radial roof cantilever trusses underneath canopy
  const trussCount = 34;
  const trussGeo = new THREE.BoxGeometry(0.48, 0.85, 34.5);
  const trussInstanced = new THREE.InstancedMesh(trussGeo, steelMat, trussCount);
  trussInstanced.name = 'roof_radial_trusses';
  for (let i = 0; i < trussCount; i++) {
    const t = i / (trussCount - 1);
    const a = startAngle + (endAngle - startAngle) * t;
    const midRX = (STADIUM_DIMS.roofInnerX + STADIUM_DIMS.roofOuterX) * 0.5;
    const midRZ = (STADIUM_DIMS.roofInnerZ + STADIUM_DIMS.roofOuterZ) * 0.5;
    const x = Math.cos(a) * midRX;
    const z = Math.sin(a) * midRZ;
    dummy.rotation.order = 'YXZ';
    dummy.position.set(x, (STADIUM_DIMS.roofInnerY + STADIUM_DIMS.roofOuterY) * 0.5 - 0.55, z);
    dummy.rotation.set(-0.08, Math.atan2(-x, -z), 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    trussInstanced.setMatrixAt(i, dummy.matrix);
  }
  trussInstanced.instanceMatrix.needsUpdate = true;
  group.add(trussInstanced);
  disposables.push(trussGeo);

  // Subtle glowing under-roof LED ring strip (illuminates upper seating dramatically at night!)
  const ringLightMat = new THREE.MeshBasicMaterial({
    color: '#dceeff',
    transparent: true,
    opacity: 0.15,
  });
  const roofGlowGeo = createArcLoftGeometry(
    STADIUM_DIMS.roofInnerX + 1.0,
    STADIUM_DIMS.roofInnerZ + 1.0,
    STADIUM_DIMS.roofInnerY - 0.25,
    STADIUM_DIMS.roofInnerX + 2.1,
    STADIUM_DIMS.roofInnerZ + 2.1,
    STADIUM_DIMS.roofInnerY - 0.35,
    arcSegs,
    startAngle,
    endAngle,
    1,
  );
  const roofGlow = new THREE.Mesh(roofGlowGeo, ringLightMat);
  roofGlow.name = 'roof_lighting_ring';
  group.add(roofGlow);
  disposables.push(roofGlowGeo, ringLightMat);

  // 6. Members' Pavilion & Player Dressing-Room Building (North end)
  const glassTex = createPavilionGlassTextures();
  const {
    group: pavilion,
    glassMaterial: pavilionGlassMat,
    waterNormalMap,
    planarReflector,
  } = createPavilion(
    glassTex.map,
    glassTex.emissiveMap,
    concreteMat,
    steelMat,
    disposables,
  );
  group.add(pavilion);
  disposables.push(glassTex.map, glassTex.emissiveMap);

  // 7. Dual Sight Screens behind both batting ends
  const sightTex = createSightScreenTexture();
  const northSight = createSightScreen(sightTex, steelMat, -STADIUM_DIMS.fieldRadiusZ + 1.2, 1);
  const southSight = createSightScreen(sightTex, steelMat, STADIUM_DIMS.fieldRadiusZ - 1.2, -1);
  group.add(northSight, southSight);
  disposables.push(sightTex);

  // 8. Twin Giant Digital Scoreboards mounted cleanly on upper wings
  const scoreboardData = createScoreboardTexture(initialTimeOfDay);
  const scoreboardMat = new THREE.MeshStandardMaterial({
    map: scoreboardData.texture,
    emissive: new THREE.Color('#ffffff'),
    emissiveMap: scoreboardData.texture,
    emissiveIntensity: 0.55,
    roughness: 0.3,
    metalness: 0.15,
  });
  disposables.push(scoreboardData.texture, scoreboardMat);

  const boardPositions: Array<[number, number, number]> = [
    [-64, 24.5, 62],
    [54, 22.8, -68],
  ];
  boardPositions.forEach(([bx, by, bz], idx) => {
    const sbGroup = new THREE.Group();
    sbGroup.name = `stadium_scoreboard_${idx + 1}`;
    sbGroup.position.set(bx, by, bz);
    sbGroup.lookAt(0, 8, 0);

    const frame = new THREE.Mesh(new THREE.BoxGeometry(25.2, 13.0, 1.4), darkMetalMat);
    sbGroup.add(frame);

    const screen = new THREE.Mesh(new THREE.PlaneGeometry(23.6, 11.4), scoreboardMat);
    screen.position.z = 0.78;
    sbGroup.add(screen);

    // Gantry support legs
    for (const lx of [-8.5, 8.5]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.9, 10, 0.9), steelMat);
      leg.position.set(lx, -8.5, -0.4);
      sbGroup.add(leg);
    }
    group.add(sbGroup);
  });

  // 9. Four Iconic Floodlight Pylons with Volumetric Beams & Flares
  const flareTex = createFloodlightFlareTexture();
  const beamTex = createVolumetricBeamTexture();
  disposables.push(flareTex, beamTex);

  const towerAngles = [
    Math.PI * 0.25, // SE
    Math.PI * 0.75, // SW
    -Math.PI * 0.22, // NE (just outside pavilion wing)
    -Math.PI * 0.78, // NW (just outside pavilion wing)
  ];

  const floodlights: FloodlightVisuals = {
    panelMaterials: [],
    flareSprites: [],
    beamMeshes: [],
    pointLights: [],
    headPositions: [],
  };

  towerAngles.forEach((a, i) => {
    const tx = Math.cos(a) * STADIUM_DIMS.floodlightRadiusX;
    const tz = Math.sin(a) * STADIUM_DIMS.floodlightRadiusZ;
    const tower = createFloodlightTower(
      tx,
      tz,
      `floodlight_tower_${i + 1}`,
      steelMat,
      darkMetalMat,
      flareTex,
      beamTex,
      disposables,
    );
    group.add(tower.group);
    floodlights.panelMaterials.push(tower.panelMat);
    floodlights.flareSprites.push(tower.flare);
    floodlights.beamMeshes.push(tower.beam);
    floodlights.pointLights.push(tower.pointLight);
    floodlights.headPositions.push(tower.headWorldPos);
  });

  // 10. Instanced recursive fractal trees with alpha-cut foliage cards
  const fractalTrees = buildFractalTrees();
  group.add(fractalTrees.group);

  let boardScrollEnabled = true;
  let volumetricsEnabled = true;
  let lastBeamOpacity = 0;
  let currentPreset: TimeOfDayPreset = initialTimeOfDay;
  let lastScore: ScoreboardDisplayData | undefined;

  return {
    group,
    floodlights,
    setBoardScrollEnabled(enabled: boolean): void {
      boardScrollEnabled = enabled;
    },
    setVolumetricsEnabled(enabled: boolean): void {
      volumetricsEnabled = enabled;
      for (const beam of floodlights.beamMeshes) {
        beam.visible = enabled && lastBeamOpacity > 0.005;
      }
    },
    setPlanarReflectionActive(active: boolean): void {
      planarReflector.visible = active;
    },
    setTimeOfDayVisuals(preset: TimeOfDayPreset): void {
      currentPreset = preset;
      drawScoreboardCanvas(scoreboardData.canvas, preset, lastScore);
      scoreboardData.texture.needsUpdate = true;
    },
    updateScoreboard(score: ScoreboardDisplayData): void {
      lastScore = score;
      drawScoreboardCanvas(scoreboardData.canvas, currentPreset, score);
      scoreboardData.texture.needsUpdate = true;
    },
    applyLightingScalars(params): void {
      lastBeamOpacity = params.floodlightBeamOpacity;
      // Lamp emissive panel tint shifts from soft grey-white (day) to blazing cool-white (night)
      const lampVal = 0.35 + params.floodlightsActive * 0.65;
      for (const mat of floodlights.panelMaterials) {
        mat.color.setRGB(lampVal * 0.94, lampVal * 0.98, lampVal * 1.0);
      }
      for (const flare of floodlights.flareSprites) {
        const sm = flare.material as THREE.SpriteMaterial;
        sm.opacity = params.floodlightFlareOpacity;
        const size = 24 + params.floodlightsActive * 28;
        flare.scale.set(size, size, 1);
      }
      for (const beam of floodlights.beamMeshes) {
        const bm = beam.material as THREE.MeshBasicMaterial;
        bm.opacity = params.floodlightBeamOpacity;
        beam.visible = volumetricsEnabled && params.floodlightBeamOpacity > 0.005;
      }
      for (const pt of floodlights.pointLights) {
        pt.intensity = params.floodlightLightIntensity;
      }
      pavilionGlassMat.emissiveIntensity = params.pavilionEmissiveIntensity;
      concreteMat.emissiveIntensity = params.seatingGlowIntensity * 0.34;
      ringLightMat.opacity = 0.08 + params.seatingGlowIntensity * 0.72;
      scoreboardMat.emissiveIntensity = params.scoreboardEmissiveIntensity;
      adMat.emissiveIntensity = params.adBoardEmissiveIntensity;
      ribbonMat.emissiveIntensity = params.adBoardEmissiveIntensity * 0.92;
    },
    update(elapsedSeconds: number, dt: number): void {
      if (boardScrollEnabled) {
        adTex.offset.x = (adTex.offset.x + dt * 0.025) % 1;
        ribbonTex.offset.x = (ribbonTex.offset.x - dt * 0.015 + 1) % 1;
      }
      // Animated flow-map ripple drift across pavilion pool water normal map
      waterNormalMap.offset.x = (elapsedSeconds * 0.035) % 1;
      waterNormalMap.offset.y = (elapsedSeconds * 0.022 + Math.sin(elapsedSeconds * 0.3) * 0.04) % 1;
    },
    dispose(): void {
      fractalTrees.dispose();
      planarReflector.dispose();
      const disposedSet = new Set<{ dispose(): void }>();
      group.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj.geometry && !disposedSet.has(obj.geometry)) {
          disposedSet.add(obj.geometry);
          obj.geometry.dispose();
        }
      });
      for (const item of disposables) {
        if (!disposedSet.has(item)) {
          disposedSet.add(item);
          item.dispose();
        }
      }
    },
  };
}
