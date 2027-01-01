import type { MatchFormat } from '@/core/types';
import type { CrowdAudioState } from '@/audio/CrowdAudio';

export interface BroadcastChromeHandlers {
  onToggleAudio: () => void;
  onToggleSettings: () => void;
  onToggleAssetStudio: () => void;
  onToggleTeams?: () => void;
  onToggleTournament?: () => void;
  onGoHome?: () => void;
  onToggleFullscreen: () => void;
  onPlayAction: () => void;
  onTogglePaceSpin?: () => void;
}

/**
 * Clean sports-broadcast UI shell inspired by modern live web-cricket presentation,
 * using 100% original ZONK CAM CRICKET branding.
 * - Top slim match bar (logo, fixture, score/best)
 * - Left floating ready card with lime CTA + real Webcam / Swipe control switcher
 * - Bottom-right real getUserMedia Webcam PiP card (stays strictly on-device)
 * - Bottom slim utility bar (mode, sound, fullscreen, Settings drawer toggle)
 */
export class BroadcastChrome {
  private readonly root: HTMLElement;
  private readonly wrapper: HTMLDivElement;
  private readonly fixtureEl: HTMLDivElement;
  private readonly bestLabelEl: HTMLSpanElement;
  private readonly bestEl: HTMLElement;
  private readonly cardEl: HTMLElement;
  private readonly resumeBtn: HTMLButtonElement;
  private readonly tabWebcamBtn: HTMLButtonElement;
  private readonly tabSwipeBtn: HTMLButtonElement;
  private readonly camPipEl: HTMLElement;
  private readonly camVideoEl: HTMLVideoElement;
  private readonly camStatusEl: HTMLSpanElement;
  private readonly camHintEl: HTMLParagraphElement;
  private readonly soundBtn: HTMLButtonElement;
  private readonly fsBtn: HTMLButtonElement;
  private readonly settingsBtn: HTMLButtonElement;
  private readonly studioBtn: HTMLButtonElement;
  private readonly handlers: BroadcastChromeHandlers;

  private stream: MediaStream | null = null;
  private webcamMode = false;
  private cardVisible = true;
  private settingsOpen = false;

  constructor(root: HTMLElement, handlers: BroadcastChromeHandlers) {
    this.root = root;
    this.handlers = handlers;

    this.wrapper = document.createElement('div');
    this.wrapper.className = 'bc-shell';
    this.wrapper.innerHTML = `
      <header class="bc-topbar">
        <div class="bc-logo" aria-label="ZONK CRICKET">
          <span class="bc-logo-main">ZONK</span>
          <span class="bc-logo-tag">/CRICKET</span>
        </div>
        <div class="bc-fixture" data-el="fixture">IND v ENG · T20 INTERNATIONAL</div>
        <div class="bc-best"><span>Personal best</span> <strong>0 runs</strong></div>
      </header>

      <section class="bc-ready-card" data-el="ready-card" aria-label="Match Ready">
        <div class="bc-card-eyebrow">PLAY ON HOLD</div>
        <h1 class="bc-card-title">READY WHEN<br/>YOU ARE.</h1>
        <p class="bc-card-copy">Step into the crease whenever you're ready.</p>
        <button type="button" class="bc-cta" data-el="resume">Start match →</button>

        <div class="bc-mode-tabs">
          <button type="button" class="bc-mode-tab" data-el="tab-webcam">Play with webcam</button>
          <button type="button" class="bc-mode-tab is-active" data-el="tab-swipe">Swipe &amp; keys</button>
        </div>

        <div class="bc-card-notes">
          <p>Free to play. No sign-in. Camera video stays strictly on this device.</p>
          <p data-el="control-note">Drag to orbit · Keys 1–5 camera · Use Settings to customize stadium &amp; kits.</p>
        </div>
      </section>

      <aside class="bc-cam-pip" data-el="cam-pip" hidden>
        <div class="bc-cam-frame">
          <video class="bc-cam-video" data-el="cam-video" playsinline muted autoplay></video>
          <div class="bc-cam-guide" aria-hidden="true"></div>
          <span class="bc-cam-badge" data-el="cam-status">CAMERA OFF</span>
        </div>
        <p class="bc-cam-caption" data-el="cam-hint">
          Enable webcam permission to preview your batting stance.
        </p>
      </aside>

      <footer class="bc-bottombar">
        <div class="bc-bottom-left">
          <button type="button" class="bc-text-btn" data-el="home-btn">← Home</button>
          <button type="button" class="bc-text-btn" data-el="pace-spin-btn">Pace → Spin</button>
          <button type="button" class="bc-text-btn" data-el="how-btn">Match Menu</button>
        </div>
        <div class="bc-bottom-right">
          <button type="button" class="bc-settings-btn" data-el="tournament-btn">Tournament</button>
          <button type="button" class="bc-settings-btn" data-el="teams-btn">Teams &amp; Squads</button>
          <button type="button" class="bc-settings-btn" data-el="studio-btn">Asset Studio</button>
          <button type="button" class="bc-icon-btn" data-el="sound-btn" title="Toggle Sound (U)" aria-label="Toggle Sound">🔇</button>
          <button type="button" class="bc-icon-btn" data-el="fs-btn" title="Toggle Fullscreen" aria-label="Toggle Fullscreen">⛶</button>
          <button type="button" class="bc-settings-btn" data-el="settings-btn">▸ Settings</button>
        </div>
      </footer>
    `;

    this.fixtureEl = this.wrapper.querySelector('[data-el="fixture"]') as HTMLDivElement;
    this.bestLabelEl = this.wrapper.querySelector('.bc-best span') as HTMLSpanElement;
    this.bestEl = this.wrapper.querySelector('.bc-best strong') as HTMLElement;
    this.cardEl = this.wrapper.querySelector('[data-el="ready-card"]') as HTMLElement;
    this.resumeBtn = this.wrapper.querySelector('[data-el="resume"]') as HTMLButtonElement;
    this.tabWebcamBtn = this.wrapper.querySelector('[data-el="tab-webcam"]') as HTMLButtonElement;
    this.tabSwipeBtn = this.wrapper.querySelector('[data-el="tab-swipe"]') as HTMLButtonElement;
    this.camPipEl = this.wrapper.querySelector('[data-el="cam-pip"]') as HTMLElement;
    this.camVideoEl = this.wrapper.querySelector('[data-el="cam-video"]') as HTMLVideoElement;
    this.camStatusEl = this.wrapper.querySelector('[data-el="cam-status"]') as HTMLSpanElement;
    this.camHintEl = this.wrapper.querySelector('[data-el="cam-hint"]') as HTMLParagraphElement;
    this.soundBtn = this.wrapper.querySelector('[data-el="sound-btn"]') as HTMLButtonElement;
    this.fsBtn = this.wrapper.querySelector('[data-el="fs-btn"]') as HTMLButtonElement;
    this.settingsBtn = this.wrapper.querySelector('[data-el="settings-btn"]') as HTMLButtonElement;
    this.studioBtn = this.wrapper.querySelector('[data-el="studio-btn"]') as HTMLButtonElement;
    const howBtn = this.wrapper.querySelector('[data-el="how-btn"]') as HTMLButtonElement;
    const homeBtn = this.wrapper.querySelector('[data-el="home-btn"]') as HTMLButtonElement;
    const paceSpinBtn = this.wrapper.querySelector('[data-el="pace-spin-btn"]') as HTMLButtonElement;
    const teamsBtn = this.wrapper.querySelector('[data-el="teams-btn"]') as HTMLButtonElement;
    const tournamentBtn = this.wrapper.querySelector('[data-el="tournament-btn"]') as HTMLButtonElement;

    this.resumeBtn.addEventListener('click', this.handleResume);
    this.tabWebcamBtn.addEventListener('click', this.handleSelectWebcam);
    this.tabSwipeBtn.addEventListener('click', this.handleSelectSwipe);
    this.soundBtn.addEventListener('click', this.handleToggleSound);
    this.fsBtn.addEventListener('click', this.handleToggleFullscreen);
    this.settingsBtn.addEventListener('click', this.handleToggleSettings);
    this.studioBtn.addEventListener('click', this.handleOpenStudio);
    howBtn.addEventListener('click', this.handleToggleCard);
    homeBtn.addEventListener('click', this.handleGoHome);
    paceSpinBtn.addEventListener('click', this.handlePaceSpin);
    teamsBtn.addEventListener('click', this.handleOpenTeams);
    tournamentBtn.addEventListener('click', this.handleOpenTournament);
    window.addEventListener('keydown', this.handleEscape);

    this.root.appendChild(this.wrapper);
  }

  private readonly handleResume = (): void => {
    this.cardVisible = false;
    this.cardEl.hidden = true;
    this.handlers.onPlayAction();
  };

  private readonly handleToggleCard = (): void => {
    this.cardVisible = !this.cardVisible;
    this.cardEl.hidden = !this.cardVisible;
  };

  private readonly handleEscape = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') {
      this.handleToggleCard();
    }
  };

  private readonly handleSelectWebcam = (): void => {
    this.webcamMode = true;
    this.tabWebcamBtn.classList.add('is-active');
    this.tabSwipeBtn.classList.remove('is-active');
    this.camPipEl.hidden = false;
    void this.startCamera();
  };

  private readonly handleSelectSwipe = (): void => {
    this.webcamMode = false;
    this.tabSwipeBtn.classList.add('is-active');
    this.tabWebcamBtn.classList.remove('is-active');
    this.stopCamera();
    this.camPipEl.hidden = true;
  };

  private readonly handleToggleSound = (): void => {
    this.handlers.onToggleAudio();
  };

  private readonly handleToggleFullscreen = (): void => {
    this.handlers.onToggleFullscreen();
  };

  private readonly handleOpenStudio = (): void => {
    this.handlers.onToggleAssetStudio();
  };

  private readonly handlePaceSpin = (): void => {
    this.handlers.onTogglePaceSpin?.();
  };

  private readonly handleOpenTeams = (): void => {
    this.handlers.onToggleTeams?.();
  };

  private readonly handleOpenTournament = (): void => {
    this.handlers.onToggleTournament?.();
  };

  private readonly handleGoHome = (): void => {
    this.handlers.onGoHome?.();
  };

  setMatchChromeVisible(visible: boolean): void {
    this.wrapper.hidden = !visible;
    if (visible) {
      this.cardVisible = false;
      this.cardEl.hidden = true;
    }
  }

  hideReadyCard(): void {
    this.cardVisible = false;
    this.cardEl.hidden = true;
  }

  private readonly handleToggleSettings = (): void => {
    this.settingsOpen = !this.settingsOpen;
    this.settingsBtn.textContent = this.settingsOpen ? '▾ Settings' : '▸ Settings';
    this.settingsBtn.classList.toggle('is-active', this.settingsOpen);
    this.handlers.onToggleSettings();
  };

  private async startCamera(): Promise<void> {
    if (this.stream) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      this.camStatusEl.textContent = 'NO CAMERA';
      this.camHintEl.textContent = 'Webcam API unavailable in this browser or context.';
      return;
    }

    this.camStatusEl.textContent = 'CONNECTING…';
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 480 }, height: { ideal: 360 }, facingMode: 'user' },
        audio: false,
      });
      if (!this.webcamMode) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      this.stream = stream;
      this.camVideoEl.srcObject = stream;
      this.camStatusEl.textContent = '● CAMERA ON';
      this.camStatusEl.classList.add('is-live');
      this.camHintEl.textContent =
        'Bring either hand into view. Tilt the camera down if your hands are below the frame.';
    } catch {
      this.camStatusEl.textContent = 'BLOCKED';
      this.camStatusEl.classList.remove('is-live');
      this.camHintEl.textContent =
        'Camera permission denied. Allow camera access or switch to Swipe & keys.';
    }
  }

  private stopCamera(): void {
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    this.camVideoEl.srcObject = null;
    this.camStatusEl.textContent = 'CAMERA OFF';
    this.camStatusEl.classList.remove('is-live');
  }

  private battingCode = 'IND';
  private bowlingCode = 'ENG';

  setFixtureTeams(battingCode: string, bowlingCode: string, format: MatchFormat): void {
    this.battingCode = battingCode;
    this.bowlingCode = bowlingCode;
    this.setKitFormat(format);
  }

  setKitFormat(format: MatchFormat): void {
    const label =
      format === 'T20'
        ? `${this.battingCode} v ${this.bowlingCode} · T20 INTERNATIONAL`
        : format === 'ODI'
          ? `${this.battingCode} v ${this.bowlingCode} · ONE DAY INTERNATIONAL`
          : `${this.battingCode} v ${this.bowlingCode} · TEST MATCH`;
    this.fixtureEl.textContent = label;
  }

  updateAudioState(state: CrowdAudioState): void {
    const active = state.enabled && !state.muted;
    this.soundBtn.textContent = active ? '🔊' : '🔇';
  }

  updateScoreSummary(bestRuns: number, liveSummary?: string): void {
    if (liveSummary) {
      this.bestLabelEl.textContent = `Live · Best ${bestRuns}`;
      this.bestEl.textContent = liveSummary;
    } else {
      this.bestLabelEl.textContent = 'Personal best';
      this.bestEl.textContent = `${bestRuns} runs`;
    }
  }

  dispose(): void {
    this.stopCamera();
    this.resumeBtn.removeEventListener('click', this.handleResume);
    this.tabWebcamBtn.removeEventListener('click', this.handleSelectWebcam);
    this.tabSwipeBtn.removeEventListener('click', this.handleSelectSwipe);
    this.soundBtn.removeEventListener('click', this.handleToggleSound);
    this.fsBtn.removeEventListener('click', this.handleToggleFullscreen);
    this.settingsBtn.removeEventListener('click', this.handleToggleSettings);
    this.studioBtn.removeEventListener('click', this.handleOpenStudio);
    window.removeEventListener('keydown', this.handleEscape);
    this.wrapper.remove();
  }
}
