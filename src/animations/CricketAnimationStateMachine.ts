import * as THREE from 'three';
import { CRICKET_ANIMATION_STATES, type CricketAnimationState } from '@/assets/types';
import { matchClipToState } from '@/assets/gltfAssetLoader';

/**
 * Animation State Machine connecting loaded GLB clips (embedded or externally imported)
 * to real cricket gameplay actions with smooth cross-fades and automatic base-state recovery.
 */
export class CricketAnimationStateMachine {
  readonly mixer: THREE.AnimationMixer;
  private readonly clips = new Map<string, THREE.AnimationClip>();
  private readonly stateClipMap = new Map<CricketAnimationState, THREE.AnimationClip>();
  private currentAction: THREE.AnimationAction | null = null;
  private currentState: CricketAnimationState = 'idle';
  private baseLoopState: CricketAnimationState = 'idle';
  private playbackSpeed = 1.0;

  constructor(root: THREE.Object3D, initialClips: THREE.AnimationClip[] = []) {
    this.mixer = new THREE.AnimationMixer(root);
    this.mixer.addEventListener('finished', this.handleActionFinished);
    this.registerClips(initialClips);
  }

  private readonly handleActionFinished = (): void => {
    if (this.currentState !== this.baseLoopState) {
      this.playState(this.baseLoopState, 0.25);
    }
  };

  registerClips(clips: THREE.AnimationClip[]): void {
    for (const clip of clips) {
      this.clips.set(clip.name, clip);
    }
    this.rebuildStateMap();
  }

  setClipForState(state: CricketAnimationState, clip: THREE.AnimationClip): void {
    this.clips.set(clip.name, clip);
    this.stateClipMap.set(state, clip);
  }

  private rebuildStateMap(): void {
    const all = Array.from(this.clips.values());
    for (const spec of CRICKET_ANIMATION_STATES) {
      if (!this.stateClipMap.has(spec.id)) {
        const matched = matchClipToState(all, spec.id);
        if (matched) this.stateClipMap.set(spec.id, matched);
      }
    }
  }

  getAvailableClips(): THREE.AnimationClip[] {
    return Array.from(this.clips.values());
  }

  getCurrentState(): CricketAnimationState {
    return this.currentState;
  }

  setBaseState(state: CricketAnimationState): void {
    this.baseLoopState = state;
  }

  setSpeed(speed: number): void {
    this.playbackSpeed = Math.max(0.1, Math.min(3.0, speed));
    if (this.currentAction) {
      this.currentAction.setEffectiveTimeScale(this.playbackSpeed);
    }
  }

  playState(state: CricketAnimationState, fadeDuration = 0.22): boolean {
    const clip = this.stateClipMap.get(state) ?? this.clips.get(state);
    if (!clip) return false;
    const spec = CRICKET_ANIMATION_STATES.find((s) => s.id === state);
    const loop = spec ? spec.loop : true;
    this.currentState = state;
    this.crossFadeToClip(clip, loop, fadeDuration);
    return true;
  }

  playClipByName(name: string, loop = true, fadeDuration = 0.2): boolean {
    const clip = this.clips.get(name);
    if (!clip) return false;
    this.crossFadeToClip(clip, loop, fadeDuration);
    return true;
  }

  private crossFadeToClip(clip: THREE.AnimationClip, loop: boolean, fadeDuration: number): void {
    const nextAction = this.mixer.clipAction(clip);
    nextAction.reset();
    nextAction.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
    nextAction.clampWhenFinished = !loop;
    nextAction.setEffectiveTimeScale(this.playbackSpeed);
    nextAction.setEffectiveWeight(1.0);

    if (this.currentAction && this.currentAction !== nextAction) {
      nextAction.play();
      this.currentAction.crossFadeTo(nextAction, fadeDuration, false);
    } else {
      nextAction.fadeIn(fadeDuration).play();
    }

    this.currentAction = nextAction;
  }

  stop(): void {
    this.mixer.stopAllAction();
    this.currentAction = null;
  }

  update(dt: number): void {
    this.mixer.update(dt);
  }

  dispose(): void {
    this.mixer.removeEventListener('finished', this.handleActionFinished);
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.mixer.getRoot());
  }
}
