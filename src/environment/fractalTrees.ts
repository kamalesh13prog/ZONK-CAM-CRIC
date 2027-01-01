import * as THREE from 'three';
import { createAlphaCutLeafTexture } from '@/graphics/environmentTextures';
import { createSeededRandom } from '@/graphics/proceduralTextures';
import { STADIUM_DIMS, isInsidePavilionGap } from '@/stadium/constants';

export interface FractalTreesHandle {
  group: THREE.Group;
  dispose(): void;
}

interface BranchSegment {
  start: THREE.Vector3;
  end: THREE.Vector3;
  rBottom: number;
  rTop: number;
}

function mergeGeometriesSimple(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let vertTotal = 0;
  let idxTotal = 0;
  for (const g of geos) {
    vertTotal += g.attributes.position.count;
    idxTotal += g.index ? g.index.count : g.attributes.position.count;
  }

  const pos = new Float32Array(vertTotal * 3);
  const norm = new Float32Array(vertTotal * 3);
  const uv = new Float32Array(vertTotal * 2);
  const idx = new Uint32Array(idxTotal);

  let vOff = 0;
  let iOff = 0;
  for (const g of geos) {
    pos.set(g.attributes.position.array as Float32Array, vOff * 3);
    norm.set(g.attributes.normal.array as Float32Array, vOff * 3);
    if (g.attributes.uv) {
      uv.set(g.attributes.uv.array as Float32Array, vOff * 2);
    }
    if (g.index) {
      const gIdx = g.index.array;
      for (let i = 0; i < gIdx.length; i++) idx[iOff + i] = gIdx[i] + vOff;
      iOff += gIdx.length;
    } else {
      for (let i = 0; i < g.attributes.position.count; i++) idx[iOff + i] = vOff + i;
      iOff += g.attributes.position.count;
    }
    vOff += g.attributes.position.count;
    g.dispose();
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}

/**
 * Generates a real recursive branching fractal tree prototype (bark + alpha-cut leaf cards)
 * that can be efficiently instanced and scattered around the stadium exterior in just 2 draw calls!
 */
function buildFractalTreePrototype(): {
  barkGeo: THREE.BufferGeometry;
  foliageGeo: THREE.BufferGeometry;
} {
  const rand = createSeededRandom(42424);
  const segments: BranchSegment[] = [];
  const leafCenters: THREE.Vector3[] = [];

  const growBranch = (
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    length: number,
    radius: number,
    depth: number,
  ) => {
    const end = origin.clone().addScaledVector(dir, length);
    segments.push({
      start: origin.clone(),
      end,
      rBottom: radius,
      rTop: radius * 0.68,
    });

    if (depth <= 0) {
      leafCenters.push(end.clone());
      return;
    }

    const children = depth === 3 ? 3 : 2;
    for (let i = 0; i < children; i++) {
      const yaw = (i / children) * Math.PI * 2 + (rand() - 0.5) * 0.7;
      const spread = 0.42 + rand() * 0.34;
      const childDir = dir.clone();
      const axis = new THREE.Vector3(Math.cos(yaw), 0, Math.sin(yaw)).normalize();
      childDir.applyAxisAngle(axis, spread).normalize();
      childDir.y = Math.max(0.28, childDir.y);
      childDir.normalize();

      growBranch(end, childDir, length * (0.68 + rand() * 0.14), radius * 0.66, depth - 1);
    }

    if (depth === 1) {
      leafCenters.push(end.clone());
    }
  };

  growBranch(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 1, 0), 3.6, 0.34, 3);

  // Convert branch segments into cylinder geometries
  const barkGeos: THREE.BufferGeometry[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  const q = new THREE.Quaternion();
  const m = new THREE.Matrix4();

  for (const seg of segments) {
    const delta = new THREE.Vector3().subVectors(seg.end, seg.start);
    const len = delta.length();
    const cyl = new THREE.CylinderGeometry(seg.rTop, seg.rBottom, len, 6);
    const mid = seg.start.clone().add(seg.end).multiplyScalar(0.5);
    q.setFromUnitVectors(up, delta.normalize());
    m.compose(mid, q, new THREE.Vector3(1, 1, 1));
    cyl.applyMatrix4(m);
    barkGeos.push(cyl);
  }

  // Convert terminal tips into crossed alpha-cut foliage cards
  const leafGeos: THREE.BufferGeometry[] = [];
  for (const tip of leafCenters) {
    for (let c = 0; c < 3; c++) {
      const card = new THREE.PlaneGeometry(2.8 + rand() * 1.4, 2.8 + rand() * 1.4);
      const rot = new THREE.Euler(
        (rand() - 0.5) * 0.9,
        (c / 3) * Math.PI + (rand() - 0.5) * 0.5,
        (rand() - 0.5) * 0.6,
      );
      q.setFromEuler(rot);
      const offset = tip.clone().add(
        new THREE.Vector3((rand() - 0.5) * 0.9, (rand() - 0.3) * 0.7, (rand() - 0.5) * 0.9),
      );
      m.compose(offset, q, new THREE.Vector3(1, 1, 1));
      card.applyMatrix4(m);
      leafGeos.push(card);
    }
  }

  return {
    barkGeo: mergeGeometriesSimple(barkGeos),
    foliageGeo: mergeGeometriesSimple(leafGeos),
  };
}

/**
 * Scatters ~76 instanced recursive fractal trees with alpha-cut foliage cards
 * around the stadium park apron and pavilion approach.
 */
export function buildFractalTrees(): FractalTreesHandle {
  const group = new THREE.Group();
  group.name = 'fractal_trees_park';

  const { barkGeo, foliageGeo } = buildFractalTreePrototype();
  const leafTex = createAlphaCutLeafTexture();

  const barkMat = new THREE.MeshStandardMaterial({
    color: '#4e3b28',
    roughness: 0.92,
    metalness: 0.0,
  });

  const foliageMat = new THREE.MeshPhysicalMaterial({
    color: '#ffffff',
    map: leafTex,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    roughness: 0.78,
    metalness: 0.0,
    sheen: 0.38,
    sheenRoughness: 0.68,
    sheenColor: new THREE.Color('#9ae66e'),
  });

  const maxTrees = 84;
  const barkInstanced = new THREE.InstancedMesh(barkGeo, barkMat, maxTrees);
  barkInstanced.name = 'fractal_tree_trunks';
  barkInstanced.castShadow = true;
  barkInstanced.receiveShadow = true;

  const foliageInstanced = new THREE.InstancedMesh(foliageGeo, foliageMat, maxTrees);
  foliageInstanced.name = 'fractal_tree_foliage';
  foliageInstanced.castShadow = true;
  foliageInstanced.receiveShadow = true;

  const rand = createSeededRandom(314159);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  let placed = 0;
  for (let i = 0; i < maxTrees; i++) {
    const ring = i < 62 ? 0 : 1;
    const baseAngle = ring === 0 ? (i / 62) * Math.PI * 2 : ((i - 62) / 22) * Math.PI * 2;
    const angle = baseAngle + (rand() - 0.5) * 0.08;
    // Keep front pavilion driveway clear
    if (isInsidePavilionGap(angle, ring === 0 ? 0.14 : 0.24)) continue;

    const distScale = ring === 0 ? 1.15 + rand() * 0.18 : 1.32 + rand() * 0.16;
    const x = Math.cos(angle) * STADIUM_DIMS.upperTierOuterX * distScale;
    const z = Math.sin(angle) * STADIUM_DIMS.upperTierOuterZ * distScale;
    const s = 0.88 + rand() * 0.58;

    dummy.position.set(x, -0.05, z);
    dummy.rotation.set(0, rand() * Math.PI * 2, (rand() - 0.5) * 0.06);
    dummy.scale.set(s, s * (0.9 + rand() * 0.28), s);
    dummy.updateMatrix();

    barkInstanced.setMatrixAt(placed, dummy.matrix);
    foliageInstanced.setMatrixAt(placed, dummy.matrix);

    const shade = 0.72 + rand() * 0.42;
    color.setRGB(shade * 0.78, shade * 1.0, shade * 0.72);
    foliageInstanced.setColorAt(placed, color);
    placed++;
  }

  barkInstanced.count = placed;
  foliageInstanced.count = placed;
  barkInstanced.instanceMatrix.needsUpdate = true;
  foliageInstanced.instanceMatrix.needsUpdate = true;
  if (foliageInstanced.instanceColor) foliageInstanced.instanceColor.needsUpdate = true;

  group.add(barkInstanced, foliageInstanced);

  return {
    group,
    dispose(): void {
      barkGeo.dispose();
      foliageGeo.dispose();
      leafTex.dispose();
      barkMat.dispose();
      foliageMat.dispose();
    },
  };
}
