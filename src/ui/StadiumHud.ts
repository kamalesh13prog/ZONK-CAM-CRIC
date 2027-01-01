import { APP_TITLE, APP_VERSION, CURRENT_PHASE } from '@/core/config';
import type {
  EngineCapabilities,
  GraphicsQuality,
  MatchFormat,
  RuntimeMetrics,
  StadiumCameraView,
  TimeOfDayPreset,
} from '@/core/types';
import { CRICKET_ANIMATION_STATES, type CricketAnimationState } from '@/assets/types';
import type { CrowdAudioState } from '@/audio/CrowdAudio';
import { formatBackendLabel } from '@/engine/capabilities';
import type { PlayerGender } from '@/players/physiques';

export interface StadiumHudHandlers {
  onQualityChange: (quality: GraphicsQuality) => void;
  onTimeOfDayChange: (preset: TimeOfDayPreset) => void;
  onCameraViewChange: (view: StadiumCameraView) => void;
  onKitFormatChange: (format: MatchFormat) => void;
  onSquadGenderChange: (gender: PlayerGender) => void;
  onAnimationStateChange: (state: CricketAnimationState) => void;
  onOpenAssetStudio: () => void;
  onTogglePostFx: () => void;
  onToggleAdaptive?: () => void;
  onToggleSkeleton: () => void;
  onCrowdCheer: () => void;
  onCrowdCelebrate: () => void;
  onToggleAudio: () => void;
  onAudioVolumeChange: (volume: number) => void;
  onToggleBackend: () => void;
  onResetCamera: () => void;
}

/**
 * Phase 2 Stadium & Renderer HUD.
 * Preserves all Phase 1 renderer diagnostics and adds live controls for
 * lighting presets (Morning/Afternoon/Night), camera views, and crowd cheer test.
 */
export class StadiumHud {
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
  private readonly crowdEl: HTMLSpanElement;
  private readonly qualitySelect: HTMLSelectElement;
  private readonly toggleBackendBtn: HTMLButtonElement;
  private readonly resetCameraBtn: HTMLButtonElement;
  private readonly postFxBtn: HTMLButtonElement;
  private readonly skeletonBtn: HTMLButtonElement;
  private readonly openStudioBtn: HTMLButtonElement;
  private readonly cheerBtn: HTMLButtonElement;
  private readonly celebrateBtn: HTMLButtonElement;
  private readonly audioToggleBtn: HTMLButtonElement;
  private readonly audioVolumeSlider: HTMLInputElement;
  private readonly collapseBtn: HTMLButtonElement;
  private readonly panelBody: HTMLDivElement;
  private readonly timeButtons: NodeListOf<HTMLButtonElement>;
  private readonly viewButtons: NodeListOf<HTMLButtonElement>;
  private readonly kitButtons: NodeListOf<HTMLButtonElement>;
  private readonly genderButtons: NodeListOf<HTMLButtonElement>;
  private readonly animSelect: HTMLSelectElement;
  private readonly handlers: StadiumHudHandlers;
  private panelCollapsed = false;

  constructor(
    root: HTMLElement,
    initialQuality: GraphicsQuality,
    initialTimeOfDay: TimeOfDayPreset,
    initialView: StadiumCameraView,
    handlers: StadiumHudHandlers,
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
        <div class="p1-brand-sub">Phase ${CURRENT_PHASE} · AAA Graphics & Players · v${APP_VERSION}</div>
      </div>

      <aside class="p1-panel" aria-label="Stadium & Renderer Controls">
        <div class="p1-panel-header">
          <span class="p1-panel-title">Renderer Status</span>
          <div class="p2-header-actions">
            <span class="p1-badge p1-badge--webgl2" data-el="badge">Initializing</span>
            <button type="button" class="p2-collapse-btn" data-el="collapse" title="Toggle panel" aria-label="Toggle diagnostics panel">−</button>
          </div>
        </div>

        <div data-el="panel-body">
          <div class="p1-adapter" data-el="adapter">Probing GPU capabilities…</div>
          <div class="p1-fallback-note" data-el="fallback" hidden></div>

          <div class="p1-metrics">
            <div class="p1-metric"><span class="p1-metric-label">FPS</span><span class="p1-metric-value" data-el="fps">--</span></div>
            <div class="p1-metric"><span class="p1-metric-label">Frame</span><span class="p1-metric-value" data-el="frame">-- ms</span></div>
            <div class="p1-metric"><span class="p1-metric-label">Draws</span><span class="p1-metric-value" data-el="draws">--</span></div>
            <div class="p1-metric"><span class="p1-metric-label">Tris</span><span class="p1-metric-value" data-el="tris">--</span></div>
            <div class="p1-metric"><span class="p1-metric-label">Scale</span><span class="p1-metric-value" data-el="dpr">--</span></div>
            <div class="p1-metric"><span class="p1-metric-label">Crowd</span><span class="p1-metric-value" data-el="crowd">--</span></div>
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
            <div class="p1-control-row">
              <span class="p1-label" data-el="adaptive-status">HIGH | ADAPTIVE STANDBY</span>
              <button type="button" class="p1-button" data-el="toggle-adaptive">Adaptive: On</button>
            </div>

            <div class="p2-control-group">
              <span class="p1-label">Lighting Preset</span>
              <div class="p2-pill-row">
                <button type="button" class="p2-pill" data-time="morning">Morning</button>
                <button type="button" class="p2-pill" data-time="afternoon">Afternoon</button>
                <button type="button" class="p2-pill" data-time="night">Night</button>
              </div>
            </div>

            <div class="p2-control-group">
              <span class="p1-label">Camera View</span>
              <div class="p2-pill-row p2-pill-row--4">
                <button type="button" class="p2-pill" data-view="field">Field</button>
                <button type="button" class="p2-pill" data-view="overview">Over</button>
                <button type="button" class="p2-pill" data-view="pavilion">Pav</button>
                <button type="button" class="p2-pill" data-view="bowler">Bowl</button>
                <button type="button" class="p2-pill" data-view="player">Close</button>
                <button type="button" class="p2-pill" data-view="batsman">Batter</button>
                <button type="button" class="p2-pill" data-view="ball_track">Track</button>
                <button type="button" class="p2-pill" data-view="boundary">Bound</button>
                <button type="button" class="p2-pill" data-view="ball">Ball</button>
                <button type="button" class="p2-pill" data-view="bat">Bat</button>
              </div>
            </div>

            <div class="p2-control-group">
              <span class="p1-label">Match Format</span>
              <div class="p2-pill-row">
                <button type="button" class="p2-pill is-active" data-kit="T20">T20</button>
                <button type="button" class="p2-pill" data-kit="ODI">ODI</button>
                <button type="button" class="p2-pill" data-kit="TEST">Test</button>
              </div>
            </div>

            <div class="p1-control-row">
              <span class="p1-label">Physiques</span>
              <div class="p2-pill-row p2-pill-row--2">
                <button type="button" class="p2-pill is-active" data-gender="male">Men</button>
                <button type="button" class="p2-pill" data-gender="female">Women</button>
              </div>
            </div>

            <div class="p1-control-row">
              <label class="p1-label" for="p3-anim-select">Animation State</label>
              <select id="p3-anim-select" class="p1-select" data-el="player-anim">
                ${CRICKET_ANIMATION_STATES.map((s) => `<option value="${s.id}">${s.label}</option>`).join('')}
              </select>
            </div>

            <button type="button" class="p1-button p2-cheer-btn" data-el="open-studio">Open 3D Asset Studio (G)</button>

            <div class="p1-button-row">
              <button type="button" class="p1-button" data-el="toggle-backend">Force WebGL</button>
              <button type="button" class="p1-button" data-el="toggle-postfx">Post-FX: On</button>
            </div>

            <div class="p1-button-row">
              <button type="button" class="p1-button" data-el="toggle-skeleton">Bones: Off</button>
              <button type="button" class="p1-button" data-el="reset-camera">Reset View (R)</button>
            </div>

            <div class="p1-button-row">
              <button type="button" class="p1-button p2-cheer-btn" data-el="cheer">Cheer (C)</button>
              <button type="button" class="p1-button p2-roar-btn" data-el="celebrate">Big Roar (V)</button>
            </div>

            <div class="p2-audio-row">
              <button type="button" class="p1-button p2-audio-btn" data-el="audio-toggle">Sound: Off</button>
              <input
                type="range"
                class="p2-slider"
                min="0"
                max="100"
                value="65"
                data-el="audio-volume"
                aria-label="Crowd sound volume"
              />
            </div>
          </div>
        </div>
      </aside>

      <div class="p1-hint">1–5 Camera (5 Player Close-Up) · M/A/N Light · P Post-FX · C Cheer · V Roar · U Sound</div>
    `;

    this.backendBadge = this.container.querySelector('[data-el="badge"]') as HTMLSpanElement;
    this.adapterEl = this.container.querySelector('[data-el="adapter"]') as HTMLDivElement;
    this.fallbackNoteEl = this.container.querySelector('[data-el="fallback"]') as HTMLDivElement;
    this.fpsEl = this.container.querySelector('[data-el="fps"]') as HTMLSpanElement;
    this.frameEl = this.container.querySelector('[data-el="frame"]') as HTMLSpanElement;
    this.drawsEl = this.container.querySelector('[data-el="draws"]') as HTMLSpanElement;
    this.trisEl = this.container.querySelector('[data-el="tris"]') as HTMLSpanElement;
    this.dprEl = this.container.querySelector('[data-el="dpr"]') as HTMLSpanElement;
    this.crowdEl = this.container.querySelector('[data-el="crowd"]') as HTMLSpanElement;
    this.qualitySelect = this.container.querySelector('[data-el="quality"]') as HTMLSelectElement;
    this.toggleBackendBtn = this.container.querySelector('[data-el="toggle-backend"]') as HTMLButtonElement;
    this.postFxBtn = this.container.querySelector('[data-el="toggle-postfx"]') as HTMLButtonElement;
    this.skeletonBtn = this.container.querySelector('[data-el="toggle-skeleton"]') as HTMLButtonElement;
    this.openStudioBtn = this.container.querySelector('[data-el="open-studio"]') as HTMLButtonElement;
    this.resetCameraBtn = this.container.querySelector('[data-el="reset-camera"]') as HTMLButtonElement;
    this.cheerBtn = this.container.querySelector('[data-el="cheer"]') as HTMLButtonElement;
    this.celebrateBtn = this.container.querySelector('[data-el="celebrate"]') as HTMLButtonElement;
    this.audioToggleBtn = this.container.querySelector('[data-el="audio-toggle"]') as HTMLButtonElement;
    this.audioVolumeSlider = this.container.querySelector('[data-el="audio-volume"]') as HTMLInputElement;
    this.collapseBtn = this.container.querySelector('[data-el="collapse"]') as HTMLButtonElement;
    this.panelBody = this.container.querySelector('[data-el="panel-body"]') as HTMLDivElement;
    this.timeButtons = this.container.querySelectorAll<HTMLButtonElement>('[data-time]');
    this.viewButtons = this.container.querySelectorAll<HTMLButtonElement>('[data-view]');
    this.kitButtons = this.container.querySelectorAll<HTMLButtonElement>('[data-kit]');
    this.genderButtons = this.container.querySelectorAll<HTMLButtonElement>('[data-gender]');
    this.animSelect = this.container.querySelector('[data-el="player-anim"]') as HTMLSelectElement;

    this.qualitySelect.value = initialQuality;
    this.animSelect.value = 'batting_stance';
    this.setActiveTimeOfDay(initialTimeOfDay);
    this.setActiveCameraView(initialView);

    this.qualitySelect.addEventListener('change', this.handleQualityChange);
    this.toggleBackendBtn.addEventListener('click', this.handleToggleBackend);
    this.postFxBtn.addEventListener('click', this.handleTogglePostFx);
    this.container.querySelector('[data-el="toggle-adaptive"]')?.addEventListener('click', () => {
      this.handlers.onToggleAdaptive?.();
    });
    this.skeletonBtn.addEventListener('click', this.handleToggleSkeleton);
    this.openStudioBtn.addEventListener('click', this.handleOpenStudio);
    this.resetCameraBtn.addEventListener('click', this.handleResetCamera);
    this.cheerBtn.addEventListener('click', this.handleCheer);
    this.celebrateBtn.addEventListener('click', this.handleCelebrate);
    this.audioToggleBtn.addEventListener('click', this.handleAudioToggle);
    this.audioVolumeSlider.addEventListener('input', this.handleAudioVolume);
    this.collapseBtn.addEventListener('click', this.handleCollapse);

    this.timeButtons.forEach((btn) => {
      btn.addEventListener('click', this.handleTimeClick);
    });
    this.viewButtons.forEach((btn) => {
      btn.addEventListener('click', this.handleViewClick);
    });
    this.kitButtons.forEach((btn) => {
      btn.addEventListener('click', this.handleKitClick);
    });
    this.genderButtons.forEach((btn) => {
      btn.addEventListener('click', this.handleGenderClick);
    });
    this.animSelect.addEventListener('change', this.handleAnimChange);

    this.root.appendChild(this.container);
  }

  private readonly handleQualityChange = (): void => {
    this.handlers.onQualityChange(this.qualitySelect.value as GraphicsQuality);
  };

  private readonly handleToggleBackend = (): void => {
    this.handlers.onToggleBackend();
  };

  private readonly handleTogglePostFx = (): void => {
    this.handlers.onTogglePostFx();
  };

  private readonly handleToggleSkeleton = (): void => {
    this.handlers.onToggleSkeleton();
  };

  private readonly handleOpenStudio = (): void => {
    this.handlers.onOpenAssetStudio();
  };

  private readonly handleKitClick = (event: Event): void => {
    const format = (event.currentTarget as HTMLButtonElement).dataset.kit as MatchFormat;
    this.handlers.onKitFormatChange(format);
  };

  private readonly handleGenderClick = (event: Event): void => {
    const gender = (event.currentTarget as HTMLButtonElement).dataset.gender as PlayerGender;
    this.handlers.onSquadGenderChange(gender);
  };

  private readonly handleAnimChange = (): void => {
    const state = this.animSelect.value as CricketAnimationState;
    this.handlers.onAnimationStateChange(state);
  };

  private readonly handleResetCamera = (): void => {
    this.handlers.onResetCamera();
  };

  private readonly handleCheer = (): void => {
    this.handlers.onCrowdCheer();
  };

  private readonly handleCelebrate = (): void => {
    this.handlers.onCrowdCelebrate();
  };

  private readonly handleAudioToggle = (): void => {
    this.handlers.onToggleAudio();
  };

  private readonly handleAudioVolume = (): void => {
    this.handlers.onAudioVolumeChange(Number(this.audioVolumeSlider.value) / 100);
  };

  private readonly handleCollapse = (): void => {
    this.panelCollapsed = !this.panelCollapsed;
    this.panelBody.hidden = this.panelCollapsed;
    this.collapseBtn.textContent = this.panelCollapsed ? '+' : '−';
  };

  private readonly handleTimeClick = (event: Event): void => {
    const preset = (event.currentTarget as HTMLButtonElement).dataset.time as TimeOfDayPreset;
    this.handlers.onTimeOfDayChange(preset);
  };

  private readonly handleViewClick = (event: Event): void => {
    const view = (event.currentTarget as HTMLButtonElement).dataset.view as StadiumCameraView;
    this.handlers.onCameraViewChange(view);
  };

  setPanelVisible(visible: boolean): void {
    this.container.hidden = !visible;
  }

  setActiveQuality(quality: GraphicsQuality): void {
    this.qualitySelect.value = quality;
  }

  setActiveTimeOfDay(preset: TimeOfDayPreset): void {
    this.timeButtons.forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.time === preset);
    });
  }

  setActiveCameraView(view: StadiumCameraView): void {
    this.viewButtons.forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.view === view);
    });
  }

  setActiveKitFormat(format: MatchFormat): void {
    this.kitButtons.forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.kit === format);
    });
  }

  setActiveSquadGender(gender: PlayerGender): void {
    this.genderButtons.forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.gender === gender);
    });
  }

  setPostFxEnabled(enabled: boolean): void {
    this.postFxBtn.textContent = enabled ? 'Post-FX: On' : 'Post-FX: Off';
    this.postFxBtn.classList.toggle('is-active', enabled);
  }

  setAdaptiveStatus(status: { enabled: boolean; active: boolean; scale: number; label: string }): void {
    const lbl = this.container.querySelector('[data-el="adaptive-status"]');
    if (lbl) lbl.textContent = status.label;
    const btn = this.container.querySelector('[data-el="toggle-adaptive"]') as HTMLButtonElement | null;
    if (btn) {
      btn.textContent = status.enabled ? 'Adaptive: On' : 'Adaptive: Off';
      btn.classList.toggle('is-active', status.active);
    }
  }

  setSkeletonOverlay(visible: boolean): void {
    this.skeletonBtn.textContent = visible ? 'Bones: On' : 'Bones: Off';
    this.skeletonBtn.classList.toggle('is-active', visible);
  }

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

  updateAudioState(state: CrowdAudioState): void {
    const active = state.enabled && !state.muted;
    this.audioToggleBtn.textContent = active ? 'Sound: On' : state.enabled ? 'Muted' : 'Sound: Off';
    this.audioToggleBtn.classList.toggle('is-active', active);
    this.audioVolumeSlider.value = String(Math.round(state.volume * 100));
  }

  updateMetrics(metrics: RuntimeMetrics): void {
    this.fpsEl.textContent = `${Math.round(metrics.fps)}`;
    this.frameEl.textContent = `${metrics.frameTimeMs.toFixed(1)} ms`;
    this.drawsEl.textContent = `${metrics.drawCalls}`;
    this.trisEl.textContent = `${metrics.triangles.toLocaleString()}`;
    this.dprEl.textContent = `${metrics.pixelRatio.toFixed(2)}×`;
    this.crowdEl.textContent = `${metrics.crowdCount.toLocaleString()}`;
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
    this.postFxBtn.removeEventListener('click', this.handleTogglePostFx);
    this.skeletonBtn.removeEventListener('click', this.handleToggleSkeleton);
    this.openStudioBtn.removeEventListener('click', this.handleOpenStudio);
    this.resetCameraBtn.removeEventListener('click', this.handleResetCamera);
    this.cheerBtn.removeEventListener('click', this.handleCheer);
    this.celebrateBtn.removeEventListener('click', this.handleCelebrate);
    this.audioToggleBtn.removeEventListener('click', this.handleAudioToggle);
    this.audioVolumeSlider.removeEventListener('input', this.handleAudioVolume);
    this.collapseBtn.removeEventListener('click', this.handleCollapse);
    this.timeButtons.forEach((btn) => btn.removeEventListener('click', this.handleTimeClick));
    this.viewButtons.forEach((btn) => btn.removeEventListener('click', this.handleViewClick));
    this.kitButtons.forEach((btn) => btn.removeEventListener('click', this.handleKitClick));
    this.genderButtons.forEach((btn) => btn.removeEventListener('click', this.handleGenderClick));
    this.animSelect.removeEventListener('change', this.handleAnimChange);
    this.container.remove();
  }
}
