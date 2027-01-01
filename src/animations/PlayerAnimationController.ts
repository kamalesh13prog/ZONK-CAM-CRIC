import * as THREE from 'three';
import { CRICKET_ANIMATION_STATES, type CricketAnimationState } from '@/assets/types';
import { matchClipToState } from '@/assets/gltfAssetLoader';
import type { CanonicalBoneId } from '@/players/characterArchitecture';
import { getOrBuildCricketClip } from './cricketProceduralClips';

export type AnimationClipSource = 'embedded_glb' | 'external_glb' | 'synthesized_keyframe';

interface StateEntry {
  clip: THREE.AnimationClip;
  source: AnimationClipSource;
  loop: boolean;
}

/**
 * Reusable AAA Cricket Player Animation Controller powered by Three.js
 * `AnimationMixer` and `AnimationAction`.
 *
 * Priority order per state:
 *   1. External GLB clip imported via Asset Studio / Video-to-Anim
 *   2. Embedded clip inside the player GLB
 *   3. Cached keyframed humanoid `AnimationClip` synthesized directly from the rig's rest pose
 *
 * Guarantees smooth cross-fade blending, zero overlapping ghost actions,
 * automatic recovery back to batting stance / base idle after one-shot strokes,
 * and proper memory disposal.
 */
export class PlayerAnimationController {
  readonly mixer: THREE.AnimationMixer;
  private readonly modelRoot: THREE.Object3D;
  private readonly bones: Partial<Record<CanonicalBoneId, THREE.Bone>>;
  private readonly restLocalQuats: Partial<Record<CanonicalBoneId, THREE.Quaternion>> = {};
  private readonly restWorldQuats: Partial<Record<CanonicalBoneId, THREE.Quaternion>> = {};
  private readonly restHipLocalPos: THREE.Vector3 | null = null;
  private readonly stateEntries = new Map<CricketAnimationState, StateEntry>();
  private readonly actions = new Map<THREE.AnimationClip, THREE.AnimationAction>();

  private activeAction: THREE.AnimationAction | null = null;
  private currentState: CricketAnimationState = 'idle';
  private baseLoopState: CricketAnimationState = 'idle';
  private playbackSpeed = 1.0;
  private paused = false;
  private readonly embeddedClipCount: number;

  constructor(
    modelRoot: THREE.Object3D,
    bones: Partial<Record<CanonicalBoneId, THREE.Bone>>,
    embeddedClips: THREE.AnimationClip[] = [],
  ) {
    this.modelRoot = modelRoot;
    this.bones = bones;
    this.embeddedClipCount = embeddedClips.length;

    // Capture exact rest-pose bone transforms (local & world) BEFORE creating mixer/actions
    modelRoot.updateMatrixWorld(true);
    const tmpP = new THREE.Vector3();
    const tmpQ = new THREE.Quaternion();
    const tmpS = new THREE.Vector3();

    for (const [id, bone] of Object.entries(bones) as Array<
      [CanonicalBoneId, THREE.Bone | undefined]
    >) {
      if (!bone) continue;
      this.restLocalQuats[id] = bone.quaternion.clone();
      bone.matrixWorld.decompose(tmpP, tmpQ, tmpS);
      this.restWorldQuats[id] = tmpQ.clone();
    }

    if (bones.hips) {
      this.restHipLocalPos = bones.hips.position.clone();
    }

    this.mixer = new THREE.AnimationMixer(modelRoot);
    this.mixer.addEventListener('finished', this.handleFinished);

    // Pre-bind any real embedded GLB clips matching canonical cricket states
    for (const spec of CRICKET_ANIMATION_STATES) {
      const matched = matchClipToState(embeddedClips, spec.id);
      if (matched) {
        this.stateEntries.set(spec.id, {
          clip: matched,
          source: 'embedded_glb',
          loop: spec.loop,
        });
      }
    }
  }

  private readonly handleFinished = (): void => {
    if (this.currentState !== this.baseLoopState) {
      this.playState(this.baseLoopState, 0.24);
    }
  };

  hasEmbeddedClips(): boolean {
    return this.embeddedClipCount > 0;
  }

  getClipSource(state: CricketAnimationState): AnimationClipSource {
    return this.stateEntries.get(state)?.source ?? 'synthesized_keyframe';
  }

  registerExternalClip(state: CricketAnimationState, clip: THREE.AnimationClip): void {
    const spec = CRICKET_ANIMATION_STATES.find((s) => s.id === state);
    this.stateEntries.set(state, {
      clip,
      source: 'external_glb',
      loop: spec ? spec.loop : true,
    });
  }

  private ensureEntry(state: CricketAnimationState): StateEntry {
    const existing = this.stateEntries.get(state);
    if (existing) return existing;

    const spec = CRICKET_ANIMATION_STATES.find((s) => s.id === state);
    const clip = getOrBuildCricketClip(
      state,
      this.modelRoot,
      this.bones,
      this.restLocalQuats,
      this.restWorldQuats,
      this.restHipLocalPos,
    );
    const entry: StateEntry = {
      clip,
      source: 'synthesized_keyframe',
      loop: spec ? spec.loop : true,
    };
    this.stateEntries.set(state, entry);
    return entry;
  }

  private getAction(clip: THREE.AnimationClip): THREE.AnimationAction {
    let action = this.actions.get(clip);
    if (!action) {
      action = this.mixer.clipAction(clip);
      this.actions.set(clip, action);
    }
    return action;
  }

  setBaseState(state: CricketAnimationState): void {
    this.baseLoopState = state;
  }

  getCurrentState(): CricketAnimationState {
    return this.currentState;
  }

  setSpeed(speed: number): void {
    this.playbackSpeed = Math.max(0.1, Math.min(3.0, speed));
    if (this.activeAction) {
      this.activeAction.setEffectiveTimeScale(this.playbackSpeed);
    }
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
  }

  playState(state: CricketAnimationState, fadeDuration = 0.22): boolean {
    if (Object.keys(this.bones).length === 0 && !this.hasEmbeddedClips()) {
      return false;
    }

    const normalizedState: CricketAnimationState =
      state === 'batting' ? 'batting_stance' : state;

    const entry = this.ensureEntry(normalizedState);
    const nextAction = this.getAction(entry.clip);

    // Avoid redundant hard reset when re-selecting the exact active looping state
    if (this.activeAction === nextAction && entry.loop && nextAction.isRunning()) {
      this.currentState = normalizedState;
      return true;
    }

    // Stop any third stray ghost action so zero overlapping blends linger
    for (const action of this.actions.values()) {
      if (action !== this.activeAction && action !== nextAction && action.isRunning()) {
        action.stop();
      }
    }

    nextAction.reset();
    nextAction.enabled = true;
    nextAction.setLoop(entry.loop ? THREE.LoopRepeat : THREE.LoopOnce, entry.loop ? Infinity : 1);
    nextAction.clampWhenFinished = !entry.loop;
    nextAction.setEffectiveWeight(1.0);
    nextAction.setEffectiveTimeScale(this.playbackSpeed);

    if (this.activeAction && this.activeAction !== nextAction) {
      nextAction.play();
      this.activeAction.crossFadeTo(nextAction, fadeDuration, false);
    } else {
      nextAction.fadeIn(Math.max(0.05, fadeDuration)).play();
    }

    this.activeAction = nextAction;
    this.currentState = normalizedState;
    return true;
  }

  update(dt: number): void {
    if (this.paused) return;
    this.mixer.update(dt);
  }

  dispose(): void {
    this.mixer.removeEventListener('finished', this.handleFinished);
    this.mixer.stopAllAction();
    this.actions.clear();
    this.stateEntries.clear();
    this.mixer.uncacheRoot(this.modelRoot);
  }
}
