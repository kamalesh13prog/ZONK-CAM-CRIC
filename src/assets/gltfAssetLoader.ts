import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { BONE_NAME_ALIASES, type CanonicalBoneId } from '@/players/characterArchitecture';
import {
  CRICKET_ANIMATION_STATES,
  type AssetCategory,
  type AssetValidationReport,
  type CricketAnimationState,
} from './types';

export interface LoadedGltfAsset {
  gltf: GLTF;
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
  bones: Partial<Record<CanonicalBoneId, THREE.Bone>>;
  validation: AssetValidationReport;
}

const loader = new GLTFLoader();

function normalizeBoneName(name: string): string {
  return name
    .toLowerCase()
    .replace(/_\d+$/g, '') // Strip Sketchfab trailing numeric suffixes (e.g. RightHand_036)
    .replace(/[\s\-_.]/g, '')
    .replace(/^mixamorig:?/i, 'mixamorig');
}

export function detectCanonicalBones(root: THREE.Object3D): {
  bones: Partial<Record<CanonicalBoneId, THREE.Bone>>;
  allBoneNames: string[];
} {
  const boneObjects: THREE.Bone[] = [];
  root.traverse((obj) => {
    if ((obj as THREE.Bone).isBone) {
      boneObjects.push(obj as THREE.Bone);
    }
  });

  const allBoneNames = boneObjects.map((b) => b.name);
  const bones: Partial<Record<CanonicalBoneId, THREE.Bone>> = {};
  const usedBones = new Set<THREE.Bone>();

  for (const [canonicalId, aliases] of Object.entries(BONE_NAME_ALIASES) as Array<
    [CanonicalBoneId, string[]]
  >) {
    const normalizedAliases = aliases.map((a) => normalizeBoneName(a));
    // Prefer exact normalized match first (in alias priority order), then suffix match
    let match: THREE.Bone | undefined;
    for (const alias of normalizedAliases) {
      match = boneObjects.find((b) => !usedBones.has(b) && normalizeBoneName(b.name) === alias);
      if (match) break;
    }
    if (!match) {
      match = boneObjects.find((b) => {
        if (usedBones.has(b)) return false;
        const n = normalizeBoneName(b.name);
        return normalizedAliases.some((a) => n.endsWith(a));
      });
    }
    if (match) {
      bones[canonicalId] = match;
      usedBones.add(match);
    }
  }

  return { bones, allBoneNames };
}

export function matchClipToState(
  clips: THREE.AnimationClip[],
  state: CricketAnimationState,
): THREE.AnimationClip | null {
  const keyMap: Record<CricketAnimationState, string[]> = {
    idle: ['idle', 'breathe', 'stand', 'apose'],
    batting_stance: ['battingstance', 'batting', 'stance'],
    ready_position: ['readyposition', 'ready', 'set'],
    walk: ['walk', 'jog', 'stride'],
    run: ['run', 'sprint', 'runbetween'],
    batting: ['battingstance', 'batting', 'stance', 'ready'],
    front_foot_defence: ['frontfootdefence', 'frontfootdefense', 'defensiveshot', 'defence', 'defense', 'block'],
    back_foot_defence: ['backfootdefence', 'backfootdefense', 'backfoot'],
    duck: ['duck', 'evade', 'bouncer'],
    cover_drive: ['coverdrive', 'offdrive', 'drive'],
    straight_drive: ['straightdrive', 'on_drive', 'ondrive'],
    pull_shot: ['pullshot', 'pull'],
    cut_shot: ['cutshot', 'squarecut', 'cut'],
    hook_shot: ['hookshot', 'hook'],
    sweep: ['sweepshot', 'sweep'],
    reverse_sweep: ['reversesweep', 'reverse'],
    lofted_shot: ['loftedshot', 'loft', 'six', 'slog'],
    follow_through: ['followthrough', 'finish'],
    bowling: ['fastbowling', 'bowlingpose', 'bowl'],
    bowling_spin: ['spinbowling', 'spinbowl', 'bowling'],
    catching: ['catching', 'catch', 'keeper'],
    throwing: ['throwing', 'throw'],
    diving: ['diving', 'dive', 'slide'],
    celebration: ['celebration', 'celebrate', 'cheer', 'wicket'],
  };

  const candidates = keyMap[state] ?? [state];
  for (const clip of clips) {
    const n = clip.name.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (candidates.some((c) => n === c || n.includes(c))) {
      return clip;
    }
  }
  return null;
}

export function validateGltfAsset(
  scene: THREE.Object3D,
  animations: THREE.AnimationClip[],
  fileSizeBytes: number,
  category: AssetCategory,
): AssetValidationReport {
  let triangleCount = 0;
  let vertexCount = 0;
  let meshCount = 0;
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  const missingTextures: string[] = [];
  const warnings: string[] = [];
  const errors: string[] = [];

  scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    meshCount++;
    const geom = mesh.geometry;
    if (geom) {
      const posAttr = geom.attributes.position;
      if (posAttr) vertexCount += posAttr.count;
      if (geom.index) triangleCount += Math.round(geom.index.count / 3);
      else if (posAttr) triangleCount += Math.round(posAttr.count / 3);
    }

    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      if (!mat) continue;
      materials.add(mat);
      const std = mat as THREE.MeshStandardMaterial;
      const texSlots: Array<keyof THREE.MeshStandardMaterial> = [
        'map',
        'normalMap',
        'roughnessMap',
        'metalnessMap',
        'emissiveMap',
        'aoMap',
      ];
      for (const slot of texSlots) {
        const tex = std[slot] as THREE.Texture | null | undefined;
        if (tex) {
          textures.add(tex);
          const img = tex.image as { width?: number; height?: number } | undefined;
          if (!img || (typeof img.width === 'number' && img.width === 0)) {
            missingTextures.push(`${mat.name || 'material'}.${String(slot)}`);
          }
        }
      }
    }
  });

  const { bones, allBoneNames } = detectCanonicalBones(scene);
  const hasSkeleton = allBoneNames.length > 0;

  if (meshCount === 0 && category !== 'animations') {
    errors.push('GLB contains zero meshes.');
  }

  if (category === 'players' && !hasSkeleton) {
    warnings.push(
      'No humanoid skeleton detected — player can still render statically, but animation clips require rigging (e.g. Mixamo / Tripo3D Auto-Rig / Blender Rigify).',
    );
  }

  if (category === 'animations' && animations.length === 0) {
    errors.push('Animation GLB contains zero animation clips.');
  }

  if (missingTextures.length > 0) {
    warnings.push(`Missing/empty texture images: ${missingTextures.slice(0, 5).join(', ')}`);
  }

  if (triangleCount > 250_000) {
    warnings.push(
      `High polygon count (${triangleCount.toLocaleString()} tris). Consider decimating for smooth 60 FPS browser playback.`,
    );
  }

  const missingRecommendedClips: CricketAnimationState[] = [];
  if (category === 'players') {
    for (const spec of CRICKET_ANIMATION_STATES) {
      if (!matchClipToState(animations, spec.id)) {
        missingRecommendedClips.push(spec.id);
      }
    }
    if (animations.length === 0) {
      warnings.push('No embedded animation clips found. You can attach clips via Video → Anim or /assets/animations/.');
    }
  }

  const box = new THREE.Box3().setFromObject(scene);
  const size = new THREE.Vector3();
  if (!box.isEmpty()) {
    box.getSize(size);
  }

  if (category === 'players' && size.y > 0) {
    if (size.y < 0.2 || size.y > 10) {
      warnings.push(`Unusual height (${size.y.toFixed(2)}m) — auto-normalization will scale player to ~1.78m.`);
    }
  }

  const recognizedBones = Object.keys(bones).length;
  if (hasSkeleton && category === 'players' && recognizedBones < 8) {
    warnings.push(`Only ${recognizedBones} canonical humanoid bones matched automatically; verify bone naming.`);
  }

  return {
    fileSizeBytes,
    triangleCount,
    vertexCount,
    meshCount,
    materialCount: materials.size,
    textureCount: textures.size,
    hasSkeleton,
    boneCount: allBoneNames.length,
    detectedBones: allBoneNames.slice(0, 80),
    animationClips: animations.map((c) => ({
      name: c.name || 'UnnamedClip',
      duration: Number(c.duration.toFixed(2)),
      tracks: c.tracks.length,
    })),
    missingTextures,
    missingRecommendedClips,
    boundsSize: [
      Number(size.x.toFixed(3)),
      Number(size.y.toFixed(3)),
      Number(size.z.toFixed(3)),
    ],
    warnings,
    errors,
    isValid: errors.length === 0,
  };
}

/**
 * Configures shadows, culling, and texture anisotropy across all meshes inside a loaded GLB.
 */
export function prepareGltfMaterials(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = true;

    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      if (!mat) continue;
      const std = mat as THREE.MeshStandardMaterial;
      if (std.map) {
        std.map.colorSpace = THREE.SRGBColorSpace;
        std.map.anisotropy = 4;
      }
      if (std.emissiveMap) {
        std.emissiveMap.colorSpace = THREE.SRGBColorSpace;
      }
    }
  });
}

/**
 * Normalizes a model so its bottom rests at y = 0, centered on X/Z,
 * and scaled cleanly to a target height in meters (when provided).
 */
export function normalizeModelTransform(
  root: THREE.Object3D,
  targetHeightMeters?: number,
): THREE.Vector3 {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  if (box.isEmpty()) return new THREE.Vector3(0, 0, 0);

  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  if (targetHeightMeters && size.y > 0.001) {
    const scaleFactor = targetHeightMeters / size.y;
    root.scale.multiplyScalar(scaleFactor);
    root.updateMatrixWorld(true);
    box.setFromObject(root);
    box.getSize(size);
    box.getCenter(center);
  }

  root.position.x -= center.x;
  root.position.z -= center.z;
  root.position.y -= box.min.y;
  root.updateMatrixWorld(true);

  return size;
}

export async function parseGltfFromBuffer(
  buffer: ArrayBuffer,
  category: AssetCategory,
  resourcePath = '',
): Promise<LoadedGltfAsset> {
  const gltf = await new Promise<GLTF>((resolve, reject) => {
    loader.parse(
      buffer,
      resourcePath,
      (result) => resolve(result),
      (err) => reject(err instanceof Error ? err : new Error(String(err))),
    );
  });

  prepareGltfMaterials(gltf.scene);
  const validation = validateGltfAsset(gltf.scene, gltf.animations, buffer.byteLength, category);
  const { bones } = detectCanonicalBones(gltf.scene);

  return {
    gltf,
    scene: gltf.scene,
    animations: gltf.animations,
    bones,
    validation,
  };
}

export async function loadGltfFromUrl(
  url: string,
  category: AssetCategory,
): Promise<LoadedGltfAsset> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to fetch GLB at ${url} (HTTP ${res.status})`);
  }
  const buffer = await res.arrayBuffer();
  const basePath = url.substring(0, url.lastIndexOf('/') + 1);
  return parseGltfFromBuffer(buffer, category, basePath);
}

/**
 * Normalizes a real cricket bat GLB (including Sketchfab exports like `mrf_cricket_bat_sports.glb`
 * whose root `Bat` node contains a baked showcase tilt, offset, and 182x scale).
 *
 * - Strips baked tilt/offset/scale on a root `Bat` node when detected so the bat stands dead upright along +Y
 * - Scales to exact true upright length (`targetHeightMeters`, default MCC regulation 0.86m)
 * - Pivots either at the toe (`y = 0`, for studio previews) or at the handle grip (`y = 0`, for hand sockets)
 */
export function normalizeCricketBatAsset(
  source: THREE.Object3D,
  targetHeightMeters = 0.86,
  pivotAtGrip = false,
): THREE.Group {
  const cloned = cloneGltfInstance(source);

  // Check for a Sketchfab baked-transform `Bat` node containing `Handel` / `Bat_` meshes
  const batNode = cloned.getObjectByName('Bat');
  const rootTarget: THREE.Object3D = batNode ?? cloned;

  if (batNode) {
    // Strip the baked showcase rotation, 182x scale, and world offset
    batNode.position.set(0, 0, 0);
    batNode.quaternion.identity();
    batNode.scale.set(1, 1, 1);
    batNode.updateMatrixWorld(true);
  }

  // Isolate strictly the mesh subtree inside a fresh upright group
  const wrapper = new THREE.Group();
  wrapper.name = 'normalized_cricket_bat';
  wrapper.add(rootTarget);
  rootTarget.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(rootTarget);
  if (box.isEmpty()) return wrapper;

  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const scale = size.y > 0.001 ? targetHeightMeters / size.y : 1;
  rootTarget.scale.multiplyScalar(scale);
  rootTarget.updateMatrixWorld(true);

  // Recompute bounds after exact upright scaling
  box.setFromObject(rootTarget);
  box.getSize(size);
  box.getCenter(center);

  // Center X/Z along handle shaft (prefer Handel node bounds when available)
  const handleObj = rootTarget.getObjectByName('Handel');
  let gripCenterX = center.x;
  let gripCenterZ = center.z;
  let gripY = box.min.y + size.y * 0.84; // default bottom-hand grip (~84% up from toe)

  if (handleObj) {
    const hBox = new THREE.Box3().setFromObject(handleObj);
    if (!hBox.isEmpty()) {
      const hCenter = new THREE.Vector3();
      hBox.getCenter(hCenter);
      gripCenterX = hCenter.x;
      gripCenterZ = hCenter.z;
      // Place grip pivot ~46% up the handle (comfortable bottom-hand position)
      gripY = THREE.MathUtils.lerp(hBox.min.y, hBox.max.y, 0.46);
    }
  }

  rootTarget.position.x -= gripCenterX;
  rootTarget.position.z -= gripCenterZ;
  rootTarget.position.y -= pivotAtGrip ? gripY : box.min.y;
  wrapper.updateMatrixWorld(true);

  return wrapper;
}

/**
 * Properly clones a rigged or static GLTF scene so multiple players share
 * geometry/textures safely while preserving independent skeletons.
 */
export function cloneGltfInstance(source: THREE.Object3D): THREE.Group {
  const cloned = cloneSkeleton(source) as THREE.Group;
  prepareGltfMaterials(cloned);
  return cloned;
}

/**
 * Disposes geometries, materials, and textures owned by an Object3D subtree.
 */
export function disposeObject3D(root: THREE.Object3D): void {
  const disposedGeos = new Set<THREE.BufferGeometry>();
  const disposedMats = new Set<THREE.Material>();
  const disposedTex = new Set<THREE.Texture>();

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry && !disposedGeos.has(mesh.geometry)) {
      disposedGeos.add(mesh.geometry);
      mesh.geometry.dispose();
    }
    const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
    for (const mat of mats) {
      if (disposedMats.has(mat)) continue;
      disposedMats.add(mat);
      const record = mat as unknown as Record<string, unknown>;
      for (const value of Object.values(record)) {
        if (value && (value as THREE.Texture).isTexture && !disposedTex.has(value as THREE.Texture)) {
          disposedTex.add(value as THREE.Texture);
          (value as THREE.Texture).dispose();
        }
      }
      mat.dispose();
    }
  });
}

/**
 * Renders a real studio PNG thumbnail (256x192) of a loaded GLB asset offscreen.
 */
export function renderAssetThumbnail(source: THREE.Object3D): string | undefined {
  try {
    const width = 256;
    const height = 192;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setSize(width, height, false);
    renderer.setPixelRatio(1);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0e1620');

    const hemi = new THREE.HemisphereLight('#dceeff', '#1e293b', 1.4);
    const key = new THREE.DirectionalLight('#fff4e0', 2.4);
    key.position.set(3, 5, 4);
    const rim = new THREE.DirectionalLight('#7dd3fc', 1.1);
    rim.position.set(-4, 3, -3);
    scene.add(hemi, key, rim);

    const preview = cloneGltfInstance(source);
    const size = normalizeModelTransform(preview, 1.8);
    scene.add(preview);

    const maxDim = Math.max(size.x, size.y, size.z, 0.5);
    const camera = new THREE.PerspectiveCamera(36, width / height, 0.05, 100);
    camera.position.set(maxDim * 0.9, size.y * 0.62, maxDim * 2.15);
    camera.lookAt(0, size.y * 0.48, 0);

    renderer.render(scene, camera);
    const dataUrl = renderer.domElement.toDataURL('image/png');
    renderer.dispose();
    renderer.forceContextLoss();
    return dataUrl;
  } catch {
    return undefined;
  }
}

/**
 * Exports a Three.js scene/skeleton + AnimationClip array into a downloadable GLB ArrayBuffer.
 */
export async function exportClipsToGlb(
  targetObject: THREE.Object3D,
  clips: THREE.AnimationClip[],
): Promise<ArrayBuffer> {
  const exporter = new GLTFExporter();
  return new Promise<ArrayBuffer>((resolve, reject) => {
    exporter.parse(
      targetObject,
      (result) => {
        if (result instanceof ArrayBuffer) {
          resolve(result);
        } else {
          const json = JSON.stringify(result);
          resolve(new TextEncoder().encode(json).buffer);
        }
      },
      (err) => reject(err instanceof Error ? err : new Error(String(err))),
      {
        binary: true,
        animations: clips,
      },
    );
  });
}
