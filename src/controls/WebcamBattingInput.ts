export interface WebcamSwingEvent {
  dirX: number; // -1 leg side .. +1 off side
  dirY: number; // -1 forward drive .. +1 pull/hook/duck
  speedNorm: number; // 0.35 .. 1.0
  source: 'camera' | 'test';
}

export interface WebcamBattingHandlers {
  onSwing: (ev: WebcamSwingEvent) => void;
  onFallbackToSwipe: () => void;
}

/**
 * 100% On-Device Webcam Batting Swing Tracker.
 * Processes frames locally via a tiny 96x72 motion-centroid canvas —
 * video NEVER leaves the device, zero cloud APIs, zero external CDN dependencies.
 */
export class WebcamBattingInput {
  private readonly root: HTMLElement;
  private readonly panel: HTMLDivElement;
  private readonly video: HTMLVideoElement;
  private readonly overlay: HTMLCanvasElement;
  private readonly statusEl: HTMLSpanElement;
  private readonly guideEl: HTMLDivElement;
  private readonly meterFill: HTMLDivElement;
  private readonly blockedBox: HTMLDivElement;
  private readonly handlers: WebcamBattingHandlers;

  private readonly procCanvas: HTMLCanvasElement;
  private readonly procCtx: CanvasRenderingContext2D | null;
  private prevLuma: Uint8Array | null = null;
  private prevCx = 0.5;
  private prevCy = 0.5;
  private rafId: number | null = null;
  private stream: MediaStream | null = null;
  private lastSwingMs = 0;

  private active = false;
  private mirror = true;
  private leftHanded = false;
  private sensitivity = 1.0;

  constructor(root: HTMLElement, handlers: WebcamBattingHandlers) {
    this.root = root;
    this.handlers = handlers;

    this.procCanvas = document.createElement('canvas');
    this.procCanvas.width = 96;
    this.procCanvas.height = 72;
    this.procCtx = this.procCanvas.getContext('2d', { willReadFrequently: true });

    this.panel = document.createElement('div');
    this.panel.className = 'wc-pip';
    this.panel.hidden = true;
    this.panel.innerHTML = `
      <div class="wc-head">
        <span class="wc-status" data-el="status">CAMERA OFF</span>
        <span class="wc-privacy" title="Video stays 100% on your device">On-Device</span>
      </div>
      <div class="wc-stage">
        <video class="wc-video is-mirror" autoplay muted playsinline></video>
        <canvas class="wc-overlay" width="220" height="150"></canvas>
        <div class="wc-blocked" data-el="blocked" hidden>
          <strong>Camera Unavailable</strong>
          <p data-el="blocked-msg">Permission denied or no webcam detected.</p>
          <button type="button" class="wc-btn-lime" data-el="fallback-btn">Switch to Swipe &amp; Keys</button>
        </div>
      </div>
      <div class="wc-guide" data-el="guide">
        Stand ~2m back · Shoulders in frame · Good front light
      </div>
      <div class="wc-meter"><div class="wc-meter-fill" data-el="meter"></div></div>
      <div class="wc-controls">
        <button type="button" class="wc-mini" data-el="hand-btn">R-Hand</button>
        <button type="button" class="wc-mini is-on" data-el="mirror-btn">Mirror</button>
        <label class="wc-sens">Sens
          <input type="range" min="0.4" max="2.0" step="0.1" value="1.0" data-el="sens" />
        </label>
        <button type="button" class="wc-mini wc-test" data-el="test-btn">Test Swing</button>
      </div>
    `;

    this.video = this.panel.querySelector('video') as HTMLVideoElement;
    this.overlay = this.panel.querySelector('canvas') as HTMLCanvasElement;
    this.statusEl = this.panel.querySelector('[data-el="status"]') as HTMLSpanElement;
    this.guideEl = this.panel.querySelector('[data-el="guide"]') as HTMLDivElement;
    this.meterFill = this.panel.querySelector('[data-el="meter"]') as HTMLDivElement;
    this.blockedBox = this.panel.querySelector('[data-el="blocked"]') as HTMLDivElement;

    this.panel.querySelector('[data-el="fallback-btn"]')?.addEventListener('click', () => {
      this.stop();
      this.handlers.onFallbackToSwipe();
    });

    const handBtn = this.panel.querySelector('[data-el="hand-btn"]') as HTMLButtonElement;
    handBtn.addEventListener('click', () => {
      this.leftHanded = !this.leftHanded;
      handBtn.textContent = this.leftHanded ? 'L-Hand' : 'R-Hand';
      handBtn.classList.toggle('is-on', this.leftHanded);
    });

    const mirrorBtn = this.panel.querySelector('[data-el="mirror-btn"]') as HTMLButtonElement;
    mirrorBtn.addEventListener('click', () => {
      this.mirror = !this.mirror;
      mirrorBtn.classList.toggle('is-on', this.mirror);
      this.video.classList.toggle('is-mirror', this.mirror);
    });

    const sensInput = this.panel.querySelector('[data-el="sens"]') as HTMLInputElement;
    sensInput.addEventListener('input', () => {
      this.sensitivity = Number(sensInput.value) || 1.0;
    });

    this.panel.querySelector('[data-el="test-btn"]')?.addEventListener('click', () => {
      this.flashMeter(0.9);
      this.guideEl.textContent = 'Test swing detected! Ready to bat.';
      this.handlers.onSwing({
        dirX: this.leftHanded ? -0.45 : 0.45,
        dirY: -0.75,
        speedNorm: 0.88,
        source: 'test',
      });
    });

    this.root.appendChild(this.panel);
  }

  isOpen(): boolean {
    return this.active;
  }

  async start(): Promise<boolean> {
    this.active = true;
    this.panel.hidden = false;
    this.blockedBox.hidden = true;
    this.statusEl.textContent = 'CONNECTING…';
    this.statusEl.classList.remove('is-live');

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      this.showBlocked('Camera API unavailable in this browser or non-HTTPS context.');
      return false;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 320 }, height: { ideal: 240 }, facingMode: 'user' },
        audio: false,
      });
      if (!this.active) {
        stream.getTracks().forEach((t) => t.stop());
        return false;
      }
      this.stream = stream;
      this.video.srcObject = stream;
      this.statusEl.textContent = '● TRACKING';
      this.statusEl.classList.add('is-live');
      this.guideEl.textContent = 'Swing clearly across your torso · Stays 100% on-device';
      this.prevLuma = null;
      this.startLoop();
      return true;
    } catch {
      this.showBlocked('Camera permission denied or blocked. Use Swipe & Keys instead.');
      return false;
    }
  }

  private showBlocked(msg: string): void {
    this.statusEl.textContent = 'BLOCKED';
    this.statusEl.classList.remove('is-live');
    const msgEl = this.panel.querySelector('[data-el="blocked-msg"]');
    if (msgEl) msgEl.textContent = msg;
    this.blockedBox.hidden = false;
    this.guideEl.textContent = 'Fallback active: drag on canvas to swipe or press Q/W/E/S/D.';
  }

  stop(): void {
    this.active = false;
    this.panel.hidden = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    this.video.srcObject = null;
    this.statusEl.textContent = 'CAMERA OFF';
    this.statusEl.classList.remove('is-live');
  }

  private flashMeter(amount01: number): void {
    this.meterFill.style.width = `${Math.round(Math.min(1, Math.max(0, amount01)) * 100)}%`;
  }

  private startLoop(): void {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    const tick = () => {
      if (!this.active) return;
      this.processFrame();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private processFrame(): void {
    if (!this.procCtx || this.video.readyState < 2) return;
    const w = this.procCanvas.width;
    const h = this.procCanvas.height;

    this.procCtx.save();
    if (this.mirror) {
      this.procCtx.translate(w, 0);
      this.procCtx.scale(-1, 1);
    }
    this.procCtx.drawImage(this.video, 0, 0, w, h);
    this.procCtx.restore();

    const frame = this.procCtx.getImageData(0, 0, w, h).data;
    const total = w * h;
    const curr = new Uint8Array(total);
    for (let i = 0; i < total; i++) {
      const p = i * 4;
      curr[i] = (frame[p] * 77 + frame[p + 1] * 150 + frame[p + 2] * 29) >> 8;
    }

    if (this.prevLuma) {
      let sumW = 0;
      let sumX = 0;
      let sumY = 0;
      const thresh = Math.max(14, Math.round(30 / this.sensitivity));

      for (let y = 2; y < h - 2; y += 2) {
        for (let x = 2; x < w - 2; x += 2) {
          const i = y * w + x;
          const diff = Math.abs(curr[i] - this.prevLuma[i]);
          if (diff > thresh) {
            sumW += diff;
            sumX += x * diff;
            sumY += y * diff;
          }
        }
      }

      const energy = Math.min(1, (sumW / (total * 18)) * this.sensitivity);
      this.flashMeter(energy);

      const oCtx = this.overlay.getContext('2d');
      if (oCtx) {
        oCtx.clearRect(0, 0, this.overlay.width, this.overlay.height);
        // Subtle framing shoulder guide
        oCtx.strokeStyle = 'rgba(190, 242, 57, 0.35)';
        oCtx.lineWidth = 1.5;
        oCtx.strokeRect(36, 18, this.overlay.width - 72, this.overlay.height - 36);
      }

      if (sumW > 1800) {
        const cx = sumX / sumW / w;
        const cy = sumY / sumW / h;
        const dx = cx - this.prevCx;
        const dy = cy - this.prevCy;
        const speed = Math.hypot(dx, dy) * this.sensitivity;

        if (oCtx) {
          oCtx.beginPath();
          oCtx.arc(cx * this.overlay.width, cy * this.overlay.height, 8, 0, Math.PI * 2);
          oCtx.fillStyle = speed > 0.08 ? '#bef239' : '#38bdf8';
          oCtx.fill();
        }

        const now = performance.now();
        if (speed > 0.095 && now - this.lastSwingMs > 440) {
          this.lastSwingMs = now;
          const handSign = this.leftHanded ? -1 : 1;
          const dirX = Math.max(-1, Math.min(1, dx * 5.2 * handSign));
          const dirY = Math.max(-1, Math.min(1, dy * 5.2));
          const speedNorm = Math.max(0.35, Math.min(1.0, speed * 3.8));
          this.guideEl.textContent = `Swing! (${Math.round(speedNorm * 100)}% speed)`;
          this.handlers.onSwing({ dirX, dirY, speedNorm, source: 'camera' });
        }

        this.prevCx = cx;
        this.prevCy = cy;
      }
    }

    this.prevLuma = curr;
  }

  dispose(): void {
    this.stop();
    this.panel.remove();
  }
}
