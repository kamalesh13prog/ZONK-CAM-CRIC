export type ReplayEventKind = 'four' | 'six' | 'wicket' | 'catch' | 'run_out' | 'key_ball';
export type ReplayCameraMode = 'ball_follow' | 'behind_bowler' | 'side' | 'boundary';

export interface ReplayPoint {
  x: number;
  y: number;
  z: number;
}

export interface ReplayHighlightRecord {
  id: string;
  kind: ReplayEventKind;
  title: string;
  overTag: string;
  deliveryLabel: string;
  batterName: string;
  bowlerName: string;
  points: ReplayPoint[];
  timestamp: number;
}

const MAX_HIGHLIGHTS = 20;
const MAX_POINTS_PER_BALL = 90;

/**
 * Lightweight ring-buffered Replay & Highlights recorder.
 * Stores compact trajectory samples ONLY for key moments (4s, 6s, wickets,
 * catches, run-outs, close deliveries) without corrupting live match state.
 */
export class ReplaySystem {
  private readonly highlights: ReplayHighlightRecord[] = [];
  private activeBuffer: ReplayPoint[] = [];
  private sampleAccum = 0;

  private isPlaying = false;
  private activeClip: ReplayHighlightRecord | null = null;
  private playbackIndex = 0;
  private speed = 0.35; // default slow-motion
  private cameraMode: ReplayCameraMode = 'ball_follow';

  startRecording(): void {
    this.activeBuffer = [];
    this.sampleAccum = 0;
  }

  sampleBallPosition(x: number, y: number, z: number, dt: number): void {
    if (this.isPlaying) return;
    this.sampleAccum += dt;
    if (this.activeBuffer.length > 0 && this.sampleAccum < 0.032) return;
    this.sampleAccum = 0;
    if (this.activeBuffer.length < MAX_POINTS_PER_BALL) {
      this.activeBuffer.push({ x, y, z });
    }
  }

  saveHighlight(
    kind: ReplayEventKind,
    title: string,
    overTag: string,
    deliveryLabel: string,
    batterName: string,
    bowlerName: string,
  ): ReplayHighlightRecord | null {
    if (this.activeBuffer.length < 3) return null;
    const rec: ReplayHighlightRecord = {
      id: `rpl_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      kind,
      title,
      overTag,
      deliveryLabel,
      batterName,
      bowlerName,
      points: [...this.activeBuffer],
      timestamp: Date.now(),
    };
    this.highlights.unshift(rec);
    if (this.highlights.length > MAX_HIGHLIGHTS) this.highlights.pop();
    return rec;
  }

  getHighlights(): ReplayHighlightRecord[] {
    return [...this.highlights];
  }

  startReplay(highlightId?: string): ReplayHighlightRecord | null {
    const clip = highlightId
      ? this.highlights.find((h) => h.id === highlightId)
      : this.highlights[0];
    if (!clip) return null;
    this.activeClip = clip;
    this.playbackIndex = 0;
    this.isPlaying = true;
    return clip;
  }

  stopReplay(): void {
    this.isPlaying = false;
    this.activeClip = null;
    this.playbackIndex = 0;
  }

  setSpeed(speed: number): void {
    this.speed = Math.max(0.2, Math.min(1.5, speed));
  }

  getSpeed(): number {
    return this.speed;
  }

  setCameraMode(mode: ReplayCameraMode): void {
    this.cameraMode = mode;
  }

  getCameraMode(): ReplayCameraMode {
    return this.cameraMode;
  }

  isActive(): boolean {
    return this.isPlaying && this.activeClip !== null;
  }

  getActiveClip(): ReplayHighlightRecord | null {
    return this.activeClip;
  }

  /** Advances replay playback without touching MatchEngine state. */
  tick(dt: number): ReplayPoint | null {
    if (!this.isPlaying || !this.activeClip) return null;
    const pts = this.activeClip.points;
    if (pts.length === 0) {
      this.stopReplay();
      return null;
    }
    this.playbackIndex += dt * 30 * this.speed;
    const idx = Math.floor(this.playbackIndex);
    if (idx >= pts.length) {
      // Loop smoothly until user exits replay
      this.playbackIndex = 0;
      return pts[0];
    }
    return pts[idx];
  }

  clear(): void {
    this.stopReplay();
    this.highlights.length = 0;
    this.activeBuffer = [];
  }
}
