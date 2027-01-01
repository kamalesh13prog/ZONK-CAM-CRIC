import * as THREE from 'three';
import {
  createGrassTuftTexture,
  createOutfieldTextures,
  createPitchTextures,
  createSeededRandom,
} from '@/graphics/proceduralTextures';
import { STADIUM_DIMS, ellipsePoint } from './constants';

export interface FieldHandle {
  group: THREE.Group;
  setGrassTuftCount(count: number): void;
  triggerStumpsShatter(): void;
  resetStumps(): void;
  update(elapsedSeconds: number): void;
  dispose(): void;
}

function createOvalGeometry(radiusX: number, radiusZ: number, segments = 96): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    const x = Math.cos(a) * radiusX;
    const y = Math.sin(a) * radiusZ;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  const geo = new THREE.ShapeGeometry(shape, 1);

  // Normalize UVs smoothly across [0, 1] for crisp mown stripe mapping
  const pos = geo.attributes.position;
  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    uvs[i * 2] = x / (radiusX * 2) + 0.5;
    uvs[i * 2 + 1] = y / (radiusZ * 2) + 0.5;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('uv1', new THREE.BufferAttribute(uvs.slice(), 2));
  geo.rotateX(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function createEllipticalTube(
  radiusX: number,
  radiusZ: number,
  tubeRadius: number,
  y: number,
  tubularSegments = 128,
): THREE.TubeGeometry {
  const points: THREE.Vector3[] = [];
  for (let i = 0; i < tubularSegments; i++) {
    const a = (i / tubularSegments) * Math.PI * 2;
    const [x, py, z] = ellipsePoint(a, radiusX, radiusZ, y);
    points.push(new THREE.Vector3(x, py, z));
  }
  const curve = new THREE.CatmullRomCurve3(points, true);
  return new THREE.TubeGeometry(curve, tubularSegments, tubeRadius, 8, true);
}

function createStumpSet(
  woodMaterial: THREE.MeshStandardMaterial,
  name: string,
  zPos: number,
): THREE.Group {
  const group = new THREE.Group();
  group.name = name;
  group.position.set(0, 0, zPos);

  const stumpGeo = new THREE.CylinderGeometry(0.019, 0.02, STADIUM_DIMS.stumpHeight, 12);
  for (let i = -1; i <= 1; i++) {
    const stump = new THREE.Mesh(stumpGeo, woodMaterial);
    stump.position.set(i * STADIUM_DIMS.stumpSpacing, STADIUM_DIMS.stumpHeight * 0.5, 0);
    stump.castShadow = true;
    stump.receiveShadow = true;
    group.add(stump);
  }

  const bailGeo = new THREE.CylinderGeometry(
    0.012,
    0.012,
    STADIUM_DIMS.stumpSpacing * 0.96,
    10,
  );
  bailGeo.rotateZ(Math.PI / 2);
  for (const offset of [-0.5, 0.5]) {
    const bail = new THREE.Mesh(bailGeo, woodMaterial);
    bail.position.set(offset * STADIUM_DIMS.stumpSpacing, STADIUM_DIMS.stumpHeight + 0.012, 0);
    bail.castShadow = true;
    group.add(bail);
  }

  return group;
}

/**
 * Builds the oval international cricket field, mown grass PBR surface,
 * central cricket square, displaced 22-yard pitch, creases, stumps,
 * boundary cushion rope, 30-yard circle markers, and instanced grass tufts.
 */
export function buildCricketField(initialGrassTufts: number): FieldHandle {
  const group = new THREE.Group();
  group.name = 'cricket_field';

  const disposables: Array<{ dispose(): void }> = [];

  // 1. Outer turf surround / track apron beneath stadium bowl
  const apronGeo = createOvalGeometry(STADIUM_DIMS.apronRadiusX, STADIUM_DIMS.apronRadiusZ, 72);
  const apronMat = new THREE.MeshStandardMaterial({
    color: '#28362a',
    roughness: 0.95,
    metalness: 0.0,
  });
  const apron = new THREE.Mesh(apronGeo, apronMat);
  apron.name = 'ground_apron';
  apron.position.y = -0.1;
  apron.receiveShadow = true;
  group.add(apron);
  disposables.push(apronGeo, apronMat);

  // 2. Hard perimeter warning track ring (between boundary cushion & LED boards)
  const trackGeo = createOvalGeometry(
    STADIUM_DIMS.lowerTierInnerX + 0.8,
    STADIUM_DIMS.lowerTierInnerZ + 0.8,
    96,
  );
  const trackMat = new THREE.MeshStandardMaterial({
    color: '#243c2c',
    roughness: 0.94,
    metalness: 0.02,
  });
  const track = new THREE.Mesh(trackGeo, trackMat);
  track.name = 'perimeter_track';
  track.position.y = -0.04;
  track.receiveShadow = true;
  group.add(track);
  disposables.push(trackGeo, trackMat);

  // 3. Primary oval playing field with procedural PBR grass maps
  const outfieldTex = createOutfieldTextures();
  const outfieldGeo = createOvalGeometry(STADIUM_DIMS.fieldRadiusX, STADIUM_DIMS.fieldRadiusZ, 112);
  const outfieldMat = new THREE.MeshStandardMaterial({
    map: outfieldTex.map,
    bumpMap: outfieldTex.bumpMap,
    bumpScale: 0.08,
    roughnessMap: outfieldTex.roughnessMap,
    roughness: 0.92,
    metalness: 0.0,
    aoMap: outfieldTex.aoMap,
    aoMapIntensity: 0.65,
  });
  const outfield = new THREE.Mesh(outfieldGeo, outfieldMat);
  outfield.name = 'oval_outfield';
  outfield.receiveShadow = true;
  group.add(outfield);
  disposables.push(
    outfieldTex.map,
    outfieldTex.bumpMap,
    outfieldTex.roughnessMap,
    outfieldTex.aoMap,
    outfieldGeo,
    outfieldMat,
  );

  // 4. Closely-mown central cricket square block
  const squareGeo = new THREE.PlaneGeometry(STADIUM_DIMS.squareWidth, STADIUM_DIMS.squareLength);
  squareGeo.rotateX(-Math.PI / 2);
  const squareMat = new THREE.MeshStandardMaterial({
    color: '#4e8a41',
    roughness: 0.9,
    metalness: 0.0,
  });
  const square = new THREE.Mesh(squareGeo, squareMat);
  square.name = 'cricket_square';
  square.position.y = 0.018;
  square.receiveShadow = true;
  group.add(square);
  disposables.push(squareGeo, squareMat);

  // Subtle side practice strips on the square (gives authentic international TV look)
  const practiceStripGeo = new THREE.PlaneGeometry(2.6, STADIUM_DIMS.pitchLength + 4.4);
  practiceStripGeo.rotateX(-Math.PI / 2);
  const practiceStripMat = new THREE.MeshStandardMaterial({
    color: '#959d76',
    roughness: 0.95,
    metalness: 0.0,
    transparent: true,
    opacity: 0.45,
  });
  for (const xOffset of [-5.8, -3.4, 3.4, 5.8]) {
    const strip = new THREE.Mesh(practiceStripGeo, practiceStripMat);
    strip.position.set(xOffset, 0.028, 0);
    strip.receiveShadow = true;
    group.add(strip);
  }
  disposables.push(practiceStripGeo, practiceStripMat);

  // 5. Center 22-yard cricket pitch with bump & upward-only displacement soil detail
  const pitchTex = createPitchTextures();
  const pitchGeo = new THREE.PlaneGeometry(
    STADIUM_DIMS.pitchWidth,
    STADIUM_DIMS.pitchLength + STADIUM_DIMS.pitchStripPaddingZ * 2,
    18,
    48,
  );
  pitchGeo.rotateX(-Math.PI / 2);
  const pitchMat = new THREE.MeshStandardMaterial({
    map: pitchTex.map,
    bumpMap: pitchTex.bumpMap,
    bumpScale: 0.06,
    displacementMap: pitchTex.displacementMap,
    displacementScale: 0.012,
    displacementBias: 0.0,
    roughnessMap: pitchTex.roughnessMap,
    roughness: 0.96,
    metalness: 0.0,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const pitch = new THREE.Mesh(pitchGeo, pitchMat);
  pitch.name = 'cricket_pitch';
  pitch.position.y = 0.055;
  pitch.receiveShadow = true;
  group.add(pitch);
  disposables.push(
    pitchTex.map,
    pitchTex.bumpMap,
    pitchTex.displacementMap,
    pitchTex.roughnessMap,
    pitchGeo,
    pitchMat,
  );

  // 6. Regulation wickets & bails at both ends (seated directly on raised pitch surface)
  const woodMat = new THREE.MeshStandardMaterial({
    color: '#e0be86',
    roughness: 0.48,
    metalness: 0.02,
  });
  const strikerStumps = createStumpSet(woodMat, 'striker_stumps', STADIUM_DIMS.pitchLength * 0.5);
  const bowlerStumps = createStumpSet(woodMat, 'bowler_stumps', -STADIUM_DIMS.pitchLength * 0.5);
  strikerStumps.position.y = 0.055;
  bowlerStumps.position.y = 0.055;
  group.add(strikerStumps, bowlerStumps);
  disposables.push(woodMat);

  // Subtle base wear ring under stumps
  const stumpBaseGeo = new THREE.CircleGeometry(0.28, 16);
  stumpBaseGeo.rotateX(-Math.PI / 2);
  const stumpBaseMat = new THREE.MeshBasicMaterial({
    color: '#a38960',
    transparent: true,
    opacity: 0.4,
  });
  for (const z of [STADIUM_DIMS.pitchLength * 0.5, -STADIUM_DIMS.pitchLength * 0.5]) {
    const patch = new THREE.Mesh(stumpBaseGeo, stumpBaseMat);
    patch.position.set(0, 0.068, z);
    group.add(patch);
  }
  disposables.push(stumpBaseGeo, stumpBaseMat);

  // 7. Elliptical boundary cushion rope (segmented alternating branding colours)
  const boundaryRX = STADIUM_DIMS.fieldRadiusX - STADIUM_DIMS.boundaryInset;
  const boundaryRZ = STADIUM_DIMS.fieldRadiusZ - STADIUM_DIMS.boundaryInset;
  const boundaryGeo = createEllipticalTube(boundaryRX, boundaryRZ, 0.28, 0.26, 128);
  const boundaryMat = new THREE.MeshStandardMaterial({
    color: '#e6eff8',
    roughness: 0.48,
    metalness: 0.06,
  });
  const boundaryRope = new THREE.Mesh(boundaryGeo, boundaryMat);
  boundaryRope.name = 'boundary_rope';
  boundaryRope.castShadow = true;
  boundaryRope.receiveShadow = true;
  group.add(boundaryRope);
  disposables.push(boundaryGeo, boundaryMat);

  // Painted white boundary line right beneath rope
  const innerLineGeo = createEllipticalTube(boundaryRX - 0.1, boundaryRZ - 0.1, 0.06, 0.02, 128);
  const innerLineMat = new THREE.MeshBasicMaterial({
    color: '#f2f7fc',
    transparent: true,
    opacity: 0.72,
  });
  const innerLine = new THREE.Mesh(innerLineGeo, innerLineMat);
  group.add(innerLine);
  disposables.push(innerLineGeo, innerLineMat);

  // 8. Painted original white turf logos flanking bowler's end (classic international broadcast touch)
  const logoCanvas = document.createElement('canvas');
  logoCanvas.width = 512;
  logoCanvas.height = 128;
  const lCtx = logoCanvas.getContext('2d');
  if (lCtx) {
    lCtx.clearRect(0, 0, 512, 128);
    lCtx.fillStyle = 'rgba(248, 250, 252, 0.88)';
    lCtx.font = '900 84px "Segoe UI", system-ui, sans-serif';
    lCtx.textAlign = 'center';
    lCtx.textBaseline = 'middle';
    lCtx.fillText('ZONK CAM', 256, 68);
  }
  const logoTex = new THREE.CanvasTexture(logoCanvas);
  logoTex.colorSpace = THREE.SRGBColorSpace;
  logoTex.anisotropy = 8;
  const logoGeo = new THREE.PlaneGeometry(8.5, 2.2);
  logoGeo.rotateX(-Math.PI / 2);
  const logoMat = new THREE.MeshBasicMaterial({
    map: logoTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.82,
  });
  for (const xOff of [-7.5, 7.5]) {
    const logo = new THREE.Mesh(logoGeo, logoMat);
    logo.position.set(xOff, 0.03, -24.5);
    group.add(logo);
  }
  disposables.push(logoTex, logoGeo, logoMat);

  // Subtle crease guide rings (striker & non-striker stance guides)
  const ringGeo = new THREE.RingGeometry(0.62, 0.68, 32);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({
    color: '#b8ff38',
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });
  for (const rz of [8.55, -8.55]) {
    const r = new THREE.Mesh(ringGeo, ringMat);
    r.position.set(0, 0.068, rz);
    group.add(r);
  }
  disposables.push(ringGeo, ringMat);

  // 9. 30-yard fielding restriction oval markers (instanced = 1 draw call!)
  const markerGeo = new THREE.CircleGeometry(0.22, 10);
  markerGeo.rotateX(-Math.PI / 2);
  const markerMat = new THREE.MeshBasicMaterial({
    color: '#f2f6fa',
    transparent: true,
    opacity: 0.85,
  });
  const markerCount = 52;
  const circleMarkers = new THREE.InstancedMesh(markerGeo, markerMat, markerCount);
  circleMarkers.name = 'thirty_yard_circle';
  const dummy = new THREE.Object3D();
  for (let i = 0; i < markerCount; i++) {
    const a = (i / markerCount) * Math.PI * 2;
    const x = Math.cos(a) * STADIUM_DIMS.circle30YardRadius;
    const z = Math.sin(a) * (STADIUM_DIMS.circle30YardRadius + 2.5);
    dummy.position.set(x, 0.035, z);
    dummy.scale.set(1, 1, 1);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    circleMarkers.setMatrixAt(i, dummy.matrix);
  }
  circleMarkers.instanceMatrix.needsUpdate = true;
  group.add(circleMarkers);
  disposables.push(markerGeo, markerMat);

  // 9. Instanced alpha-masked grass tufts (cross-quad blades for close-up depth)
  const grassTex = createGrassTuftTexture();
  const bladeGeoA = new THREE.PlaneGeometry(0.24, 0.12);
  bladeGeoA.translate(0, 0.055, 0);
  const bladeMat = new THREE.MeshStandardMaterial({
    map: grassTex,
    alphaTest: 0.45,
    side: THREE.DoubleSide,
    roughness: 0.9,
    metalness: 0.0,
  });

  const maxGrassTufts = 3600;
  const grassInstanced = new THREE.InstancedMesh(bladeGeoA, bladeMat, maxGrassTufts);
  grassInstanced.name = 'instanced_grass_tufts';
  grassInstanced.receiveShadow = false;
  grassInstanced.castShadow = false;

  const rand = createSeededRandom(202502);
  const color = new THREE.Color();
  for (let i = 0; i < maxGrassTufts; i++) {
    // Concentrate tufts near pitch square apron, 30-yard circle, and boundary rim
    const ringChoice = rand();
    let x = 0;
    let z = 0;
    if (ringChoice < 0.35) {
      // Near square fringe (outside pitch clay)
      const side = rand() > 0.5 ? 1 : -1;
      x = side * (2.0 + rand() * 8.5);
      z = (rand() - 0.5) * 28;
    } else if (ringChoice < 0.72) {
      // Scattered across outfield
      const a = rand() * Math.PI * 2;
      const r = 0.25 + Math.sqrt(rand()) * 0.72;
      x = Math.cos(a) * boundaryRX * r;
      z = Math.sin(a) * boundaryRZ * r;
      if (Math.abs(x) < 2.2 && Math.abs(z) < 13.5) {
        x += x >= 0 ? 3.5 : -3.5;
      }
    } else {
      // Lush boundary edge fringe
      const a = rand() * Math.PI * 2;
      const r = 0.92 + rand() * 0.09;
      x = Math.cos(a) * boundaryRX * r;
      z = Math.sin(a) * boundaryRZ * r;
    }

    const scale = 0.75 + rand() * 1.15;
    dummy.position.set(x, 0, z);
    dummy.rotation.set(0, rand() * Math.PI, (rand() - 0.5) * 0.16);
    dummy.scale.set(scale, scale * (0.7 + rand() * 0.7), scale);
    dummy.updateMatrix();
    grassInstanced.setMatrixAt(i, dummy.matrix);

    const tint = 0.8 + rand() * 0.38;
    color.setRGB(tint * 0.9, tint * 1.04, tint * 0.82);
    grassInstanced.setColorAt(i, color);
  }
  grassInstanced.instanceMatrix.needsUpdate = true;
  if (grassInstanced.instanceColor) grassInstanced.instanceColor.needsUpdate = true;
  grassInstanced.count = Math.max(0, Math.min(maxGrassTufts, initialGrassTufts));
  grassInstanced.visible = grassInstanced.count > 0;
  group.add(grassInstanced);
  disposables.push(grassTex, bladeGeoA, bladeMat);

  let stumpShatterTimer = 0;
  let stumpsScattered = false;
  const strikerStumpRest = strikerStumps.children.map((c) => ({
    obj: c,
    pos: c.position.clone(),
    rot: c.rotation.clone(),
  }));

  return {
    group,
    setGrassTuftCount(count: number): void {
      const clamped = Math.max(0, Math.min(maxGrassTufts, count));
      grassInstanced.count = clamped;
      grassInstanced.visible = clamped > 0;
    },
    triggerStumpsShatter(): void {
      stumpsScattered = true;
      stumpShatterTimer = 0.001;
    },
    resetStumps(): void {
      stumpsScattered = false;
      stumpShatterTimer = 0;
      for (const r of strikerStumpRest) {
        r.obj.position.copy(r.pos);
        r.obj.rotation.copy(r.rot);
      }
    },
    update(_elapsedSeconds: number): void {
      if (stumpsScattered && stumpShatterTimer < 1.2) {
        stumpShatterTimer += 0.016;
        const u = Math.min(1, stumpShatterTimer / 0.45);
        const ease = 1 - (1 - u) * (1 - u);
        strikerStumpRest.forEach((r, idx) => {
          if (idx < 3) {
            // 3 vertical stumps fly back and fan out
            const spread = (idx - 1) * 0.24 * ease;
            r.obj.position.set(r.pos.x + spread, r.pos.y - 0.14 * ease, r.pos.z + 0.65 * ease + idx * 0.08 * ease);
            r.obj.rotation.set(1.25 * ease, spread * 1.4, (idx - 1) * 0.45 * ease);
          } else {
            // 2 bails pop skyward and tumble back
            const dir = idx === 3 ? -1 : 1;
            const arc = Math.sin(u * Math.PI) * 0.62;
            r.obj.position.set(r.pos.x + dir * 0.55 * ease, r.pos.y + arc - 0.6 * ease * ease, r.pos.z + 0.85 * ease);
            r.obj.rotation.set(u * 5.2, dir * u * 3.8, u * 4.1);
          }
        });
      }
    },
    dispose(): void {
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
