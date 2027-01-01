import { APP_TITLE, APP_VERSION, CURRENT_PHASE } from '@/core/config';
import type { EngineCapabilities, GraphicsQuality, RuntimeMetrics } from '@/core/types';
import { formatBackendLabel } from '@/engine/capabilities';

export interface PhaseOneHudHandlers {
  onQualityChange: (quality: GraphicsQuality) => void;
  onToggleBackend: () => void;
  onResetCamera: () => void;
}

/**
 * Minimal Phase 1 rendering diagnostic overlay.
 * Verifies active backend (WebGPU / WebGL fallback), performance metrics, and quality presets.
 */
export class PhaseOneHud {
  private readonly root: HTMLElement;
  private readonly container: HTMLDivElement;
  private readonly backendBadge: HTMLSpanElement;
  private readonly adapterEl: HTMLDivElement;
  private readonly fallbackNoteEl: HTMLDivElement;
  private readonly fpsEl: HTMLSpanElement;
  private readonly frameEl: HTMLSpanElement;
  private readonly drawsEl: HTMLSpanElement;
  private readonly trisEl: HTMLSpanElement;
  private readonly dprEl: HTMLSpanElement;
  private readonly memEl: HTMLSpanElement;
  private readonly qualitySelect: HTMLSelectElement;
  private readonly toggleBackendBtn: HTMLButtonElement;
  private readonly resetCameraBtn: HTMLButtonElement;
  private readonly handlers: PhaseOneHudHandlers;

  constructor(
    root: HTMLElement,
    initialQuality: GraphicsQuality,
    handlers: PhaseOneHudHandlers,
  ) {
    this.root = root;
    this.handlers = handlers;

    this.container = document.createElement('div');
    this.container.className = 'p1-hud';

    this.container.innerHTML = `
      <div class="p1-brand">
        <div class="p1-brand-title">
          <span class="p1-brand-dot" aria-hidden="true"></span>
          <span>${APP_TITLE}</span>
        </div>
        <div class="p1-brand-sub">Phase ${CURRENT_PHASE} · Rendering Foundation · v${APP_VERSION}</div>
      </div>

      <aside class="p1-panel" aria-label="Renderer Diagnostics">
        <div class="p1-panel-header">
          <span class="p1-panel-title">Renderer Status</span>
          <span class="p1-badge p1-badge--webgl2" data-el="badge">Initializing</span>
        </div>
        <div class="p1-adapter" data-el="adapter">Probing GPU capabilities…</div>
        <div class="p1-fallback-note" data-el="fallback" hidden></div>

        <div class="p1-metrics">
          <div class="p1-metric"><span class="p1-metric-label">FPS</span><span class="p1-metric-value" data-el="fps">--</span></div>
          <div class="p1-metric"><span class="p1-metric-label">Frame</span><span class="p1-metric-value" data-el="frame">-- ms</span></div>
          <div class="p1-metric"><span class="p1-metric-label">Draws</span><span class="p1-metric-value" data-el="draws">--</span></div>
          <div class="p1-metric"><span class="p1-metric-label">Tris</span><span class="p1-metric-value" data-el="tris">--</span></div>
          <div class="p1-metric"><span class="p1-metric-label">Scale</span><span class="p1-metric-value" data-el="dpr">--</span></div>
          <div class="p1-metric"><span class="p1-metric-label">Geom/Tex</span><span class="p1-metric-value" data-el="mem">--</span></div>
        </div>

        <div class="p1-controls">
          <div class="p1-control-row">
            <label class="p1-label" for="p1-quality-select">Graphics Preset</label>
            <select id="p1-quality-select" class="p1-select" data-el="quality">
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="ultra">Ultra</option>
            </select>
          </div>
          <div class="p1-button-row">
            <button type="button" class="p1-button" data-el="toggle-backend">Force WebGL</button>
            <button type="button" class="p1-button" data-el="reset-camera">Reset View</button>
          </div>
        </div>
      </aside>

      <div class="p1-hint">Drag to orbit · Scroll to zoom · Right-drag to pan · R to reset view</div>
    `;

    this.backendBadge = this.container.querySelector('[data-el="badge"]') as HTMLSpanElement;
    this.adapterEl = this.container.querySelector('[data-el="adapter"]') as HTMLDivElement;
    this.fallbackNoteEl = this.container.querySelector('[data-el="fallback"]') as HTMLDivElement;
    this.fpsEl = this.container.querySelector('[data-el="fps"]') as HTMLSpanElement;
    this.frameEl = this.container.querySelector('[data-el="frame"]') as HTMLSpanElement;
    this.drawsEl = this.container.querySelector('[data-el="draws"]') as HTMLSpanElement;
    this.trisEl = this.container.querySelector('[data-el="tris"]') as HTMLSpanElement;
    this.dprEl = this.container.querySelector('[data-el="dpr"]') as HTMLSpanElement;
    this.memEl = this.container.querySelector('[data-el="mem"]') as HTMLSpanElement;
    this.qualitySelect = this.container.querySelector('[data-el="quality"]') as HTMLSelectElement;
    this.toggleBackendBtn = this.container.querySelector('[data-el="toggle-backend"]') as HTMLButtonElement;
    this.resetCameraBtn = this.container.querySelector('[data-el="reset-camera"]') as HTMLButtonElement;

    this.qualitySelect.value = initialQuality;

    this.qualitySelect.addEventListener('change', this.handleQualityChange);
    this.toggleBackendBtn.addEventListener('click', this.handleToggleBackend);
    this.resetCameraBtn.addEventListener('click', this.handleResetCamera);

    this.root.appendChild(this.container);
  }

  private readonly handleQualityChange = (): void => {
    this.handlers.onQualityChange(this.qualitySelect.value as GraphicsQuality);
  };

  private readonly handleToggleBackend = (): void => {
    this.handlers.onToggleBackend();
  };

  private readonly handleResetCamera = (): void => {
    this.handlers.onResetCamera();
  };

  updateCapabilities(caps: EngineCapabilities): void {
    const label = formatBackendLabel(caps.activeBackend);
    this.backendBadge.textContent = label;
    this.backendBadge.className = `p1-badge p1-badge--${caps.activeBackend}`;

    this.adapterEl.textContent = `Adapter: ${caps.adapterName}`;

    if (caps.fallbackReason && caps.activeBackend !== 'webgpu') {
      this.fallbackNoteEl.hidden = false;
      this.fallbackNoteEl.textContent = `Fallback: ${caps.fallbackReason}`;
    } else {
      this.fallbackNoteEl.hidden = true;
      this.fallbackNoteEl.textContent = '';
    }

    if (!caps.webgpuSupported) {
      this.toggleBackendBtn.disabled = true;
      this.toggleBackendBtn.textContent = 'WebGPU N/A';
      this.toggleBackendBtn.style.opacity = '0.55';
    } else {
      this.toggleBackendBtn.disabled = false;
      this.toggleBackendBtn.style.opacity = '1';
      this.toggleBackendBtn.textContent =
        caps.activeBackend === 'webgpu' ? 'Test WebGL Fallback' : 'Switch to WebGPU';
    }
  }

  updateMetrics(metrics: RuntimeMetrics): void {
    this.fpsEl.textContent = `${Math.round(metrics.fps)}`;
    this.frameEl.textContent = `${metrics.frameTimeMs.toFixed(1)} ms`;
    this.drawsEl.textContent = `${metrics.drawCalls}`;
    this.trisEl.textContent = `${metrics.triangles.toLocaleString()}`;
    this.dprEl.textContent = `${metrics.pixelRatio.toFixed(2)}×`;
    this.memEl.textContent = `${metrics.geometries}/${metrics.textures}`;
  }

  showFatalError(message: string): void {
    const overlay = document.createElement('div');
    overlay.className = 'p1-fatal';
    overlay.innerHTML = `
      <div class="p1-fatal-card" role="alert">
        <h2>Renderer Initialization Failed</h2>
        <p></p>
      </div>
    `;
    const p = overlay.querySelector('p');
    if (p) p.textContent = message;
    this.root.appendChild(overlay);
  }

  dispose(): void {
    this.qualitySelect.removeEventListener('change', this.handleQualityChange);
    this.toggleBackendBtn.removeEventListener('click', this.handleToggleBackend);
    this.resetCameraBtn.removeEventListener('click', this.handleResetCamera);
    this.container.remove();
  }
}
