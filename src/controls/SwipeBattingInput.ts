export interface SwipeBattingHandlers {
  onSwipeShot: (dirX: number, dirY: number, speedNorm: number) => void;
  isActive: () => boolean;
}

/**
 * Clean canvas Swipe / Drag batting input.
 * Drag direction -> shot direction, drag speed & length -> shot power.
 * Leaves a crisp brief neon arc overlay without blocking OrbitControls when disabled.
 */
export class SwipeBattingInput {
  private readonly targetEl: HTMLElement;
  private readonly handlers: SwipeBattingHandlers;
  private readonly trailCanvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;

  private down = false;
  private startX = 0;
  private startY = 0;
  private startT = 0;
  private lastX = 0;
  private lastY = 0;
  private fadeTimer: number | null = null;

  constructor(root: HTMLElement, targetEl: HTMLElement, handlers: SwipeBattingHandlers) {
    this.targetEl = targetEl;
    this.handlers = handlers;

    this.trailCanvas = document.createElement('canvas');
    this.trailCanvas.className = 'sw-trail-canvas';
    this.trailCanvas.width = window.innerWidth;
    this.trailCanvas.height = window.innerHeight;
    this.ctx = this.trailCanvas.getContext('2d');
    root.appendChild(this.trailCanvas);

    window.addEventListener('resize', this.handleResize);
    this.targetEl.addEventListener('pointerdown', this.handleDown);
    window.addEventListener('pointermove', this.handleMove);
    window.addEventListener('pointerup', this.handleUp);
  }

  private readonly handleResize = (): void => {
    this.trailCanvas.width = window.innerWidth;
    this.trailCanvas.height = window.innerHeight;
  };

  private readonly handleDown = (e: PointerEvent): void => {
    if (!this.handlers.isActive()) return;
    if (e.button !== 0) return;
    this.down = true;
    this.startX = e.clientX;
    this.startY = e.clientY;
    this.lastX = e.clientX;
    this.lastY = e.clientY;
    this.startT = performance.now();
  };

  private readonly handleMove = (e: PointerEvent): void => {
    if (!this.down || !this.ctx) return;
    this.ctx.beginPath();
    this.ctx.moveTo(this.lastX, this.lastY);
    this.ctx.lineTo(e.clientX, e.clientY);
    this.ctx.strokeStyle = 'rgba(190, 242, 57, 0.78)';
    this.ctx.lineWidth = 4;
    this.ctx.lineCap = 'round';
    this.ctx.stroke();
    this.lastX = e.clientX;
    this.lastY = e.clientY;
  };

  private readonly handleUp = (e: PointerEvent): void => {
    if (!this.down) return;
    this.down = false;

    const dx = e.clientX - this.startX;
    const dy = e.clientY - this.startY;
    const dist = Math.hypot(dx, dy);
    const dtMs = Math.max(40, performance.now() - this.startT);

    if (this.fadeTimer !== null) window.clearTimeout(this.fadeTimer);
    this.fadeTimer = window.setTimeout(() => {
      this.ctx?.clearRect(0, 0, this.trailCanvas.width, this.trailCanvas.height);
    }, 240);

    // Minimum swipe gesture length so accidental taps don't swing
    if (dist < 28) return;

    const dirX = Math.max(-1, Math.min(1, dx / Math.max(dist, 1)));
    const dirY = Math.max(-1, Math.min(1, dy / Math.max(dist, 1)));
    const pxPerSec = (dist / dtMs) * 1000;
    const speedNorm = Math.max(0.35, Math.min(1.0, pxPerSec / 1400));

    this.handlers.onSwipeShot(dirX, dirY, speedNorm);
  };

  dispose(): void {
    if (this.fadeTimer !== null) window.clearTimeout(this.fadeTimer);
    window.removeEventListener('resize', this.handleResize);
    this.targetEl.removeEventListener('pointerdown', this.handleDown);
    window.removeEventListener('pointermove', this.handleMove);
    window.removeEventListener('pointerup', this.handleUp);
    this.trailCanvas.remove();
  }
}
