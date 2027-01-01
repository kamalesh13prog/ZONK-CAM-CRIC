import * as THREE from 'three';
import { assetRegistry } from '@/assets/assetStore';
import {
  cloneGltfInstance,
  disposeObject3D,
  normalizeModelTransform,
  parseGltfFromBuffer,
} from '@/assets/gltfAssetLoader';
import type { EnvironmentSlotId, StadiumSlotId } from '@/assets/types';

export interface StadiumAssetSlotsHandle {
  group: THREE.Group;
  dispose(): void;
}

interface SlotAnchor {
  pos: [number, number, number];
  rotY: number;
  targetHeight: number;
}

const STADIUM_ANCHORS: Record<StadiumSlotId, SlotAnchor> = {
  pavilion: { pos: [0, 0, -78], rotY: 0, targetHeight: 18 },
  grandstand: { pos: [0, 0, 82], rotY: Math.PI, targetHeight: 22 },
  floodlights: { pos: [52, 0, -52], rotY: -Math.PI * 0.25, targetHeight: 42 },
  ad_boards: { pos: [0, 0, -60], rotY: 0, targetHeight: 1.4 },
  sight_screen: { pos: [0, 0, -58], rotY: 0, targetHeight: 6.5 },
  dressing_room: { pos: [-26, 0, -74], rotY: 0.2, targetHeight: 10 },
  scoreboard: { pos: [44, 0, -64], rotY: -0.45, targetHeight: 14 },
  pitch_props: { pos: [0, 0.055, 11.2], rotY: 0, targetHeight: 0.8 },
};

const ENV_ANCHORS: Record<EnvironmentSlotId, SlotAnchor> = {
  trees: { pos: [-68, 0, -66], rotY: 0, targetHeight: 12 },
  boundary_decor: { pos: [0, 0, 62], rotY: Math.PI, targetHeight: 2.0 },
  outer_buildings: { pos: [88, 0, -82], rotY: -0.5, targetHeight: 28 },
};

/**
 * Manages optional custom GLB overrides/additions for stadium & environment slots
 * without overwriting or removing the existing procedural stadium geometry.
 */
export function buildStadiumAssetSlots(): StadiumAssetSlotsHandle {
  const group = new THREE.Group();
  group.name = 'custom_stadium_glb_slots';

  const mounted = new Map<string, { assetId: string; root: THREE.Group }>();
  let gen = 0;
  let disposed = false;

  const unmount = (key: string) => {
    const item = mounted.get(key);
    if (!item) return;
    group.remove(item.root);
    disposeObject3D(item.root);
    mounted.delete(key);
  };

  const syncSlot = async (
    key: string,
    assetId: string | undefined,
    anchor: SlotAnchor,
    currentGen: number,
  ) => {
    if (!assetId) {
      unmount(key);
      return;
    }
    const existing = mounted.get(key);
    if (existing && existing.assetId === assetId) return;

    unmount(key);
    const meta = assetRegistry.getAsset(assetId);
    if (!meta) return;
    const buffer = await assetRegistry.loadBinary(assetId);
    if (!buffer || disposed || currentGen !== gen) return;

    try {
      const loaded = await parseGltfFromBuffer(buffer, meta.category);
      if (disposed || currentGen !== gen) return;
      const root = new THREE.Group();
      root.name = `custom_slot_${key}`;
      const model = cloneGltfInstance(loaded.scene);
      normalizeModelTransform(model, anchor.targetHeight);
      root.add(model);
      root.position.set(anchor.pos[0], anchor.pos[1], anchor.pos[2]);
      root.rotation.y = anchor.rotY;
      group.add(root);
      mounted.set(key, { assetId, root });
    } catch (err) {
      console.warn(`[ZONK] Failed to mount custom stadium GLB slot "${key}":`, err);
    }
  };

  const syncAll = () => {
    const currentGen = ++gen;
    const assignments = assetRegistry.getAssignments();

    for (const [slotId, anchor] of Object.entries(STADIUM_ANCHORS) as Array<
      [StadiumSlotId, SlotAnchor]
    >) {
      void syncSlot(`st_${slotId}`, assignments.stadium[slotId], anchor, currentGen);
    }
    for (const [slotId, anchor] of Object.entries(ENV_ANCHORS) as Array<
      [EnvironmentSlotId, SlotAnchor]
    >) {
      void syncSlot(`en_${slotId}`, assignments.environment[slotId], anchor, currentGen);
    }
  };

  const unsub = assetRegistry.onChange(syncAll);
  syncAll();

  return {
    group,
    dispose(): void {
      disposed = true;
      gen++;
      unsub();
      for (const key of Array.from(mounted.keys())) unmount(key);
    },
  };
}
