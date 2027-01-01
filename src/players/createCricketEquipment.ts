import * as THREE from 'three';
import type { MatchFormat } from '@/core/types';
import {
  createBattingPadTextures,
  createCricketShoeTextures,
  createGloveLeatherTextures,
  createHelmetShellTextures,
  type EquipmentTextureSet,
} from '@/graphics/equipmentTextures';
import type { CanonicalBoneId } from './characterArchitecture';

export interface EquipmentPalette {
  helmetShell: string;
  accent: string;
  padBase: string;
  gloveBase: string;
  shoeAccent: string;
  strapColor: string;
}

export function getEquipmentPalette(teamRole: 'batting' | 'fielding', format: MatchFormat): EquipmentPalette {
  if (format === 'TEST') {
    return {
      helmetShell: teamRole === 'batting' ? '#0d2654' : '#3a0e19',
      accent: teamRole === 'batting' ? '#1c4fb0' : '#8b1e2e',
      padBase: '#f4f5f2',
      gloveBase: '#f6f7f5',
      shoeAccent: '#0f2f6d',
      strapColor: '#1e293b',
    };
  }
  if (teamRole === 'fielding') {
    return {
      helmetShell: '#1e2433',
      accent: '#d63e45',
      padBase: '#f2f4f7',
      gloveBase: '#f6f7f9',
      shoeAccent: '#c42b33',
      strapColor: '#1a202c',
    };
  }
  // Default India T20 / ODI limited-overs pro kit
  return {
    helmetShell: '#10244a',
    accent: '#1854c2',
    padBase: '#f3f5f8',
    gloveBase: '#f7f8fa',
    shoeAccent: '#1142a8',
    strapColor: '#111827',
  };
}

export interface AttachedEquipmentHandle {
  applyPalette(palette: EquipmentPalette): void;
  dispose(): void;
}

/** Helper to attach a group in upright human world orientation (`+X right, +Y up, +Z forward`) onto any bone. */
function mountUprightOnBone(
  bone: THREE.Bone,
  child: THREE.Object3D,
  localOffset = new THREE.Vector3(0, 0, 0),
): THREE.Group {
  bone.updateWorldMatrix(true, false);
  const wPos = new THREE.Vector3();
  const wQuat = new THREE.Quaternion();
  const wScale = new THREE.Vector3();
  bone.matrixWorld.decompose(wPos, wQuat, wScale);

  const socket = new THREE.Group();
  socket.name = `${child.name}_socket`;
  socket.position.copy(localOffset);
  socket.quaternion.copy(wQuat).invert();
  const invX = wScale.x > 0.001 ? 1 / wScale.x : 1;
  const invY = wScale.y > 0.001 ? 1 / wScale.y : 1;
  const invZ = wScale.z > 0.001 ? 1 / wScale.z : 1;
  socket.scale.set(invX, invY, invZ);
  socket.add(child);
  bone.add(socket);
  return socket;
}

/** Helper to attach a limb-aligned group directly along a bone's local axis with real-meter scale compensation. */
function mountAlignedOnBone(bone: THREE.Bone, child: THREE.Object3D): THREE.Group {
  bone.updateWorldMatrix(true, false);
  const wScale = new THREE.Vector3();
  bone.getWorldScale(wScale);

  const socket = new THREE.Group();
  socket.name = `${child.name}_socket`;
  const invX = wScale.x > 0.001 ? 1 / wScale.x : 1;
  const invY = wScale.y > 0.001 ? 1 / wScale.y : 1;
  const invZ = wScale.z > 0.001 ? 1 / wScale.z : 1;
  socket.scale.set(invX, invY, invZ);
  socket.add(child);
  bone.add(socket);
  return socket;
}

/**
 * 1. Professional Cricket Batting Helmet (dome, peak, ear guards, titanium grille, inner foam, chin strap, rear dial).
 * Authored in true meters relative to `Head_06` upright origin.
 */
function buildCricketHelmet(
  palette: EquipmentPalette,
  shellTex: EquipmentTextureSet,
  disposables: Array<{ dispose(): void }>,
  refs: { shellMat: THREE.MeshPhysicalMaterial; accentMat: THREE.MeshStandardMaterial },
): THREE.Group {
  const g = new THREE.Group();
  g.name = 'cricket_helmet';

  const metalGrilleMat = new THREE.MeshStandardMaterial({
    color: '#9aa4b2',
    metalness: 0.92,
    roughness: 0.24,
  });
  const foamMat = new THREE.MeshStandardMaterial({
    color: '#1b1f27',
    roughness: 0.92,
    metalness: 0.0,
  });
  const strapMat = new THREE.MeshStandardMaterial({
    color: palette.strapColor,
    roughness: 0.85,
    metalness: 0.02,
  });
  const boltMat = new THREE.MeshStandardMaterial({
    color: '#cbd5e1',
    metalness: 0.85,
    roughness: 0.3,
  });
  disposables.push(metalGrilleMat, foamMat, strapMat, boltMat);

  // Outer sculpted dome shell (covers top/sides/back, open cleanly across front face)
  const domeGeo = new THREE.SphereGeometry(0.118, 36, 24, 0, Math.PI * 2, 0, Math.PI * 0.62);
  const dome = new THREE.Mesh(domeGeo, refs.shellMat);
  dome.scale.set(0.99, 1.07, 1.13);
  dome.position.set(0, 0.125, -0.004);
  dome.castShadow = true;
  dome.receiveShadow = true;
  g.add(dome);
  disposables.push(domeGeo);

  // Lower rear occipital neck protection shell
  const backGeo = new THREE.SphereGeometry(0.114, 28, 16, Math.PI * 0.64, Math.PI * 0.72, Math.PI * 0.44, Math.PI * 0.36);
  const backShell = new THREE.Mesh(backGeo, refs.shellMat);
  backShell.scale.set(0.96, 1.02, 1.08);
  backShell.position.set(0, 0.112, -0.008);
  backShell.castShadow = true;
  g.add(backShell);
  disposables.push(backGeo);

  // Inner dark EVA foam rim peeking subtly inside the brow & ear opening
  const linerGeo = new THREE.TorusGeometry(0.106, 0.011, 10, 28);
  const liner = new THREE.Mesh(linerGeo, foamMat);
  liner.rotation.x = Math.PI * 0.52;
  liner.scale.set(0.98, 1.11, 1);
  liner.position.set(0, 0.106, -0.004);
  g.add(liner);
  disposables.push(linerGeo);

  // Curved front visor / peak
  const peakShape = new THREE.Shape();
  peakShape.moveTo(-0.098, 0);
  peakShape.quadraticCurveTo(0, 0.072, 0.098, 0);
  peakShape.lineTo(0.092, -0.012);
  peakShape.quadraticCurveTo(0, 0.032, -0.092, -0.012);
  peakShape.closePath();

  const peakGeo = new THREE.ExtrudeGeometry(peakShape, {
    depth: 0.01,
    bevelEnabled: true,
    bevelSize: 0.003,
    bevelThickness: 0.003,
    bevelSegments: 2,
  });
  const peak = new THREE.Mesh(peakGeo, refs.shellMat);
  peak.rotation.x = Math.PI * 0.54;
  peak.position.set(0, 0.142, 0.102);
  peak.castShadow = true;
  g.add(peak);
  disposables.push(peakGeo);

  // Rear dial fit adjuster
  const dialGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.012, 16);
  const dial = new THREE.Mesh(dialGeo, foamMat);
  dial.rotation.x = Math.PI * 0.5;
  dial.position.set(0, 0.035, -0.118);
  g.add(dial);
  disposables.push(dialGeo);

  // Side ear / temple cheek flaps + side grille mounting bolts
  const flapGeo = new THREE.BoxGeometry(0.016, 0.106, 0.094);
  const boltGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.014, 12);
  disposables.push(flapGeo, boltGeo);

  for (const side of [-1, 1]) {
    const flap = new THREE.Mesh(flapGeo, refs.shellMat);
    flap.position.set(side * 0.104, 0.068, 0.008);
    flap.rotation.z = side * 0.11;
    flap.rotation.y = side * -0.1;
    flap.castShadow = true;
    g.add(flap);

    const earPad = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.088, 0.072), foamMat);
    earPad.position.set(side * 0.094, 0.068, 0.006);
    g.add(earPad);
    disposables.push(earPad.geometry);

    const bolt = new THREE.Mesh(boltGeo, boltMat);
    bolt.rotation.z = Math.PI * 0.5;
    bolt.position.set(side * 0.115, 0.075, 0.022);
    g.add(bolt);

    // Webbed chin strap running from ear guard down under the jaw
    const strapCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.096, 0.036, 0.025),
      new THREE.Vector3(side * 0.08, -0.022, 0.046),
      new THREE.Vector3(side * 0.032, -0.068, 0.076),
    ]);
    const strapGeo = new THREE.TubeGeometry(strapCurve, 12, 0.006, 6, false);
    const strap = new THREE.Mesh(strapGeo, strapMat);
    g.add(strap);
    disposables.push(strapGeo);
  }

  // Padded chin cup
  const chinGeo = new THREE.SphereGeometry(0.028, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.58);
  const chinCup = new THREE.Mesh(chinGeo, foamMat);
  chinCup.scale.set(1.25, 0.72, 0.9);
  chinCup.rotation.x = Math.PI * 0.82;
  chinCup.position.set(0, -0.064, 0.076);
  g.add(chinCup);
  disposables.push(chinGeo);

  // Curved titanium face protection grille (wide clear sightline around eyes at Y=+0.087m!)
  const makeBar = (pts: THREE.Vector3[], radius = 0.0036) => {
    const curve = new THREE.CatmullRomCurve3(pts);
    const geo = new THREE.TubeGeometry(curve, 18, radius, 8, false);
    const m = new THREE.Mesh(geo, metalGrilleMat);
    m.castShadow = true;
    g.add(m);
    disposables.push(geo);
  };

  // Horizontal curved titanium bars
  // 1. Upper brow bar (just below peak, above eyes)
  makeBar([
    new THREE.Vector3(-0.112, 0.095, 0.024),
    new THREE.Vector3(-0.086, 0.112, 0.125),
    new THREE.Vector3(0.0, 0.114, 0.168),
    new THREE.Vector3(0.086, 0.112, 0.125),
    new THREE.Vector3(0.112, 0.095, 0.024),
  ]);
  // 2. Mid cheekbone bar (comfortably below eyes so face & expression remain visible!)
  makeBar([
    new THREE.Vector3(-0.112, 0.064, 0.022),
    new THREE.Vector3(-0.088, 0.048, 0.128),
    new THREE.Vector3(0.0, 0.046, 0.172),
    new THREE.Vector3(0.088, 0.048, 0.128),
    new THREE.Vector3(0.112, 0.064, 0.022),
  ]);
  // 3. Lower jaw guard bar
  makeBar([
    new THREE.Vector3(-0.104, 0.032, 0.024),
    new THREE.Vector3(-0.078, -0.002, 0.118),
    new THREE.Vector3(0.0, -0.008, 0.162),
    new THREE.Vector3(0.078, -0.002, 0.118),
    new THREE.Vector3(0.104, 0.032, 0.024),
  ]);
  // 4. Bottom chin rim wire
  makeBar(
    [
      new THREE.Vector3(-0.086, 0.012, 0.045),
      new THREE.Vector3(-0.06, -0.044, 0.112),
      new THREE.Vector3(0.0, -0.056, 0.146),
      new THREE.Vector3(0.06, -0.044, 0.112),
      new THREE.Vector3(0.086, 0.012, 0.045),
    ],
    0.0032,
  );

  // Vertical reinforcing struts (kept wide of center sightline)
  for (const frac of [-0.62, -0.24, 0.24, 0.62]) {
    const xTop = frac * 0.096;
    const zTop = 0.164 - Math.abs(frac) * 0.032;
    makeBar(
      [
        new THREE.Vector3(xTop, 0.112, zTop),
        new THREE.Vector3(xTop * 0.98, 0.047, zTop + 0.006),
        new THREE.Vector3(xTop * 0.9, -0.007, zTop - 0.006),
        new THREE.Vector3(xTop * 0.72, -0.052, zTop - 0.022),
      ],
      0.0028,
    );
  }

  void shellTex;
  return g;
}

/**
 * 2. Professional Padded Batting Glove.
 * Authored along bone local axis: `+Y` = wrist->fingers, `-Z` = dorsal knuckle padding, `+Z` = leather palm.
 */
function buildBattingGlove(
  side: 'left' | 'right',
  disposables: Array<{ dispose(): void }>,
  gloveMat: THREE.MeshPhysicalMaterial,
  accentMat: THREE.MeshStandardMaterial,
  palmMat: THREE.MeshStandardMaterial,
  gripClosed = false,
): THREE.Group {
  const g = new THREE.Group();
  g.name = `batting_glove_${side}`;
  const sign = side === 'left' ? -1 : 1; // thumb lies toward -X (LeftHand) / +X (RightHand)

  // Wristband cushioned cuff
  const cuffGeo = new THREE.CylinderGeometry(0.036, 0.039, 0.062, 16);
  const cuff = new THREE.Mesh(cuffGeo, gloveMat);
  cuff.position.set(0, -0.016, -0.002);
  cuff.scale.set(1.08, 1.0, 0.86);
  cuff.castShadow = true;
  g.add(cuff);
  disposables.push(cuffGeo);

  // Navy/accent Velcro cuff tab
  const tabGeo = new THREE.BoxGeometry(0.058, 0.028, 0.016);
  const tab = new THREE.Mesh(tabGeo, accentMat);
  tab.position.set(0, -0.02, -0.032);
  g.add(tab);
  disposables.push(tabGeo);

  // Main palm & knuckle padded envelope
  const palmGeo = new THREE.BoxGeometry(0.088, 0.088, 0.024);
  const palm = new THREE.Mesh(palmGeo, palmMat);
  palm.position.set(0, 0.052, 0.004);
  palm.castShadow = true;
  g.add(palm);
  disposables.push(palmGeo);

  // Dorsal split protective knuckle bars (sleek rounded knuckle blocks on -Z back face)
  const knuckleGeo = new THREE.CapsuleGeometry(0.013, 0.024, 4, 8);
  disposables.push(knuckleGeo);
  for (const ix of [-0.02, 0.02]) {
    for (const iy of [0.036, 0.072]) {
      const pad = new THREE.Mesh(knuckleGeo, gloveMat);
      pad.rotation.z = Math.PI * 0.5;
      pad.position.set(ix, iy, -0.012);
      pad.castShadow = true;
      g.add(pad);
    }
  }

  // Accent knuckle ridge strip
  const ridgeGeo = new THREE.BoxGeometry(0.08, 0.01, 0.007);
  const ridge = new THREE.Mesh(ridgeGeo, accentMat);
  ridge.position.set(0, 0.088, -0.021);
  g.add(ridge);
  disposables.push(ridgeGeo);

  // 4 individually padded articulated finger roll sections
  const fingerDefs = [
    { x: sign * 0.033, len: 0.068, r: 0.0115 }, // Index
    { x: sign * 0.011, len: 0.076, r: 0.012 },  // Middle
    { x: -sign * 0.011, len: 0.071, r: 0.0112 }, // Ring
    { x: -sign * 0.032, len: 0.056, r: 0.0098 }, // Pinky
  ];

  if (gripClosed) {
    // Wrap curled padded fingers tightly around the bat handle centered at (0, 0.068, 0.022)
    for (const f of fingerDefs) {
      const seg1Geo = new THREE.CapsuleGeometry(f.r, 0.026, 5, 10);
      const seg1 = new THREE.Mesh(seg1Geo, gloveMat);
      seg1.position.set(f.x, 0.096, 0.016);
      seg1.rotation.x = Math.PI * 0.44;
      seg1.castShadow = true;
      g.add(seg1);
      disposables.push(seg1Geo);

      const seg2Geo = new THREE.CapsuleGeometry(f.r * 0.92, 0.022, 5, 10);
      const seg2 = new THREE.Mesh(seg2Geo, gloveMat);
      seg2.position.set(f.x, 0.084, 0.044);
      seg2.rotation.x = Math.PI * 0.88;
      seg2.castShadow = true;
      g.add(seg2);
      disposables.push(seg2Geo);

      // Tip curling snugly back against the palm-side grip
      const tipGeo = new THREE.CapsuleGeometry(f.r * 0.84, 0.016, 4, 8);
      const tip = new THREE.Mesh(tipGeo, palmMat);
      tip.position.set(f.x, 0.062, 0.042);
      tip.rotation.x = -Math.PI * 0.72;
      g.add(tip);
      disposables.push(tipGeo);
    }

    // Curled protective thumb wrapping across front of handle
    const thumbGeo = new THREE.CapsuleGeometry(0.0125, 0.044, 6, 10);
    const thumb = new THREE.Mesh(thumbGeo, gloveMat);
    thumb.position.set(sign * 0.046, 0.062, 0.028);
    thumb.rotation.set(0.75, sign * 0.35, -sign * 0.52);
    thumb.castShadow = true;
    g.add(thumb);
    disposables.push(thumbGeo);
  } else {
    for (const f of fingerDefs) {
      const fGeo = new THREE.CapsuleGeometry(f.r, f.len - f.r * 2, 6, 10);
      const fMesh = new THREE.Mesh(fGeo, gloveMat);
      fMesh.position.set(f.x, 0.104 + f.len * 0.5, -0.005);
      fMesh.castShadow = true;
      g.add(fMesh);
      disposables.push(fGeo);

      // Split finger armor roll overlay
      const sGeo = new THREE.BoxGeometry(f.r * 1.8, f.len * 0.44, 0.011);
      const sMesh = new THREE.Mesh(sGeo, gloveMat);
      sMesh.position.set(f.x, 0.106 + f.len * 0.25, -0.017);
      g.add(sMesh);
      disposables.push(sGeo);
    }

    // Split padded side thumb guard
    const thumbGeo = new THREE.CapsuleGeometry(0.013, 0.052, 6, 10);
    const thumb = new THREE.Mesh(thumbGeo, gloveMat);
    thumb.position.set(sign * 0.052, 0.068, -0.006);
    thumb.rotation.z = -sign * 0.42;
    thumb.castShadow = true;
    g.add(thumb);
    disposables.push(thumbGeo);
  }

  return g;
}

/**
 * 3. Pro-Grade Quilted Cricket Batting Leg Pad.
 * Authored upright relative to `LeftLeg_058` / `RightLeg_063` knee origin (`+Y up, +Z forward`).
 */
function buildBattingPad(
  side: 'left' | 'right',
  disposables: Array<{ dispose(): void }>,
  padMat: THREE.MeshPhysicalMaterial,
  accentMat: THREE.MeshStandardMaterial,
  strapMat: THREE.MeshStandardMaterial,
): THREE.Group {
  const g = new THREE.Group();
  g.name = `batting_pad_${side}`;
  const sign = side === 'left' ? 1 : -1; // outer calf side

  // Contoured curved shin guard hugging the lower leg smoothly
  const shinGeo = new THREE.CylinderGeometry(0.08, 0.068, 0.4, 22, 12, false, -Math.PI * 0.56, Math.PI * 1.12);
  if (shinGeo.attributes.uv && !shinGeo.attributes.uv1) {
    shinGeo.setAttribute('uv1', shinGeo.attributes.uv.clone());
  }
  const shin = new THREE.Mesh(shinGeo, padMat);
  shin.scale.set(1.04, 1.0, 0.88);
  shin.position.set(0, -0.252, 0.014);
  shin.castShadow = true;
  shin.receiveShadow = true;
  g.add(shin);
  disposables.push(shinGeo);

  // Subtle side bolster wings hugging calf neatly
  const wingGeo = new THREE.BoxGeometry(0.016, 0.375, 0.056);
  disposables.push(wingGeo);
  for (const s of [-1, 1]) {
    const wing = new THREE.Mesh(wingGeo, padMat);
    wing.position.set(s * 0.078, -0.246, 0.002);
    wing.rotation.y = s * -0.35;
    wing.castShadow = true;
    g.add(wing);
  }

  // 3 sculpted horizontal knee rolls protecting patella (snug to knee!)
  const rollGeo = new THREE.CylinderGeometry(0.02, 0.02, 0.152, 12);
  disposables.push(rollGeo);
  for (let i = 0; i < 3; i++) {
    const roll = new THREE.Mesh(rollGeo, padMat);
    roll.rotation.z = Math.PI * 0.5;
    roll.scale.set(1.0, 1.0, 1.08);
    roll.position.set(0, -0.044 + i * 0.036, 0.064 + (i === 1 ? 0.005 : 0));
    roll.castShadow = true;
    roll.receiveShadow = true;
    g.add(roll);
  }

  // Curved top-hat thigh shield wing hugging lower thigh above knee
  const topGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.105, 20, 4, false, -Math.PI * 0.52, Math.PI * 1.04);
  if (topGeo.attributes.uv && !topGeo.attributes.uv1) {
    topGeo.setAttribute('uv1', topGeo.attributes.uv.clone());
  }
  const topHat = new THREE.Mesh(topGeo, padMat);
  topHat.scale.set(1.05, 1.0, 0.82);
  topHat.position.set(0, 0.088, 0.016);
  topHat.rotation.x = -0.08;
  topHat.castShadow = true;
  g.add(topHat);
  disposables.push(topGeo);

  // Clean piping accent strip hugging top lip of thigh shield
  const pipGeo = new THREE.TorusGeometry(0.08, 0.0055, 8, 20, Math.PI * 1.02);
  const pip = new THREE.Mesh(pipGeo, accentMat);
  pip.rotation.x = Math.PI * 0.5;
  pip.rotation.z = -Math.PI * 0.51;
  pip.scale.set(1.05, 0.82, 1.0);
  pip.position.set(0, 0.138, 0.012);
  g.add(pip);
  disposables.push(pipGeo);

  // Bottom ankle instep bumper resting neatly onto shoe tongue
  const ankleGeo = new THREE.CylinderGeometry(0.066, 0.076, 0.04, 18, 1, false, -Math.PI * 0.5, Math.PI);
  const ankle = new THREE.Mesh(ankleGeo, padMat);
  ankle.position.set(0, -0.454, 0.026);
  ankle.rotation.x = 0.2;
  ankle.castShadow = true;
  g.add(ankle);
  disposables.push(ankleGeo);

  // 3 rear calf/knee elastic Velcro straps hugging the leg cleanly with zero gap
  const strapLevels = [
    { y: 0.008, r: 0.066 },
    { y: -0.185, r: 0.062 },
    { y: -0.372, r: 0.052 },
  ];
  const buckleGeo = new THREE.BoxGeometry(0.01, 0.026, 0.022);
  disposables.push(buckleGeo);
  for (const st of strapLevels) {
    const sGeo = new THREE.TorusGeometry(st.r, 0.009, 8, 24, Math.PI * 1.24);
    const strap = new THREE.Mesh(sGeo, strapMat);
    strap.rotation.x = Math.PI * 0.5;
    strap.rotation.z = Math.PI * 0.38;
    strap.scale.set(1.02, 1.0, 1.0);
    strap.position.set(0, st.y, -0.008);
    g.add(strap);
    disposables.push(sGeo);

    const buckle = new THREE.Mesh(buckleGeo, strapMat);
    buckle.position.set(sign * (st.r + 0.006), st.y, 0.002);
    g.add(buckle);
  }

  return g;
}

/**
 * 4. Professional White Spiked Cricket Shoe.
 * Authored upright relative to `LeftFoot_059` / `RightFoot_064` ankle origin (`ground = -0.126m`).
 */
function buildCricketShoe(
  side: 'left' | 'right',
  disposables: Array<{ dispose(): void }>,
  shoeMat: THREE.MeshStandardMaterial,
  accentMat: THREE.MeshStandardMaterial,
): THREE.Group {
  const g = new THREE.Group();
  g.name = `cricket_shoe_${side}`;

  const midsoleMat = new THREE.MeshStandardMaterial({ color: '#eceff4', roughness: 0.65, metalness: 0.02 });
  const soleMat = new THREE.MeshStandardMaterial({ color: '#1b2029', roughness: 0.78, metalness: 0.1 });
  const spikeMat = new THREE.MeshStandardMaterial({ color: '#cfd6e0', metalness: 0.88, roughness: 0.25 });
  const laceMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.9, metalness: 0.0 });
  disposables.push(midsoleMat, soleMat, spikeMat, laceMat);

  // Sculpted upper athletic shell
  const upperGeo = new THREE.BoxGeometry(0.104, 0.072, 0.265);
  const upper = new THREE.Mesh(upperGeo, shoeMat);
  upper.position.set(0, -0.068, 0.068);
  upper.castShadow = true;
  upper.receiveShadow = true;
  g.add(upper);
  disposables.push(upperGeo);

  // Rounded toe box bumper
  const toeGeo = new THREE.SphereGeometry(0.052, 16, 12);
  const toe = new THREE.Mesh(toeGeo, shoeMat);
  toe.scale.set(1.0, 0.62, 1.38);
  toe.position.set(0, -0.078, 0.186);
  toe.castShadow = true;
  g.add(toe);
  disposables.push(toeGeo);

  // Raised padded ankle collar & heel cup
  const collarGeo = new THREE.CylinderGeometry(0.05, 0.052, 0.065, 16);
  const collar = new THREE.Mesh(collarGeo, shoeMat);
  collar.position.set(0, -0.024, -0.008);
  collar.scale.set(0.96, 1.0, 1.15);
  collar.castShadow = true;
  g.add(collar);
  disposables.push(collarGeo);

  // Inner dark sock opening
  const innerGeo = new THREE.CylinderGeometry(0.04, 0.04, 0.012, 14);
  const inner = new THREE.Mesh(innerGeo, soleMat);
  inner.position.set(0, 0.006, -0.006);
  g.add(inner);
  disposables.push(innerGeo);

  // Side accent heel clip
  const clipGeo = new THREE.BoxGeometry(0.11, 0.024, 0.088);
  const clip = new THREE.Mesh(clipGeo, accentMat);
  clip.position.set(0, -0.072, -0.015);
  g.add(clip);
  disposables.push(clipGeo);

  // Crossed athletic laces across top vamp
  const laceGeo = new THREE.BoxGeometry(0.052, 0.006, 0.009);
  disposables.push(laceGeo);
  for (let i = 0; i < 5; i++) {
    const lace = new THREE.Mesh(laceGeo, laceMat);
    lace.position.set(0, -0.028 - i * 0.0055, 0.055 + i * 0.022);
    lace.rotation.x = 0.25;
    lace.rotation.y = i % 2 === 0 ? 0.14 : -0.14;
    g.add(lace);
  }

  // Cushioned EVA midsole & dark rubber traction outsole
  const midGeo = new THREE.BoxGeometry(0.11, 0.024, 0.285);
  const mid = new THREE.Mesh(midGeo, midsoleMat);
  mid.position.set(0, -0.104, 0.072);
  mid.castShadow = true;
  mid.receiveShadow = true;
  g.add(mid);
  disposables.push(midGeo);

  const soleGeo = new THREE.BoxGeometry(0.11, 0.012, 0.285);
  const sole = new THREE.Mesh(soleGeo, soleMat);
  sole.position.set(0, -0.116, 0.072);
  g.add(sole);
  disposables.push(soleGeo);

  // 11 realistic conical steel/TPU cricket spikes (7 forefoot, 4 heel)
  const spikeGeo = new THREE.ConeGeometry(0.007, 0.014, 8);
  spikeGeo.rotateX(Math.PI); // tip points downward toward turf
  disposables.push(spikeGeo);
  const spikeCoords: Array<[number, number]> = [
    // Forefoot
    [-0.036, 0.125], [0.036, 0.125],
    [-0.038, 0.165], [0.0, 0.158], [0.038, 0.165],
    [-0.026, 0.198], [0.026, 0.198],
    // Heel
    [-0.032, -0.012], [0.032, -0.012],
    [-0.03, -0.048], [0.03, -0.048],
  ];
  for (const [sx, sz] of spikeCoords) {
    const spike = new THREE.Mesh(spikeGeo, spikeMat);
    spike.position.set(sx, -0.124, sz);
    g.add(spike);
  }

  return g;
}

/**
 * 5. Curved Forearm Guard (`LeftForeArm_012` for right-handed batter facing bowler).
 * Authored snugly along bone `+Y` (elbow -> wrist) with tight elastic bands so zero gaps appear.
 */
function buildArmGuard(
  disposables: Array<{ dispose(): void }>,
  padMat: THREE.MeshPhysicalMaterial,
  strapMat: THREE.MeshStandardMaterial,
): THREE.Group {
  const g = new THREE.Group();
  g.name = 'batting_arm_guard';

  const shieldGeo = new THREE.CylinderGeometry(0.038, 0.031, 0.145, 16, 4, false, Math.PI * 0.55, Math.PI * 0.9);
  const shield = new THREE.Mesh(shieldGeo, padMat);
  shield.position.set(0, 0.125, -0.003);
  shield.castShadow = true;
  g.add(shield);
  disposables.push(shieldGeo);

  for (const sy of [0.088, 0.162]) {
    const r = sy < 0.12 ? 0.035 : 0.03;
    const sGeo = new THREE.TorusGeometry(r, 0.0045, 6, 20);
    const strap = new THREE.Mesh(sGeo, strapMat);
    strap.rotation.x = Math.PI * 0.5;
    strap.position.set(0, sy, 0.0);
    g.add(strap);
    disposables.push(sGeo);
  }

  return g;
}

export interface FullEquipmentOptions {
  role: 'striker' | 'nonstriker' | 'wicketkeeper' | 'bowler' | 'fielder' | 'umpire';
  format: MatchFormat;
  teamRole: 'batting' | 'fielding';
}

/**
 * Attaches realistic, anatomically proportioned cricket equipment directly onto the
 * existing `indian_cricket_player_rigged.glb` humanoid skeleton without modifying
 * its body proportions, skeleton hierarchy, or bat grip socket.
 */
export function attachFullCricketEquipment(
  model: THREE.Group,
  bones: Partial<Record<CanonicalBoneId, THREE.Bone>>,
  options: FullEquipmentOptions,
): AttachedEquipmentHandle {
  const disposables: Array<{ dispose(): void }> = [];
  const sockets: THREE.Group[] = [];

  const isBatter = options.role === 'striker' || options.role === 'nonstriker';
  const isKeeper = options.role === 'wicketkeeper';
  const hasFullKit = isBatter || isKeeper;

  let palette = getEquipmentPalette(options.teamRole, options.format);
  let padTex: EquipmentTextureSet = createBattingPadTextures(palette.padBase);
  let gloveTex: EquipmentTextureSet = createGloveLeatherTextures(palette.gloveBase);
  let shellTex: EquipmentTextureSet = createHelmetShellTextures(palette.helmetShell);
  let shoeTex: EquipmentTextureSet = createCricketShoeTextures(palette.shoeAccent);

  const shellMat = new THREE.MeshPhysicalMaterial({
    map: shellTex.map,
    normalMap: shellTex.normalMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughnessMap: shellTex.roughnessMap,
    roughness: 1.0,
    metalness: 0.08,
    clearcoat: 0.35,
    clearcoatRoughness: 0.38,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: palette.accent,
    roughness: 0.42,
    metalness: 0.14,
  });
  const padMat = new THREE.MeshPhysicalMaterial({
    map: padTex.map,
    normalMap: padTex.normalMap,
    normalScale: new THREE.Vector2(1.0, 1.0),
    roughnessMap: padTex.roughnessMap,
    aoMap: padTex.aoMap,
    aoMapIntensity: 0.65,
    roughness: 1.0,
    metalness: 0.02,
    clearcoat: 0.22,
    clearcoatRoughness: 0.48,
    sheen: 0.18,
    sheenRoughness: 0.72,
    sheenColor: new THREE.Color('#ffffff'),
  });
  const gloveMat = new THREE.MeshPhysicalMaterial({
    map: gloveTex.map,
    normalMap: gloveTex.normalMap,
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughnessMap: gloveTex.roughnessMap,
    roughness: 1.0,
    metalness: 0.02,
    sheen: 0.22,
    sheenColor: new THREE.Color('#f8fafc'),
  });
  const palmMat = new THREE.MeshStandardMaterial({
    color: '#d9dde3',
    roughness: 0.86,
    metalness: 0.0,
  });
  const strapMat = new THREE.MeshStandardMaterial({
    color: palette.strapColor,
    roughness: 0.88,
    metalness: 0.02,
  });
  const shoeMat = new THREE.MeshStandardMaterial({
    map: shoeTex.map,
    normalMap: shoeTex.normalMap,
    roughnessMap: shoeTex.roughnessMap,
    roughness: 1.0,
    metalness: 0.04,
  });

  disposables.push(shellMat, accentMat, padMat, gloveMat, palmMat, strapMat, shoeMat);

  // Ensure all matrices are up-to-date in rest pose before capturing upright bone alignment!
  model.updateMatrixWorld(true);

  // Hide casual eyewear when wearing a helmet & hide casual sneakers when wearing spiked cricket shoes
  model.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (hasFullKit && /Glasses/i.test(mesh.name)) {
      mesh.visible = false;
    }
    if (/Footwear/i.test(mesh.name)) {
      mesh.visible = false;
    }
  });

  // 1. Helmet -> Head_06
  if (hasFullKit && bones.head) {
    const helmet = buildCricketHelmet(palette, shellTex, disposables, { shellMat, accentMat });
    sockets.push(mountUprightOnBone(bones.head, helmet));
  }

  // 2. Batting Gloves -> LeftHand_013 & RightHand_036 (closed grip for batters!)
  if (hasFullKit && bones.leftHand) {
    const leftGlove = buildBattingGlove('left', disposables, gloveMat, accentMat, palmMat, isBatter);
    sockets.push(mountAlignedOnBone(bones.leftHand, leftGlove));
  }
  if (hasFullKit && bones.rightHand) {
    const rightGlove = buildBattingGlove('right', disposables, gloveMat, accentMat, palmMat, isBatter);
    sockets.push(mountAlignedOnBone(bones.rightHand, rightGlove));
  }

  // 3. Leg Pads -> LeftLeg_058 & RightLeg_063 (slightly tilted back -0.08 rad to hug natural shin angle)
  if (hasFullKit && bones.leftLowerLeg) {
    const leftPad = buildBattingPad('left', disposables, padMat, accentMat, strapMat);
    leftPad.rotation.x = -0.06;
    sockets.push(mountUprightOnBone(bones.leftLowerLeg, leftPad));
  }
  if (hasFullKit && bones.rightLowerLeg) {
    const rightPad = buildBattingPad('right', disposables, padMat, accentMat, strapMat);
    rightPad.rotation.x = -0.06;
    sockets.push(mountUprightOnBone(bones.rightLowerLeg, rightPad));
  }

  // 4. Spiked Cricket Shoes -> LeftFoot_059 & RightFoot_064
  if (bones.leftFoot) {
    const leftShoe = buildCricketShoe('left', disposables, shoeMat, accentMat);
    sockets.push(mountUprightOnBone(bones.leftFoot, leftShoe));
  }
  if (bones.rightFoot) {
    const rightShoe = buildCricketShoe('right', disposables, shoeMat, accentMat);
    sockets.push(mountUprightOnBone(bones.rightFoot, rightShoe));
  }

  // 5. Arm Guard -> LeftForeArm_012 (front arm of right-handed batter)
  if (isBatter && bones.leftLowerArm) {
    const armGuard = buildArmGuard(disposables, padMat, strapMat);
    sockets.push(mountAlignedOnBone(bones.leftLowerArm, armGuard));
  }

  return {
    applyPalette(next: EquipmentPalette): void {
      palette = next;
      const oldPad = padTex;
      const oldGlove = gloveTex;
      const oldShell = shellTex;
      const oldShoe = shoeTex;

      padTex = createBattingPadTextures(next.padBase);
      gloveTex = createGloveLeatherTextures(next.gloveBase);
      shellTex = createHelmetShellTextures(next.helmetShell);
      shoeTex = createCricketShoeTextures(next.shoeAccent);

      shellMat.map = shellTex.map;
      shellMat.normalMap = shellTex.normalMap;
      shellMat.roughnessMap = shellTex.roughnessMap;
      shellMat.needsUpdate = true;

      padMat.map = padTex.map;
      padMat.normalMap = padTex.normalMap;
      padMat.roughnessMap = padTex.roughnessMap;
      padMat.aoMap = padTex.aoMap ?? null;
      padMat.needsUpdate = true;

      gloveMat.map = gloveTex.map;
      gloveMat.normalMap = gloveTex.normalMap;
      gloveMat.roughnessMap = gloveTex.roughnessMap;
      gloveMat.needsUpdate = true;

      shoeMat.map = shoeTex.map;
      shoeMat.normalMap = shoeTex.normalMap;
      shoeMat.roughnessMap = shoeTex.roughnessMap;
      shoeMat.needsUpdate = true;

      accentMat.color.set(next.accent);
      strapMat.color.set(next.strapColor);

      oldPad.dispose();
      oldGlove.dispose();
      oldShell.dispose();
      oldShoe.dispose();
    },
    dispose(): void {
      for (const s of sockets) {
        s.parent?.remove(s);
      }
      for (const d of disposables) d.dispose();
      padTex.dispose();
      gloveTex.dispose();
      shellTex.dispose();
      shoeTex.dispose();
    },
  };
}
