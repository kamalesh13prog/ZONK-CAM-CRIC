import * as THREE from 'three';
import {
  createBatGripTextures,
  createWillowBladeTextures,
  type BatTextureSet,
} from '@/graphics/cricketBatTextures';

export interface CricketBatHandle {
  group: THREE.Group;
  dispose(): void;
}

/**
 * Evaluates a regulation English willow bat cross-section at height fraction t (0=toe, 1=shoulder).
 * Produces:
 *  - Gently crowned hitting face (+Z)
 *  - Rounded pro-grade edges
 *  - Crisp central back spine peaking at the sweet spot (-Z) with a sharp V-splice near the collar
 *  - Rounded semi-elliptical toe contour
 */
function buildWillowBladeGeometry(): THREE.BufferGeometry {
  const height = 0.562; // 56.2 cm blade (Short Handle pro size)
  const baseHalfWidth = 0.054; // 10.8 cm MCC max width
  const segY = 56;
  const segRing = 48;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const getCrossSection = (
    t: number,
    s: number,
  ): { x: number; z: number } => {
    // Toe rounding contour (smoothly curves in bottom 9%)
    let widthScale = 1.0;
    if (t < 0.09) {
      const u = t / 0.09;
      widthScale = 0.42 + 0.58 * Math.sqrt(Math.max(0, 1 - (1 - u) * (1 - u)));
    } else if (t > 0.94) {
      // Gentle shoulder chamfer
      const u = (t - 0.94) / 0.06;
      widthScale = 1.0 - 0.07 * u * u;
    }

    const hw = baseHalfWidth * widthScale;

    // Thickness profile (edge & spine peak) along blade height
    let edgeDepth = 0.019; // half-edge -> ~38mm full edges at sweet spot
    let spineExtra = 0.025; // extra back peak -> ~63mm full spine depth

    if (t < 0.14) {
      const u = t / 0.14;
      const curve = 0.46 + 0.54 * Math.sin(u * Math.PI * 0.5);
      edgeDepth *= curve;
      spineExtra *= curve * 0.85;
    } else if (t > 0.72) {
      // Crisp duck-bill taper into handle splice
      const u = (t - 0.72) / 0.28;
      edgeDepth = THREE.MathUtils.lerp(0.019, 0.013, u * u);
      spineExtra = THREE.MathUtils.lerp(0.025, 0.011, u * 0.85);
    }

    // Sweet-spot swell around t = 0.34
    const swell = Math.exp(-(((t - 0.34) / 0.26) ** 2)) * 0.005;
    spineExtra += swell;

    // Splice V-ridge sharpening near top shoulders (t > 0.68) matching the reference photo
    const spliceSharpness = t > 0.68 ? THREE.MathUtils.clamp((t - 0.68) / 0.26, 0, 1) : 0;

    // Parameterize perimeter s in [0, 1):
    // 0.0 -> 0.5 : front hitting face (+Z), x from -hw -> +hw
    // 0.5 -> 1.0 : back spine face (-Z), x from +hw -> -hw
    const isFront = s <= 0.5;
    const localU = isFront ? s * 2 : (s - 0.5) * 2; // 0..1 across width
    const nx = isFront ? -1 + 2 * localU : 1 - 2 * localU; // -1..+1
    const absX = Math.abs(nx);

    // Slight rounded corner pull-in so edges aren't razor-sharp
    const cornerRound = Math.pow(absX, 6.0);
    const x = nx * hw;

    if (isFront) {
      // Gently crowned hitting face (+Z)
      const crown = (1 - absX * absX) * 0.0042;
      const edgeFront = edgeDepth * (0.94 - cornerRound * 0.28);
      return { x, z: edgeFront + crown };
    } else {
      // Back spine face (-Z) with crisp central bevel ridge
      // Blend from wide soft pro-ridge (mid/low) to crisp narrow V-ridge (top splice)
      const ridgePow = THREE.MathUtils.lerp(1.22, 0.68, spliceSharpness);
      const ridgeProfile = Math.pow(Math.max(0, 1 - absX), ridgePow);
      const shoulderPinch = spliceSharpness > 0 ? Math.pow(Math.max(0, 1 - absX * 2.2), 2) * 0.006 * spliceSharpness : 0;
      const edgeBack = -edgeDepth * (0.94 - cornerRound * 0.28);
      const z = edgeBack - ridgeProfile * spineExtra - shoulderPinch;
      return { x, z };
    }
  };

  for (let iy = 0; iy <= segY; iy++) {
    const t = iy / segY;
    const y = t * height;
    for (let ir = 0; ir <= segRing; ir++) {
      const s = (ir % segRing) / segRing;
      const { x, z } = getCrossSection(t, s);
      positions.push(x, y, z);

      // Continuous wrap UV mapping: front face uses [0..0.5], back face uses [0.5..1.0]
      // Wait — mirror back face onto [0..1] across width so vertical grain & V-splice center cleanly!
      const u = s <= 0.5 ? s * 2 : 1 - (s - 0.5) * 2;
      uvs.push(u, t);
    }
  }

  const stride = segRing + 1;
  for (let iy = 0; iy < segY; iy++) {
    for (let ir = 0; ir < segRing; ir++) {
      const a = iy * stride + ir;
      const b = a + 1;
      const c = (iy + 1) * stride + ir;
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  // Bottom toe cap
  const toeCenterIdx = positions.length / 3;
  positions.push(0, -0.005, 0);
  uvs.push(0.5, 0.0);
  for (let ir = 0; ir < segRing; ir++) {
    indices.push(toeCenterIdx, ir, ir + 1);
  }

  // Top shoulder cap
  const topCenterIdx = positions.length / 3;
  const topBase = segY * stride;
  positions.push(0, height + 0.004, -0.002);
  uvs.push(0.5, 1.0);
  for (let ir = 0; ir < segRing; ir++) {
    indices.push(topCenterIdx, topBase + ir + 1, topBase + ir);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('uv1', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds the seamless white flared handle collar, oval rubber grip shaft,
 * and rolled top knob cap matching the reference photo silhouette.
 */
function buildHandleAndGripGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    // Flared rubber collar meeting the willow shoulders smoothly (y = 0.556 -> 0.596)
    new THREE.Vector2(0.036, 0.556),
    new THREE.Vector2(0.034, 0.562),
    new THREE.Vector2(0.026, 0.569),
    new THREE.Vector2(0.0205, 0.578),
    new THREE.Vector2(0.0176, 0.588),
    new THREE.Vector2(0.0166, 0.602),
    // Slight ergonomic handle shaft
    new THREE.Vector2(0.0162, 0.72),
    new THREE.Vector2(0.0166, 0.838),
    // Rolled top grip lip & cap (y = 0.840 -> 0.865)
    new THREE.Vector2(0.0182, 0.846),
    new THREE.Vector2(0.0190, 0.854),
    new THREE.Vector2(0.0176, 0.861),
    new THREE.Vector2(0.0110, 0.865),
    new THREE.Vector2(0.0, 0.866),
  ];

  const geo = new THREE.LatheGeometry(pts, 36);
  // Subtle authentic oval squash (slightly deeper front-to-back along Z)
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y > 0.57) {
      pos.setZ(i, pos.getZ(i) * 0.9);
      pos.setX(i, pos.getX(i) * 1.06);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a high-detail 3D English willow cricket bat matching MCC regulation proportions
 * (total height ~0.866m, width 0.108m, spine ~0.064m) with procedural PBR willow & grip maps.
 */
export function createCricketBatMesh(targetHeightMeters = 0.866): CricketBatHandle {
  const group = new THREE.Group();
  group.name = 'english_willow_cricket_bat';

  const willowTex: BatTextureSet = createWillowBladeTextures();
  const gripTex: BatTextureSet = createBatGripTextures();

  const bladeGeo = buildWillowBladeGeometry();
  const bladeMat = new THREE.MeshPhysicalMaterial({
    map: willowTex.map,
    normalMap: willowTex.normalMap,
    normalScale: new THREE.Vector2(0.7, 0.7),
    bumpMap: willowTex.bumpMap,
    bumpScale: 0.0025,
    displacementMap: willowTex.displacementMap,
    displacementScale: 0.0018,
    displacementBias: -0.0009,
    aoMap: willowTex.aoMap,
    aoMapIntensity: 0.65,
    roughnessMap: willowTex.roughnessMap,
    roughness: 1.0,
    metalness: 0.0,
    clearcoat: 0.28,
    clearcoatRoughness: 0.42,
    reflectivity: 0.48,
    sheen: 0.26,
    sheenRoughness: 0.65,
    sheenColor: new THREE.Color('#fff2d2'),
  });

  const bladeMesh = new THREE.Mesh(bladeGeo, bladeMat);
  bladeMesh.name = 'bat_willow_blade';
  bladeMesh.castShadow = true;
  bladeMesh.receiveShadow = true;
  group.add(bladeMesh);

  const gripGeo = buildHandleAndGripGeometry();
  if (gripGeo.attributes.uv && !gripGeo.attributes.uv1) {
    gripGeo.setAttribute('uv1', gripGeo.attributes.uv.clone());
  }
  const gripMat = new THREE.MeshPhysicalMaterial({
    map: gripTex.map,
    normalMap: gripTex.normalMap,
    normalScale: new THREE.Vector2(1.05, 1.05),
    bumpMap: gripTex.bumpMap,
    bumpScale: 0.0018,
    displacementMap: gripTex.displacementMap,
    displacementScale: 0.0014,
    displacementBias: -0.0007,
    aoMap: gripTex.aoMap,
    aoMapIntensity: 0.55,
    roughnessMap: gripTex.roughnessMap,
    roughness: 1.0,
    metalness: 0.0,
    sheen: 0.14,
    sheenRoughness: 0.85,
    sheenColor: new THREE.Color('#ffffff'),
  });

  const gripMesh = new THREE.Mesh(gripGeo, gripMat);
  gripMesh.name = 'bat_white_rubber_grip';
  gripMesh.castShadow = true;
  gripMesh.receiveShadow = true;
  group.add(gripMesh);

  const scale = targetHeightMeters / 0.866;
  group.scale.setScalar(scale);

  return {
    group,
    dispose(): void {
      bladeGeo.dispose();
      bladeMat.dispose();
      gripGeo.dispose();
      gripMat.dispose();
      willowTex.dispose();
      gripTex.dispose();
    },
  };
}
