import * as THREE from 'three';
import {
  createCricketBallTextures,
  type CricketBallTextureSet,
  type CricketBallVariant,
} from '@/graphics/cricketBallTextures';

export interface CricketBallHandle {
  group: THREE.Group;
  setVariant(variant: CricketBallVariant): void;
  dispose(): void;
}

/**
 * Builds a high-detail physical leather cricket ball with:
 *  - Physically sculpted raised seam collar ridge around the equator
 *  - Displacement mapping + bump mapping + normal mapping + ambient occlusion (uv1)
 *  - `MeshPhysicalMaterial` glossy clearcoat varnish + subtle subsurface sheen
 *  - 6-row braided primary seam + perpendicular quarter-seam join
 */
export function createCricketBallMesh(
  radius = 0.0365, // regulation 7.1–7.3 cm diameter
  initialVariant: CricketBallVariant = 'red',
  segments = 64,
): CricketBallHandle {
  const group = new THREE.Group();
  group.name = `realistic_cricket_ball_${initialVariant}`;

  const geo = new THREE.SphereGeometry(radius, segments, Math.round(segments * 0.75));
  // Subtle physical sculpted seam ridge around equator so silhouette reads real even in rim light!
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const lat = Math.abs(Math.asin(Math.max(-1, Math.min(1, y / radius))));
    let bump = 0;
    if (lat < 0.28) {
      const ridge = Math.exp(-(((lat - 0.145) / 0.08) ** 2)) * 0.04;
      const centerDip = Math.exp(-((lat / 0.035) ** 2)) * -0.014;
      bump = (ridge + centerDip) * radius;
    }
    const len = Math.hypot(x, y, z) || 1;
    const scale = (len + bump) / len;
    pos.setXYZ(i, x * scale, y * scale, z * scale);
  }
  geo.computeVertexNormals();

  // Duplicate UVs onto uv1 for Three.js aoMap support
  if (geo.attributes.uv && !geo.attributes.uv1) {
    geo.setAttribute('uv1', geo.attributes.uv.clone());
  }

  let currentTex: CricketBallTextureSet = createCricketBallTextures(initialVariant);

  const mat = new THREE.MeshPhysicalMaterial({
    map: currentTex.map,
    normalMap: currentTex.normalMap,
    normalScale: new THREE.Vector2(1.45, 1.45),
    bumpMap: currentTex.bumpMap,
    bumpScale: radius * 0.025,
    displacementMap: currentTex.displacementMap,
    displacementScale: radius * 0.032,
    displacementBias: -radius * 0.015,
    aoMap: currentTex.aoMap,
    aoMapIntensity: 0.75,
    roughnessMap: currentTex.roughnessMap,
    roughness: 1.0,
    metalness: 0.04,
    clearcoat: 0.92,
    clearcoatRoughness: initialVariant === 'white' ? 0.2 : 0.17,
    reflectivity: 0.92,
    sheen: 0.22,
    sheenRoughness: 0.55,
    sheenColor: new THREE.Color(initialVariant === 'white' ? '#f8f8f0' : '#ffb8a8'),
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.rotation.set(0.55, 0.35, -0.45);
  group.add(mesh);

  return {
    group,
    setVariant(variant: CricketBallVariant): void {
      const old = currentTex;
      currentTex = createCricketBallTextures(variant);
      group.name = `realistic_cricket_ball_${variant}`;
      mat.map = currentTex.map;
      mat.normalMap = currentTex.normalMap;
      mat.bumpMap = currentTex.bumpMap;
      mat.displacementMap = currentTex.displacementMap;
      mat.aoMap = currentTex.aoMap;
      mat.roughnessMap = currentTex.roughnessMap;
      mat.clearcoatRoughness = variant === 'white' ? 0.2 : 0.17;
      mat.sheenColor.set(variant === 'white' ? '#f8f8f0' : '#ffb8a8');
      mat.needsUpdate = true;
      old.dispose();
    },
    dispose(): void {
      geo.dispose();
      mat.dispose();
      currentTex.dispose();
    },
  };
}
