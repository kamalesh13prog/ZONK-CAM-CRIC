import * as THREE from 'three';
import type { CanonicalBoneId } from '@/players/characterArchitecture';
import type { CricketAnimationState } from './types';
import { exportClipsToGlb } from './gltfAssetLoader';

export interface PoseLandmark3D {
  x: number;
  y: number;
  z: number;
  visibility?: number;
}

export interface PoseFrame {
  timeSec: number;
  landmarks: PoseLandmark3D[];
}

export interface VideoExtractProgress {
  progress: number; // 0..100
  message: string;
}

interface MediaPipePoseResult {
  worldLandmarks?: PoseLandmark3D[][];
  landmarks?: PoseLandmark3D[][];
}

interface MediaPipePoseLandmarker {
  detectForVideo(video: HTMLVideoElement, timestampMs: number): MediaPipePoseResult;
  close(): void;
}

const MEDIAPIPE_CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21';

// MediaPipe BlazePose 33-landmark indices
const LM = {
  NOSE: 0,
  L_SHOULDER: 11,
  R_SHOULDER: 12,
  L_ELBOW: 13,
  R_ELBOW: 14,
  L_WRIST: 15,
  R_WRIST: 16,
  L_HIP: 23,
  R_HIP: 24,
  L_KNEE: 25,
  R_KNEE: 26,
  L_ANKLE: 27,
  R_ANKLE: 28,
} as const;

function lmVec(lm: PoseLandmark3D[], idx: number): THREE.Vector3 {
  const p = lm[idx];
  // Convert MediaPipe Y-down image/world coords into Three.js Y-up
  return new THREE.Vector3(-p.x, -p.y, -p.z);
}

/**
 * Loads MediaPipe Pose Landmarker lazily from CDN strictly when the user clicks
 * "Extract Pose". Zero bundle bloat when unused.
 */
async function createPoseLandmarker(): Promise<MediaPipePoseLandmarker> {
  const mod = (await import(
    /* @vite-ignore */ `${MEDIAPIPE_CDN}/vision_bundle.mjs`
  )) as {
    FilesetResolver: {
      forVisionTasks(basePath: string): Promise<unknown>;
    };
    PoseLandmarker: {
      createFromOptions(
        vision: unknown,
        options: Record<string, unknown>,
      ): Promise<MediaPipePoseLandmarker>;
    };
  };

  const vision = await mod.FilesetResolver.forVisionTasks(`${MEDIAPIPE_CDN}/wasm`);
  return mod.PoseLandmarker.createFromOptions(vision, {
    baseOptions: {
      modelAssetPath:
        'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
      delegate: 'GPU',
    },
    runningMode: 'VIDEO',
    numPoses: 1,
  });
}

/**
 * Extracts timestamped 3D pose landmarks across an MP4, MOV, or WebM reference video.
 */
export async function extractPoseFramesFromVideo(
  videoFile: File,
  sampleFps: number,
  onProgress: (p: VideoExtractProgress) => void,
): Promise<PoseFrame[]> {
  const validExt = /\.(mp4|mov|webm)$/i.test(videoFile.name);
  if (!validExt && !videoFile.type.startsWith('video/')) {
    throw new Error('Please choose an MP4, MOV, or WebM video file.');
  }

  onProgress({ progress: 5, message: 'Loading MediaPipe Pose Landmarker runtime…' });
  let landmarker: MediaPipePoseLandmarker;
  try {
    landmarker = await createPoseLandmarker();
  } catch (err) {
    throw new Error(
      `Unable to load MediaPipe Pose Landmarker (check internet access or CORS): ${
        err instanceof Error ? err.message : String(err)
      }`,
    );
  }

  const videoUrl = URL.createObjectURL(videoFile);
  const video = document.createElement('video');
  video.src = videoUrl;
  video.muted = true;
  video.playsInline = true;

  try {
    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = () => reject(new Error('Browser could not decode this video format.'));
    });

    const duration = Math.max(video.duration || 0, 0);
    if (duration <= 0) {
      throw new Error('Video duration is zero or unreadable.');
    }

    const step = 1 / Math.max(6, Math.min(30, sampleFps));
    const totalFrames = Math.ceil(duration / step);
    const frames: PoseFrame[] = [];

    for (let i = 0; i < totalFrames; i++) {
      const t = Math.min(duration - 0.01, i * step);
      video.currentTime = t;
      await new Promise<void>((resolve) => {
        video.onseeked = () => resolve();
      });

      const res = landmarker.detectForVideo(video, t * 1000);
      const pts = res.worldLandmarks?.[0] ?? res.landmarks?.[0];
      if (pts && pts.length >= 29) {
        frames.push({ timeSec: t, landmarks: pts });
      }

      const pct = Math.round(10 + ((i + 1) / totalFrames) * 85);
      onProgress({
        progress: pct,
        message: `Tracking pose frame ${i + 1}/${totalFrames} (${frames.length} valid poses)…`,
      });
    }

    if (frames.length < 2) {
      throw new Error('Could not detect a clear full-body human pose in this video.');
    }

    onProgress({
      progress: 100,
      message: `Extracted ${frames.length} pose frames (${duration.toFixed(2)}s).`,
    });
    return frames;
  } finally {
    landmarker.close();
    URL.revokeObjectURL(videoUrl);
  }
}

/**
 * Builds a reusable Three.js AnimationClip from extracted MediaPipe pose frames,
 * mapped cleanly to whatever canonical bones exist on a loaded rigged GLB.
 */
export function buildAnimationClipFromPoseFrames(
  frames: PoseFrame[],
  state: CricketAnimationState,
  targetBones: Partial<Record<CanonicalBoneId, THREE.Bone>>,
): THREE.AnimationClip {
  if (frames.length === 0) {
    throw new Error('No pose frames available to build an AnimationClip.');
  }

  const times = frames.map((f) => f.timeSec);
  const trackMap = new Map<string, number[]>();

  const pushQuat = (boneId: CanonicalBoneId, q: THREE.Quaternion) => {
    const bone = targetBones[boneId];
    if (!bone) return;
    const trackName = `${bone.name}.quaternion`;
    let arr = trackMap.get(trackName);
    if (!arr) {
      arr = [];
      trackMap.set(trackName, arr);
    }
    arr.push(q.x, q.y, q.z, q.w);
  };

  const computeSegmentQuat = (
    from: THREE.Vector3,
    to: THREE.Vector3,
    restDir: THREE.Vector3,
  ): THREE.Quaternion => {
    const dir = to.clone().sub(from);
    if (dir.lengthSq() < 1e-6) return new THREE.Quaternion();
    dir.normalize();
    return new THREE.Quaternion().setFromUnitVectors(restDir, dir);
  };

  for (const frame of frames) {
    const lm = frame.landmarks;
    const lShoulder = lmVec(lm, LM.L_SHOULDER);
    const rShoulder = lmVec(lm, LM.R_SHOULDER);
    const lElbow = lmVec(lm, LM.L_ELBOW);
    const rElbow = lmVec(lm, LM.R_ELBOW);
    const lWrist = lmVec(lm, LM.L_WRIST);
    const rWrist = lmVec(lm, LM.R_WRIST);
    const lHip = lmVec(lm, LM.L_HIP);
    const rHip = lmVec(lm, LM.R_HIP);
    const lKnee = lmVec(lm, LM.L_KNEE);
    const rKnee = lmVec(lm, LM.R_KNEE);
    const lAnkle = lmVec(lm, LM.L_ANKLE);
    const rAnkle = lmVec(lm, LM.R_ANKLE);
    const midHip = lHip.clone().add(rHip).multiplyScalar(0.5);
    const midShoulder = lShoulder.clone().add(rShoulder).multiplyScalar(0.5);
    const nose = lmVec(lm, LM.NOSE);

    // Relative rotational delta estimates from standard Y-up / T-pose rest directions
    const spineQ = computeSegmentQuat(midHip, midShoulder, new THREE.Vector3(0, 1, 0));
    pushQuat('spine', spineQ);
    pushQuat('head', computeSegmentQuat(midShoulder, nose, new THREE.Vector3(0, 1, 0)));

    pushQuat('leftUpperArm', computeSegmentQuat(lShoulder, lElbow, new THREE.Vector3(1, 0, 0)));
    pushQuat('leftLowerArm', computeSegmentQuat(lElbow, lWrist, new THREE.Vector3(1, 0, 0)));
    pushQuat('rightUpperArm', computeSegmentQuat(rShoulder, rElbow, new THREE.Vector3(-1, 0, 0)));
    pushQuat('rightLowerArm', computeSegmentQuat(rElbow, rWrist, new THREE.Vector3(-1, 0, 0)));

    pushQuat('leftUpperLeg', computeSegmentQuat(lHip, lKnee, new THREE.Vector3(0, -1, 0)));
    pushQuat('leftLowerLeg', computeSegmentQuat(lKnee, lAnkle, new THREE.Vector3(0, -1, 0)));
    pushQuat('rightUpperLeg', computeSegmentQuat(rHip, rKnee, new THREE.Vector3(0, -1, 0)));
    pushQuat('rightLowerLeg', computeSegmentQuat(rKnee, rAnkle, new THREE.Vector3(0, -1, 0)));
  }

  const tracks: THREE.KeyframeTrack[] = [];
  for (const [name, values] of trackMap.entries()) {
    tracks.push(new THREE.QuaternionKeyframeTrack(name, times, values));
  }

  return new THREE.AnimationClip(state, -1, tracks);
}

/**
 * Exports a video-extracted AnimationClip as a standalone GLB binary so it can be
 * saved to /public/assets/animations/ or reused across players.
 */
export async function exportPoseClipToGlb(
  rigRoot: THREE.Object3D | null,
  clip: THREE.AnimationClip,
): Promise<ArrayBuffer> {
  const target = rigRoot ?? new THREE.Group();
  return exportClipsToGlb(target, [clip]);
}

export function triggerBinaryDownload(buffer: ArrayBuffer, fileName: string): void {
  const blob = new Blob([buffer], { type: 'model/gltf-binary' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
