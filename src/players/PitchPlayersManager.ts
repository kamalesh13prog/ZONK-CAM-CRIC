import * as THREE from 'three';
import { assetRegistry } from '@/assets/assetStore';
import {
  cloneGltfInstance,
  detectCanonicalBones,
  disposeObject3D,
  normalizeCricketBatAsset,
  normalizeModelTransform,
  parseGltfFromBuffer,
  type LoadedGltfAsset,
} from '@/assets/gltfAssetLoader';
import type { CricketAnimationState, PlayerSlotId } from '@/assets/types';
import { PlayerAnimationController } from '@/animations/PlayerAnimationController';
import { createCricketBatMesh, type CricketBatHandle } from '@/gameplay/createCricketBat';
import {
  DEFAULT_BAT_HALF_EXTENTS,
  type BatTransformSample,
} from '@/physics/BatBallCollider';
import { FIELD_FORMATIONS } from '@/ai/FieldingAI';
import type { FieldFormationId } from '@/ai/types';
import {
  attachFullCricketEquipment,
  type AttachedEquipmentHandle,
} from './createCricketEquipment';
import type { CanonicalBoneId } from './characterArchitecture';
import type { MatchFormat, TimeOfDayPreset } from '@/core/types';
import {
  createTorsoJerseyDecals,
  getTeamJerseyTextures,
} from '@/jerseys/teamJerseyTextures';
import { getTeamKit, getTeamKitPalette } from '@/jerseys/teamKits';
import { squadManager } from '@/teams/SquadManager';
import { resolvePhysique, type PhysiqueArchetypeId, type PlayerGender } from './physiques';

export type UmpireSignalKind = 'none' | 'wide' | 'no_ball' | 'four' | 'six' | 'out';

export interface PitchPlayersHandle {
  group: THREE.Group;
  hasActivePlayers(): boolean;
  getActivePlayerCount(): number;
  getKitFormat(): MatchFormat;
  setKitFormat(format: MatchFormat): void;
  setMatchTeams(battingTeamId: string, bowlingTeamId: string): void;
  setSquadGender(gender: PlayerGender): void;
  getSquadGender(): PlayerGender;
  triggerAnimationState(state: CricketAnimationState, slot?: PlayerSlotId): void;
  triggerBatterShot(shot: CricketAnimationState): void;
  triggerBowlerAction(style?: 'pace' | 'spin'): void;
  setBowlerPositionZ(z: number, running?: boolean, speedScale?: number): void;
  resetBowlerPosition(): void;
  walkBowlerBackToMark(): void;
  setBowlerBallInHandVisible(visible: boolean): void;
  updateNonStrikerBackup(progress01: number): void;
  triggerFielderReaction(ballX?: number, ballZ?: number, isBoundary?: boolean): void;
  triggerKeeperCatch(): void;
  updateKeeperTrack(ballX: number, isSpin: boolean): void;
  triggerBatterRunBurst(runs: number): void;
  triggerUmpireSignal(signal: UmpireSignalKind): void;
  applyFieldFormation(formationId: FieldFormationId): void;
  setRunnerSpeed(speedMetersPerSec: number): void;
  triggerCelebration(): void;
  setSkeletonVisible(visible: boolean): void;
  getStrikerBatWorldState(): BatTransformSample | null;
  setTimeOfDay(preset: TimeOfDayPreset): void;
  update(elapsedSeconds: number, dt: number): void;
  dispose(): void;
}

interface PitchSlotDef {
  id: PlayerSlotId;
  pos: [number, number, number];
  rotY: number;
  defaultState: CricketAnimationState;
  malePhysique: PhysiqueArchetypeId;
  femalePhysique: PhysiqueArchetypeId;
  roleTint?: string;
}

const FIELDER_SLOT_IDS: PlayerSlotId[] = [
  'fielder_slip',
  'fielder_gully',
  'fielder_point',
  'fielder_cover',
  'fielder_midoff',
  'fielder_midon',
  'fielder_midwicket',
  'fielder_squareleg',
  'fielder_fineleg',
];

const PITCH_SLOTS: PitchSlotDef[] = [
  {
    id: 'striker',
    pos: [-0.36, 0.055, 8.75],
    // Side-on international batting stance (mirrored automatically for left-handers!)
    rotY: Math.PI * 0.54,
    defaultState: 'batting_stance',
    malePhysique: 'lean_batsman',
    femalePhysique: 'female_batsman',
  },
  {
    id: 'nonstriker',
    pos: [1.05, 0.055, -8.9],
    rotY: Math.PI * 0.08,
    defaultState: 'ready_position',
    malePhysique: 'muscular_hitter',
    femalePhysique: 'female_allrounder',
  },
  {
    id: 'bowler',
    pos: [-1.1, 0.055, -13.6],
    rotY: 0.08,
    defaultState: 'idle',
    malePhysique: 'tall_pace_bowler',
    femalePhysique: 'female_pace_bowler',
    roleTint: '#d63e45',
  },
  {
    id: 'wicketkeeper',
    pos: [0.18, 0.055, 13.8],
    rotY: Math.PI,
    defaultState: 'catching',
    malePhysique: 'agile_keeper',
    femalePhysique: 'female_keeper',
    roleTint: '#d63e45',
  },
  // All 9 outfielders (populated from Powerplay formation defaults + real Playing XI identities!)
  {
    id: 'fielder_slip',
    pos: [2.6, 0.0, 12.0],
    rotY: Math.PI * 0.85,
    defaultState: 'catching',
    malePhysique: 'lean_batsman',
    femalePhysique: 'female_batsman',
    roleTint: '#d63e45',
  },
  {
    id: 'fielder_gully',
    pos: [17.0, 0.0, 6.0],
    rotY: -Math.PI * 0.45,
    defaultState: 'catching',
    malePhysique: 'agile_keeper',
    femalePhysique: 'female_keeper',
    roleTint: '#d63e45',
  },
  {
    id: 'fielder_point',
    pos: [22.0, 0.0, -7.0],
    rotY: -Math.PI * 0.65,
    defaultState: 'ready_position',
    malePhysique: 'strong_allrounder',
    femalePhysique: 'female_allrounder',
    roleTint: '#d63e45',
  },
  {
    id: 'fielder_cover',
    pos: [12.0, 0.0, -19.0],
    rotY: -Math.PI * 0.2,
    defaultState: 'ready_position',
    malePhysique: 'strong_allrounder',
    femalePhysique: 'female_allrounder',
    roleTint: '#d63e45',
  },
  {
    id: 'fielder_midoff',
    pos: [-12.0, 0.0, -19.0],
    rotY: Math.PI * 0.2,
    defaultState: 'ready_position',
    malePhysique: 'athletic_spinner',
    femalePhysique: 'female_batsman',
    roleTint: '#d63e45',
  },
  {
    id: 'fielder_midon',
    pos: [-20.0, 0.0, -4.0],
    rotY: Math.PI * 0.6,
    defaultState: 'ready_position',
    malePhysique: 'muscular_hitter',
    femalePhysique: 'female_pace_bowler',
    roleTint: '#d63e45',
  },
  {
    id: 'fielder_midwicket',
    pos: [-19.0, 0.0, 8.0],
    rotY: Math.PI * 0.45,
    defaultState: 'ready_position',
    malePhysique: 'lean_batsman',
    femalePhysique: 'female_allrounder',
    roleTint: '#d63e45',
  },
  {
    id: 'fielder_squareleg',
    pos: [-26.0, 0.0, 32.0],
    rotY: Math.PI * 0.78,
    defaultState: 'ready_position',
    malePhysique: 'athletic_spinner',
    femalePhysique: 'female_batsman',
    roleTint: '#d63e45',
  },
  {
    id: 'fielder_fineleg',
    pos: [30.0, 0.0, 34.0],
    rotY: -Math.PI * 0.78,
    defaultState: 'ready_position',
    malePhysique: 'tall_pace_bowler',
    femalePhysique: 'female_pace_bowler',
    roleTint: '#d63e45',
  },
  {
    id: 'umpire',
    // Positioned cleanly behind bowler stumps & slightly off middle line so Bowl camera is never blocked!
    pos: [0.52, 0.055, -12.6],
    rotY: 0,
    defaultState: 'idle',
    malePhysique: 'strong_allrounder',
    femalePhysique: 'female_allrounder',
    roleTint: '#1f2937',
  },
];

interface ActivePlayerEntry {
  slot: PitchSlotDef;
  assetId: string;
  root: THREE.Group;
  model: THREE.Group;
  anim: PlayerAnimationController;
  skeletonHelper: THREE.SkeletonHelper | null;
  equipment: AttachedEquipmentHandle | null;
  jerseyDecal: { group: THREE.Group; dispose(): void } | null;
  defaultBat: CricketBatHandle | null;
  equippedBatObj: THREE.Object3D | null;
  bowlerBallMesh: THREE.Mesh | null;
  bones: Partial<Record<CanonicalBoneId, THREE.Bone>>;
  targetPos?: THREE.Vector3;
  homePos?: THREE.Vector3;
  chasePhase?: 'idle' | 'chasing' | 'returning';
  isLeftHanded?: boolean;
  isMoving?: boolean;
}

/**
 * Applies authentic team-specific jersey & trouser fabric PBR maps (cached per team:format)
 * plus optional chest crest / back jersey number decals onto Spine2_04.
 * Umpire receives a crisp neutral official dark charcoal kit.
 */
function applyTeamKitMaterial(
  model: THREE.Group,
  bones: Partial<Record<CanonicalBoneId, THREE.Bone>>,
  teamId: string,
  format: MatchFormat,
  isUmpire: boolean,
  jerseyNumber: number | null,
  playerSurname?: string,
): { group: THREE.Group; dispose(): void } | null {
  const texPair = isUmpire ? null : getTeamJerseyTextures(teamId, format);
  const kit = isUmpire ? null : getTeamKitPalette(teamId, format);
  const team = isUmpire ? null : getTeamKit(teamId);

  model.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const nameStr = `${mesh.name} ${(mesh.material as THREE.Material)?.name || ''}`;
    const isTop = /Outfit_Top/i.test(nameStr);
    const isBottom = /Outfit_Bottom/i.test(nameStr);
    if (!isTop && !isBottom) return;

    const srcMat = mesh.material as THREE.MeshStandardMaterial;
    const mat = srcMat.clone();

    if (isUmpire) {
      mat.map = null;
      mat.color.set('#1f2937');
      mat.roughness = 0.84;
    } else if (texPair) {
      mat.color.set('#ffffff');
      mat.map = isTop ? texPair.topMap : texPair.bottomMap;
      mat.bumpMap = texPair.bumpMap;
      mat.bumpScale = 0.008;
      mat.roughness = 0.78;
      mat.metalness = 0.02;
    }
    mat.needsUpdate = true;
    mesh.material = mat;
  });

  // Mount crisp chest crest + back jersey number decals onto Spine2_04 (only for team players)
  if (!isUmpire && team && kit && bones.chest) {
    const decal = createTorsoJerseyDecals(
      team,
      kit,
      jerseyNumber ?? 10,
      playerSurname,
    );
    // Compensate for Spine2_04 rest scale/world orientation cleanly
    bones.chest.updateWorldMatrix(true, false);
    const wScale = new THREE.Vector3();
    bones.chest.getWorldScale(wScale);
    const inv = wScale.y > 0.001 ? 1 / wScale.y : 1;
    decal.group.scale.setScalar(inv);
    bones.chest.add(decal.group);
    return decal;
  }

  return null;
}

/**
 * Real GLB-driven Pitch Players Manager powered by `PlayerAnimationController`
 * (`THREE.AnimationMixer` + `AnimationAction` + cached reusable `AnimationClip` assets).
 */
export function buildPitchPlayers(initialFormat: MatchFormat = 'T20'): PitchPlayersHandle {
  const group = new THREE.Group();
  group.name = 'pitch_players';

  let currentFormat: MatchFormat = initialFormat;
  let battingTeamId = squadManager.getBattingTeamId();
  let bowlingTeamId = squadManager.getBowlingTeamId();
  let currentGender: PlayerGender = 'male';
  let skeletonVisible = false;
  let disposed = false;

  const parsedAssetCache = new Map<string, LoadedGltfAsset>();
  const inFlightLoads = new Map<string, Promise<LoadedGltfAsset | null>>();
  const activeEntries = new Map<PlayerSlotId, ActivePlayerEntry>();
  let activeUmpireSignal: UmpireSignalKind = 'none';
  let umpireSignalTimer = 0;
  let batterRunTimer = 0;
  let bowlerWalkingBack = false;
  let syncGeneration = 0;

  // Shared cheap radial contact shadow blob under every player (keeps feet grounded even on LOW!)
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 64;
  shadowCanvas.height = 64;
  const sCtx = shadowCanvas.getContext('2d');
  if (sCtx) {
    const g = sCtx.createRadialGradient(32, 32, 4, 32, 32, 30);
    g.addColorStop(0, 'rgba(0,0,0,0.48)');
    g.addColorStop(0.55, 'rgba(0,0,0,0.22)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    sCtx.fillStyle = g;
    sCtx.fillRect(0, 0, 64, 64);
  }
  const contactShadowTex = new THREE.CanvasTexture(shadowCanvas);
  const contactShadowGeo = new THREE.PlaneGeometry(0.95, 0.95);
  contactShadowGeo.rotateX(-Math.PI / 2);
  const contactShadowMat = new THREE.MeshBasicMaterial({
    map: contactShadowTex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });

  // Balanced Softbox Key Light illuminating striker without blowing out white pads/pitch
  const softboxKey = new THREE.PointLight('#fff4e3', 12, 22, 1.6);
  softboxKey.name = 'player_softbox_key_light';
  softboxKey.position.set(3.2, 4.6, 11.4);
  group.add(softboxKey);

  // Cool rim fill sculpting shoulder/helmet silhouette
  const softboxRim = new THREE.PointLight('#9ed2ff', 9, 18, 1.6);
  softboxRim.name = 'player_softbox_rim_light';
  softboxRim.position.set(-3.4, 3.2, 6.2);
  group.add(softboxRim);

  const removeEntry = (slotId: PlayerSlotId) => {
    const entry = activeEntries.get(slotId);
    if (!entry) return;
    entry.anim.dispose();
    entry.equipment?.dispose();
    entry.jerseyDecal?.dispose();
    entry.defaultBat?.dispose();
    if (entry.skeletonHelper) {
      group.remove(entry.skeletonHelper);
      entry.skeletonHelper.dispose();
    }
    group.remove(entry.root);
    // Detach shared contact shadow blob BEFORE disposeObject3D so sibling players keep their geometry/material!
    const sharedBlob = entry.root.getObjectByName(`contact_shadow_${slotId}`);
    if (sharedBlob) entry.root.remove(sharedBlob);
    disposeObject3D(entry.root);
    activeEntries.delete(slotId);
  };

  const getOrLoadAsset = async (assetId: string): Promise<LoadedGltfAsset | null> => {
    const cached = parsedAssetCache.get(assetId);
    if (cached) return cached;

    const existingPromise = inFlightLoads.get(assetId);
    if (existingPromise) return existingPromise;

    const loadTask = (async () => {
      const meta = assetRegistry.getAsset(assetId);
      if (!meta) return null;
      const buffer = await assetRegistry.loadBinary(assetId);
      if (!buffer) return null;
      const loaded = await parseGltfFromBuffer(buffer, meta.category);
      parsedAssetCache.set(assetId, loaded);
      return loaded;
    })();

    inFlightLoads.set(assetId, loadTask);
    try {
      return await loadTask;
    } finally {
      inFlightLoads.delete(assetId);
    }
  };

  const curlGripFingers = (model: THREE.Group) => {
    const curlEuler = new THREE.Euler(0.95, 0, 0, 'XYZ');
    const curlQuat = new THREE.Quaternion().setFromEuler(curlEuler);
    const rightThumbQuat = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(0.45, 0.35, -0.45, 'XYZ'),
    );
    const leftThumbQuat = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(0.45, -0.35, 0.45, 'XYZ'),
    );
    model.traverse((obj) => {
      if (!(obj as THREE.Bone).isBone) return;
      if (/^(Right|Left)Hand(Index|Middle|Ring|Pinky)[123]_/i.test(obj.name)) {
        obj.quaternion.multiply(curlQuat);
      } else if (/^RightHandThumb[12]_/i.test(obj.name)) {
        obj.quaternion.multiply(rightThumbQuat);
      } else if (/^LeftHandThumb[12]_/i.test(obj.name)) {
        obj.quaternion.multiply(leftThumbQuat);
      }
    });
  };

  const attachEquipmentIfAssigned = async (
    model: THREE.Group,
    slot: PitchSlotDef,
    bones: Partial<Record<CanonicalBoneId, THREE.Bone>>,
    gen: number,
  ): Promise<{ defaultBat: CricketBatHandle | null; equippedBatObj: THREE.Object3D | null }> => {
    const assignments = assetRegistry.getAssignments();
    let defaultBat: CricketBatHandle | null = null;
    let equippedBatObj: THREE.Object3D | null = null;

    if ((slot.id === 'striker' || slot.id === 'nonstriker') && bones.rightHand) {
      model.updateMatrixWorld(true);
      const handWorldScale = new THREE.Vector3();
      bones.rightHand.getWorldScale(handWorldScale);
      const invScale = handWorldScale.y > 0.001 ? 1 / handWorldScale.y : 1;

      const socket = new THREE.Group();
      socket.name = 'equipped_bat_socket';
      // Exact palm center inside RightHand_036; bat +Y (toe->handle) aligned to RightHand +X (across palm!)
      socket.position.set(0.0, 0.068, 0.022);
      socket.rotation.set(0, 0, -Math.PI * 0.5);
      socket.scale.setScalar(invScale);

      if (assignments.equipment.bat) {
        const batAsset = await getOrLoadAsset(assignments.equipment.bat);
        if (disposed || gen !== syncGeneration) {
          return { defaultBat: null, equippedBatObj: null };
        }
        if (batAsset) {
          const normalizedBat = normalizeCricketBatAsset(batAsset.scene, 0.86, true);
          socket.add(normalizedBat);
          bones.rightHand.add(socket);
          curlGripFingers(model);
          equippedBatObj = socket;
        }
      }
      if (!equippedBatObj) {
        defaultBat = createCricketBatMesh(0.86);
        defaultBat.group.position.set(0, -0.72, 0);
        socket.add(defaultBat.group);
        bones.rightHand.add(socket);
        curlGripFingers(model);
        equippedBatObj = socket;
      }
    }

    if (
      assignments.equipment.helmet &&
      (slot.id === 'striker' || slot.id === 'nonstriker' || slot.id === 'wicketkeeper') &&
      bones.head
    ) {
      const helmetAsset = await getOrLoadAsset(assignments.equipment.helmet);
      if (disposed || gen !== syncGeneration || !helmetAsset) {
        return { defaultBat, equippedBatObj };
      }
      const builtinHelmet = bones.head.getObjectByName('cricket_helmet_socket');
      if (builtinHelmet) builtinHelmet.visible = false;
      const helmetClone = cloneGltfInstance(helmetAsset.scene);
      normalizeModelTransform(helmetClone, 0.28);
      helmetClone.name = 'equipped_helmet_glb';
      bones.head.add(helmetClone);
    }

    return { defaultBat, equippedBatObj };
  };

  const applyExternalAnimations = async (anim: PlayerAnimationController, gen: number) => {
    const animAssignments = assetRegistry.getAssignments().animations;
    for (const [state, animAssetId] of Object.entries(animAssignments) as Array<
      [CricketAnimationState, string | undefined]
    >) {
      if (!animAssetId) continue;
      const animAsset = await getOrLoadAsset(animAssetId);
      if (disposed || gen !== syncGeneration || !animAsset || animAsset.animations.length === 0) {
        continue;
      }
      anim.registerExternalClip(state, animAsset.animations[0]);
    }
  };

  const syncFromRegistry = async () => {
    const gen = ++syncGeneration;
    const assignments = assetRegistry.getAssignments();
    const activeInfo = squadManager.getActiveOnPitchInfo();
    const bowlXI = squadManager.getPlayingXI(bowlingTeamId);
    const reservedIds = new Set(
      [activeInfo.bowler?.id, activeInfo.keeper?.id].filter(Boolean) as string[],
    );
    const otherFielders = bowlXI.filter((p) => !reservedIds.has(p.id));
    const usedTeamNumbers = new Set<number>();

    const getUniqueNumber = (preferred: number | null | undefined, fallbackStart: number): number => {
      if (preferred && preferred > 0 && !usedTeamNumbers.has(preferred)) {
        usedTeamNumbers.add(preferred);
        return preferred;
      }
      let n = fallbackStart;
      while (usedTeamNumbers.has(n)) n++;
      usedTeamNumbers.add(n);
      return n;
    };

    const sharedFielderAsset =
      assignments.players.fielder_cover ??
      assignments.players.fielder_midoff ??
      assignments.players.striker ??
      null;

    for (let idx = 0; idx < PITCH_SLOTS.length; idx++) {
      const slot = PITCH_SLOTS[idx];
      const overrideId =
        slot.id === 'striker'
          ? activeInfo.strikerModelId
          : slot.id === 'bowler'
            ? activeInfo.bowlerModelId
            : null;
      const isFielderSlot = FIELDER_SLOT_IDS.includes(slot.id);
      const assignedId =
        overrideId ??
        assignments.players[slot.id] ??
        (isFielderSlot ? sharedFielderAsset : null);
      if (!assignedId) {
        removeEntry(slot.id);
        continue;
      }

      const existing = activeEntries.get(slot.id);
      if (existing && existing.assetId === assignedId) {
        await applyExternalAnimations(existing.anim, gen);
        continue;
      }

      removeEntry(slot.id);

      try {
        const loaded = await getOrLoadAsset(assignedId);
        if (disposed || gen !== syncGeneration || !loaded) continue;

        const root = new THREE.Group();
        root.name = `player_slot_${slot.id}`;
        const model = cloneGltfInstance(loaded.scene);

        const physique = resolvePhysique(
          currentGender === 'female' ? slot.femalePhysique : slot.malePhysique,
        );
        const targetHeight = 1.82 * physique.heightScale;
        normalizeModelTransform(model, targetHeight);

        const { bones } = detectCanonicalBones(model);

        const isUmpire = slot.id === 'umpire';
        const isBattingSide = slot.id === 'striker' || slot.id === 'nonstriker';
        const slotTeamId = isBattingSide ? battingTeamId : bowlingTeamId;
        const fIdx = FIELDER_SLOT_IDS.indexOf(slot.id);
        const slotPlayerRec =
          slot.id === 'striker'
            ? activeInfo.striker
            : slot.id === 'nonstriker'
              ? activeInfo.nonstriker
              : slot.id === 'bowler'
                ? activeInfo.bowler
                : slot.id === 'wicketkeeper'
                  ? activeInfo.keeper
                  : fIdx >= 0
                    ? otherFielders[fIdx] ?? null
                    : null;
        const surname = slotPlayerRec
          ? slotPlayerRec.fullName.trim().split(/\s+/).slice(-1)[0]
          : undefined;
        const num = isUmpire
          ? null
          : getUniqueNumber(slotPlayerRec?.jerseyNumber, 10 + idx);
        const jerseyDecal = applyTeamKitMaterial(
          model,
          bones,
          slotTeamId,
          currentFormat,
          isUmpire,
          num,
          surname,
        );

        // Capture exact rest-pose world matrices BEFORE root yaw or mixer playback!
        const slotRole: Parameters<typeof attachFullCricketEquipment>[2]['role'] =
          slot.id === 'striker' || slot.id === 'nonstriker' || slot.id === 'wicketkeeper' || slot.id === 'bowler' || slot.id === 'umpire'
            ? slot.id
            : 'fielder';
        const teamRole: 'batting' | 'fielding' = isBattingSide ? 'batting' : 'fielding';
        const equipment = attachFullCricketEquipment(model, bones, {
          role: slotRole,
          format: currentFormat,
          teamRole,
        });
        if (!isUmpire) {
          const kit = getTeamKitPalette(slotTeamId, currentFormat);
          equipment.applyPalette({
            helmetShell: kit.helmet,
            accent: kit.accent,
            padBase: kit.pads,
            gloveBase: kit.gloves,
            shoeAccent: kit.primary === '#f1f3f0' || kit.primary === '#f2f3f0' ? kit.accent : kit.primary,
            strapColor: '#111827',
          });
        }

        // Build PlayerAnimationController while the rig is still in pure rest pose
        const anim = new PlayerAnimationController(model, bones, loaded.animations);
        anim.setBaseState(slot.defaultState);
        await applyExternalAnimations(anim, gen);

        const { defaultBat, equippedBatObj } = await attachEquipmentIfAssigned(
          model,
          slot,
          bones,
          gen,
        );

        if (disposed || gen !== syncGeneration) {
          equipment.dispose();
          defaultBat?.dispose();
          anim.dispose();
          disposeObject3D(root);
          continue;
        }

        const isLeftHanded =
          slot.id === 'striker' && Boolean(slotPlayerRec && /left/i.test(slotPlayerRec.battingStyle));
        root.add(model);
        root.position.set(
          isLeftHanded ? -slot.pos[0] : slot.pos[0],
          slot.pos[1],
          slot.pos[2],
        );
        root.rotation.y = isLeftHanded ? -slot.rotY : slot.rotY;

        anim.playState(slot.defaultState, 0.15);
        // Subtle phase offset so cloned fielders never breathe in lockstep
        anim.update((idx * 0.37) % 1.2);

        let skeletonHelper: THREE.SkeletonHelper | null = null;
        if (loaded.validation.hasSkeleton) {
          skeletonHelper = new THREE.SkeletonHelper(model);
          skeletonHelper.visible = skeletonVisible;
          group.add(skeletonHelper);
        }

        // Ground contact shadow blob (1 shared geometry + texture across all 14 people!)
        const blob = new THREE.Mesh(contactShadowGeo, contactShadowMat);
        blob.position.set(0, 0.012, 0);
        blob.name = `contact_shadow_${slot.id}`;
        root.add(blob);

        // Visible ball-in-hand prop on bowler's right hand during run-up (hidden at release!)
        let bowlerBallMesh: THREE.Mesh | null = null;
        if (slot.id === 'bowler' && bones.rightHand) {
          const bGeo = new THREE.SphereGeometry(0.038, 12, 10);
          const bMat = new THREE.MeshStandardMaterial({
            color: currentFormat === 'TEST' ? '#b91c1c' : '#f8fafc',
            roughness: 0.34,
          });
          bowlerBallMesh = new THREE.Mesh(bGeo, bMat);
          bowlerBallMesh.position.set(0, 0.068, 0.025);
          bowlerBallMesh.visible = false;
          bones.rightHand.add(bowlerBallMesh);
        }

        group.add(root);
        activeEntries.set(slot.id, {
          slot,
          assetId: assignedId,
          root,
          model,
          anim,
          skeletonHelper,
          equipment,
          jerseyDecal,
          defaultBat,
          equippedBatObj,
          bowlerBallMesh,
          bones,
          isLeftHanded,
          homePos: new THREE.Vector3(root.position.x, root.position.y, root.position.z),
          targetPos: new THREE.Vector3(root.position.x, root.position.y, root.position.z),
          chasePhase: 'idle',
          isMoving: false,
        });
      } catch (err) {
        console.warn(`[ZONK] Failed to mount assigned GLB for slot "${slot.id}":`, err);
      }
    }
  };

  const unsub = assetRegistry.onChange(() => {
    for (const id of Array.from(parsedAssetCache.keys())) {
      if (!assetRegistry.getAsset(id)) {
        parsedAssetCache.delete(id);
      }
    }
    void syncFromRegistry();
  });

  void syncFromRegistry();

  return {
    group,
    hasActivePlayers(): boolean {
      return activeEntries.size > 0;
    },
    getActivePlayerCount(): number {
      return activeEntries.size;
    },
    getKitFormat(): MatchFormat {
      return currentFormat;
    },
    setKitFormat(format: MatchFormat): void {
      if (currentFormat === format) return;
      currentFormat = format;
      for (const slotId of Array.from(activeEntries.keys())) {
        removeEntry(slotId);
      }
      void syncFromRegistry();
    },
    setMatchTeams(nextBattingTeamId: string, nextBowlingTeamId: string): void {
      battingTeamId = nextBattingTeamId;
      bowlingTeamId = nextBowlingTeamId;
      for (const slotId of Array.from(activeEntries.keys())) {
        removeEntry(slotId);
      }
      void syncFromRegistry();
    },
    getSquadGender(): PlayerGender {
      return currentGender;
    },
    setSquadGender(gender: PlayerGender): void {
      if (currentGender === gender) return;
      currentGender = gender;
      for (const entry of activeEntries.values()) {
        const phys = resolvePhysique(
          gender === 'female' ? entry.slot.femalePhysique : entry.slot.malePhysique,
        );
        entry.model.scale.set(1, 1, 1);
        normalizeModelTransform(entry.model, 1.82 * phys.heightScale);
      }
    },
    triggerAnimationState(state: CricketAnimationState, slot?: PlayerSlotId): void {
      const entry = slot
        ? activeEntries.get(slot)
        : activeEntries.get('striker') ?? Array.from(activeEntries.values())[0];
      if (!entry) return;
      // Keep looping base state consistent when user switches between Idle / Stance / Ready / Walk / Run
      if (
        state === 'idle' ||
        state === 'batting_stance' ||
        state === 'batting' ||
        state === 'ready_position' ||
        state === 'walk' ||
        state === 'run' ||
        state === 'catching'
      ) {
        entry.anim.setBaseState(state === 'batting' ? 'batting_stance' : state);
      } else {
        entry.anim.setBaseState('batting_stance');
      }
      entry.anim.playState(state, 0.22);
    },
    triggerBatterShot(shot: CricketAnimationState): void {
      const striker = activeEntries.get('striker');
      if (!striker) return;
      striker.anim.setBaseState('batting_stance');
      striker.anim.playState(shot, 0.16);
    },
    triggerBowlerAction(style: 'pace' | 'spin' = 'pace'): void {
      const bowler = activeEntries.get('bowler');
      if (!bowler) return;
      bowler.anim.setBaseState('idle');
      bowler.anim.setSpeed(style === 'spin' ? 1.0 : 1.15);
      bowler.anim.playState(style === 'spin' ? 'bowling_spin' : 'bowling', 0.14);
    },
    setBowlerPositionZ(z: number, running = false, speedScale = 1.2): void {
      const bowler = activeEntries.get('bowler');
      if (!bowler) return;
      if (bowlerWalkingBack) {
        bowlerWalkingBack = false;
        bowler.root.position.x = bowler.slot.pos[0];
        bowler.root.rotation.y = bowler.slot.rotY;
      }
      bowler.root.position.z = z;
      if (running) {
        const animState: CricketAnimationState = speedScale > 1.0 ? 'run' : 'walk';
        bowler.anim.setBaseState(animState);
        bowler.anim.setSpeed(speedScale);
        bowler.anim.playState(animState, 0.16);
      }
    },
    resetBowlerPosition(): void {
      const bowler = activeEntries.get('bowler');
      if (!bowler) return;
      bowlerWalkingBack = false;
      bowler.root.position.set(bowler.slot.pos[0], bowler.slot.pos[1], bowler.slot.pos[2]);
      bowler.root.rotation.y = bowler.slot.rotY;
      if (bowler.bowlerBallMesh) bowler.bowlerBallMesh.visible = false;
      bowler.anim.setSpeed(1.0);
      bowler.anim.setBaseState('idle');
      bowler.anim.playState('idle', 0.25);
    },
    walkBowlerBackToMark(): void {
      const bowler = activeEntries.get('bowler');
      if (!bowler) return;
      bowlerWalkingBack = true;
      if (bowler.bowlerBallMesh) bowler.bowlerBallMesh.visible = true;
      bowler.anim.setSpeed(0.9);
      bowler.anim.playState('walk', 0.22);
    },
    setBowlerBallInHandVisible(visible: boolean): void {
      const bowler = activeEntries.get('bowler');
      if (bowler?.bowlerBallMesh) bowler.bowlerBallMesh.visible = visible;
    },
    updateNonStrikerBackup(progress01: number): void {
      const ns = activeEntries.get('nonstriker');
      if (!ns || batterRunTimer > 0) return;
      const u = THREE.MathUtils.clamp(progress01, 0, 1);
      ns.root.position.z = THREE.MathUtils.lerp(ns.slot.pos[2], ns.slot.pos[2] + 1.05, u);
    },
    triggerFielderReaction(ballX?: number, ballZ?: number, isBoundary?: boolean): void {
      if (ballX === undefined || ballZ === undefined) {
        for (const id of FIELDER_SLOT_IDS) {
          activeEntries.get(id)?.anim.playState('catching', 0.2);
        }
        return;
      }
      // Dispatch the nearest outfielder to actually sprint toward the ball interception point!
      let nearestEntry: ActivePlayerEntry | null = null;
      let nearestDist = Infinity;
      for (const id of FIELDER_SLOT_IDS) {
        const entry = activeEntries.get(id);
        if (!entry) continue;
        const d = Math.hypot(entry.root.position.x - ballX, entry.root.position.z - ballZ);
        if (d < nearestDist) {
          nearestDist = d;
          nearestEntry = entry;
        }
      }
      if (nearestEntry) {
        if (!nearestEntry.targetPos) nearestEntry.targetPos = nearestEntry.root.position.clone();
        const tx = THREE.MathUtils.clamp(ballX, -58, 58);
        const tz = THREE.MathUtils.clamp(ballZ, -64, 64);
        nearestEntry.targetPos.set(tx, 0.0, tz);
        nearestEntry.chasePhase = 'chasing';
        if (isBoundary && nearestDist > 9) {
          nearestEntry.anim.playState('diving', 0.14);
        } else {
          nearestEntry.anim.setSpeed(1.25);
          nearestEntry.anim.playState('run', 0.14);
        }
      }
    },
    triggerKeeperCatch(): void {
      activeEntries.get('wicketkeeper')?.anim.playState('catching', 0.16);
    },
    updateKeeperTrack(ballX: number, isSpin: boolean): void {
      const keeper = activeEntries.get('wicketkeeper');
      if (!keeper) return;
      const desiredX = THREE.MathUtils.clamp(ballX * 0.72, -1.65, 1.65);
      const desiredZ = isSpin ? 11.4 : 13.8; // Stand up to spin, back to pace!
      keeper.root.position.x = THREE.MathUtils.lerp(keeper.root.position.x, desiredX, 0.12);
      keeper.root.position.z = THREE.MathUtils.lerp(keeper.root.position.z, desiredZ, 0.08);
    },
    triggerBatterRunBurst(runs: number): void {
      if (runs <= 0) return;
      batterRunTimer = Math.min(2.4, 0.9 + runs * 0.45);
      for (const id of ['striker', 'nonstriker'] as PlayerSlotId[]) {
        const p = activeEntries.get(id);
        if (!p) continue;
        p.anim.setSpeed(1.25);
        p.anim.playState('run', 0.14);
      }
    },
    triggerUmpireSignal(signal: UmpireSignalKind): void {
      activeUmpireSignal = signal;
      umpireSignalTimer = signal === 'none' ? 0 : 1.7;
    },
    applyFieldFormation(formationId: FieldFormationId): void {
      const form = FIELD_FORMATIONS[formationId];
      if (!form) return;
      const striker = activeEntries.get('striker');
      const mirrorX = striker?.isLeftHanded ? -1 : 1;
      FIELDER_SLOT_IDS.forEach((slotId, idx) => {
        const entry = activeEntries.get(slotId);
        const spot = form.spots[idx];
        if (!entry || !spot) return;
        const tx = spot.x * mirrorX;
        if (!entry.targetPos) entry.targetPos = entry.root.position.clone();
        if (!entry.homePos) entry.homePos = entry.root.position.clone();
        entry.homePos.set(tx, 0.0, spot.z);
        entry.targetPos.set(tx, 0.0, spot.z);
        entry.chasePhase = 'idle';
        // Close catching positions use deep crouch ('catching'), others use athletic 'ready_position'
        const isCloseCatcher = /slip|gully|short leg|silly point/i.test(spot.role);
        entry.anim.setBaseState(isCloseCatcher ? 'catching' : 'ready_position');
        entry.slot = { ...entry.slot, defaultState: isCloseCatcher ? 'catching' : 'ready_position' };
      });
    },
    setRunnerSpeed(speedMetersPerSec: number): void {
      const state: CricketAnimationState =
        speedMetersPerSec > 2.2 ? 'run' : speedMetersPerSec > 0.3 ? 'walk' : 'batting_stance';
      const speedScale = Math.max(0.6, Math.min(2.0, speedMetersPerSec / 4.5));
      for (const id of ['striker', 'nonstriker'] as PlayerSlotId[]) {
        const p = activeEntries.get(id);
        if (!p) continue;
        p.anim.setBaseState(state);
        p.anim.setSpeed(state === 'batting_stance' ? 1.0 : speedScale);
        p.anim.playState(state, 0.22);
      }
    },
    triggerCelebration(): void {
      for (const entry of activeEntries.values()) {
        if (entry.slot.id !== 'umpire') {
          entry.anim.playState('celebration', 0.22);
        }
      }
    },
    setSkeletonVisible(visible: boolean): void {
      skeletonVisible = visible;
      for (const entry of activeEntries.values()) {
        if (entry.skeletonHelper) entry.skeletonHelper.visible = visible;
      }
    },
    getStrikerBatWorldState(): BatTransformSample | null {
      const striker = activeEntries.get('striker');
      if (!striker) return null;
      const batObj = striker.equippedBatObj ?? striker.defaultBat?.group ?? null;
      if (!batObj) return null;
      batObj.updateWorldMatrix(true, false);
      const center = new THREE.Vector3();
      const quat = new THREE.Quaternion();
      const scale = new THREE.Vector3();
      batObj.matrixWorld.decompose(center, quat, scale);
      // Offset from grip origin down toward sweet spot of willow blade
      const bladeOffset = new THREE.Vector3(0, -0.34, 0).applyQuaternion(quat);
      center.add(bladeOffset);
      const faceNormal = new THREE.Vector3(0, 0, -1).applyQuaternion(quat).normalize();
      return {
        center,
        quaternion: quat,
        halfExtents: DEFAULT_BAT_HALF_EXTENTS.clone(),
        faceNormal,
      };
    },
    setTimeOfDay(preset: TimeOfDayPreset): void {
      if (preset === 'night') {
        softboxKey.intensity = 12;
        softboxRim.intensity = 9;
      } else if (preset === 'morning') {
        softboxKey.intensity = 10;
        softboxRim.intensity = 7;
      } else {
        softboxKey.intensity = 8;
        softboxRim.intensity = 5;
      }
    },
    update(_elapsedSeconds: number, dt: number): void {
      // Smooth non-teleporting bowler walk-back to bowling mark!
      if (bowlerWalkingBack) {
        const bowler = activeEntries.get('bowler');
        if (bowler) {
          const dx = bowler.slot.pos[0] - bowler.root.position.x;
          const dz = bowler.slot.pos[2] - bowler.root.position.z;
          const dist = Math.hypot(dx, dz);
          if (dist > 0.18) {
            const step = Math.min(dist, dt * 3.4);
            bowler.root.position.x += (dx / dist) * step;
            bowler.root.position.z += (dz / dist) * step;
            bowler.root.rotation.y = Math.atan2(dx, dz);
          } else {
            bowlerWalkingBack = false;
            bowler.root.position.set(bowler.slot.pos[0], bowler.slot.pos[1], bowler.slot.pos[2]);
            bowler.root.rotation.y = bowler.slot.rotY;
            bowler.anim.setSpeed(1.0);
            bowler.anim.playState('idle', 0.22);
          }
        }
      }

      // Coordinated running between wickets along parallel non-colliding lanes!
      if (batterRunTimer > 0) {
        batterRunTimer = Math.max(0, batterRunTimer - dt);
        const striker = activeEntries.get('striker');
        const nonStriker = activeEntries.get('nonstriker');
        if (striker && nonStriker) {
          if (batterRunTimer > 0) {
            const p = 1 - Math.abs((batterRunTimer % 1.1) - 0.55) / 0.55;
            striker.root.position.x = -0.82;
            striker.root.position.z = THREE.MathUtils.lerp(8.75, -8.5, p * 0.48);
            nonStriker.root.position.x = 0.88;
            nonStriker.root.position.z = THREE.MathUtils.lerp(-8.9, 8.5, p * 0.48);
          } else {
            // Smooth return to creases & ready stances
            striker.root.position.set(
              striker.isLeftHanded ? -striker.slot.pos[0] : striker.slot.pos[0],
              striker.slot.pos[1],
              striker.slot.pos[2],
            );
            striker.anim.setSpeed(1.0);
            striker.anim.playState('batting_stance', 0.22);
            nonStriker.root.position.set(
              nonStriker.slot.pos[0],
              nonStriker.slot.pos[1],
              nonStriker.slot.pos[2],
            );
            nonStriker.anim.setSpeed(1.0);
            nonStriker.anim.playState('ready_position', 0.22);
          }
        }
      }

      for (const entry of activeEntries.values()) {
        // Smooth, non-teleporting fielder movement + throw + return to position!
        if (entry.targetPos && FIELDER_SLOT_IDS.includes(entry.slot.id)) {
          const dx = entry.targetPos.x - entry.root.position.x;
          const dz = entry.targetPos.z - entry.root.position.z;
          const dist = Math.hypot(dx, dz);
          if (dist > 0.3) {
            const spd = entry.chasePhase === 'chasing' ? 8.2 : 6.0;
            const moveDist = Math.min(dist, dt * spd);
            entry.root.position.x += (dx / dist) * moveDist;
            entry.root.position.z += (dz / dist) * moveDist;
            entry.root.rotation.y = Math.atan2(dx, dz);
            if (!entry.isMoving) {
              entry.isMoving = true;
              entry.anim.playState('run', 0.16);
            }
          } else if (entry.chasePhase === 'chasing') {
            // Reached ball interception point -> face stumps, throw, then jog back home!
            entry.root.rotation.y = Math.atan2(-entry.root.position.x, 10.06 - entry.root.position.z);
            entry.anim.setSpeed(1.0);
            entry.anim.playState('throwing', 0.14);
            entry.chasePhase = 'returning';
            if (entry.homePos) entry.targetPos.copy(entry.homePos);
          } else if (entry.isMoving) {
            entry.isMoving = false;
            entry.chasePhase = 'idle';
            entry.root.position.x = entry.targetPos.x;
            entry.root.position.z = entry.targetPos.z;
            entry.root.rotation.y = Math.atan2(-entry.root.position.x, 8.75 - entry.root.position.z);
            entry.anim.setSpeed(1.0);
            entry.anim.playState(entry.slot.defaultState, 0.24);
          }
        }
        entry.anim.update(dt);
      }

      // Authentic confirmed Umpire Signals (layered directly onto arm bones post-mixer!)
      if (umpireSignalTimer > 0) {
        umpireSignalTimer = Math.max(0, umpireSignalTimer - dt);
        if (umpireSignalTimer <= 0) activeUmpireSignal = 'none';
      }
      const ump = activeEntries.get('umpire');
      if (ump && activeUmpireSignal !== 'none') {
        const lArm = ump.bones.leftUpperArm;
        const rArm = ump.bones.rightUpperArm;
        if (activeUmpireSignal === 'wide') {
          if (lArm) lArm.rotation.z = -1.35;
          if (rArm) rArm.rotation.z = 1.35;
        } else if (activeUmpireSignal === 'six') {
          if (lArm) lArm.rotation.z = -2.45;
          if (rArm) rArm.rotation.z = 2.45;
        } else if (activeUmpireSignal === 'out') {
          if (rArm) rArm.rotation.z = 2.5;
        } else if (activeUmpireSignal === 'no_ball') {
          if (rArm) rArm.rotation.z = 1.45;
        } else if (activeUmpireSignal === 'four') {
          if (rArm) rArm.rotation.z = 1.3 + Math.sin(performance.now() * 0.015) * 0.45;
        }
      }
    },
    dispose(): void {
      disposed = true;
      syncGeneration++;
      unsub();
      for (const slotId of Array.from(activeEntries.keys())) {
        removeEntry(slotId);
      }
      contactShadowGeo.dispose();
      contactShadowMat.dispose();
      contactShadowTex.dispose();
      parsedAssetCache.clear();
      inFlightLoads.clear();
    },
  };
}
