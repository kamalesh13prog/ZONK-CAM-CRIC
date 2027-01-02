import type { DifficultyLevel, GameControlMode } from '@/ai/types';
import { APP_VERSION } from '@/core/config';
import type { EngineCapabilities, MatchFormat, TimeOfDayPreset } from '@/core/types';
import { getTeamMeta } from '@/database/playersDatabase';
import type { TeamId } from '@/database/types';
import { getTeamFlagDataUrl } from '@/jerseys/teamJerseyTextures';
import { squadManager } from '@/teams/SquadManager';
import { TOURNAMENT_VENUES } from '@/tournament/types';

export type AppScreen =
  | 'loading'
  | 'home'
  | 'play_modes'
  | 'quick_setup'
  | 'toss'
  | 'match';

export interface QuickMatchDraft {
  format: MatchFormat;
  stadiumId: string;
  timeOfDay: TimeOfDayPreset;
  difficulty: DifficultyLevel;
  controlMode: GameControlMode;
}

export interface HomeScreenHandlers {
  onOpenTournament: () => void;
  onOpenSettings: () => void;
  onOpenAssetStudio: () => void;
  onOpenTeamsForQuickMatch: (draft: QuickMatchDraft) => void;
  onStartPractice: () => void;
  onConfirmMatchStart: (
    draft: QuickMatchDraft,
    batFirst: TeamId,
    bowlFirst: TeamId,
  ) => void;
  onReturnHomeFromMatch: () => void;
}

/**
 * Unified Startup, Loading Screen, Main Home Screen, Game Mode Selector,
 * Quick Match Setup, Interactive Toss & Exit-Confirm Navigation Shell.
 * Strictly prevents automatic match starts on load or refresh!
 */
export class HomeScreen {
  private readonly root: HTMLElement;
  private readonly layer: HTMLDivElement;
  private readonly handlers: HomeScreenHandlers;

  private screen: AppScreen = 'loading';
  private loadingText = 'Loading stadium & player assets…';
  private loadingPct = 18;
  private graphicsLabel = 'WebGL / WebGPU';
  private confirmExitOpen = false;

  // Quick Match setup draft
  private draft: QuickMatchDraft = {
    format: 'T20',
    stadiumId: 'zonk_oval',
    timeOfDay: 'night',
    difficulty: 'NORMAL',
    controlMode: 'human_bat_ai_bowl',
  };

  // Toss state
  private tossTeamA: TeamId = 'IND';
  private tossTeamB: TeamId = 'ENG';
  private tossWinner: TeamId | null = null;
  private tossDecision: 'bat' | 'bowl' = 'bat';

  constructor(root: HTMLElement, handlers: HomeScreenHandlers) {
    this.root = root;
    this.handlers = handlers;

    this.layer = document.createElement('div');
    this.layer.className = 'hs-root';
    this.root.appendChild(this.layer);
    this.render();
  }

  getScreen(): AppScreen {
    return this.screen;
  }

  setLoadingProgress(pct: number, text: string): void {
    this.loadingPct = Math.max(5, Math.min(100, Math.round(pct)));
    this.loadingText = text;
    if (this.screen === 'loading') {
      const bar = this.layer.querySelector('.hs-load-fill') as HTMLElement | null;
      const lbl = this.layer.querySelector('[data-el="load-txt"]') as HTMLElement | null;
      if (bar) bar.style.width = `${this.loadingPct}%`;
      if (lbl) lbl.textContent = this.loadingText;
    }
  }

  setCapabilities(caps: EngineCapabilities): void {
    this.graphicsLabel =
      caps.activeBackend === 'webgpu' ? 'WebGPU Active' : `${caps.activeBackend.toUpperCase()} Active`;
    const badge = this.layer.querySelector('[data-el="gfx-status"]') as HTMLElement | null;
    if (badge) badge.textContent = this.graphicsLabel;
  }

  showHome(): void {
    this.screen = 'home';
    this.confirmExitOpen = false;
    this.draft.format = squadManager.getFormat();
    this.render();
  }

  showPlayModes(): void {
    this.screen = 'play_modes';
    this.confirmExitOpen = false;
    this.render();
  }

  showQuickSetup(): void {
    this.screen = 'quick_setup';
    this.confirmExitOpen = false;
    this.render();
  }

  showToss(teamA: TeamId, teamB: TeamId, format: MatchFormat): void {
    this.draft.format = format;
    this.tossTeamA = teamA;
    this.tossTeamB = teamB;
    this.tossWinner = null;
    this.tossDecision = 'bat';
    this.screen = 'toss';
    this.confirmExitOpen = false;
    this.render();
  }

  enterMatchView(): void {
    this.screen = 'match';
    this.confirmExitOpen = false;
    this.render();
  }

  requestHomeExit(): void {
    if (this.screen === 'match') {
      this.confirmExitOpen = true;
      this.render();
    } else {
      this.showHome();
    }
  }

  private buildTopNav(): string {
    return `
      <header class="hs-nav">
        <button type="button" class="hs-brand-btn" data-nav="home" aria-label="ZONK CAM CRICKET 3D Home">
          <span class="hs-brand-mark">ZONK</span>
          <span class="hs-brand-sub">CAM CRICKET 3D</span>
        </button>
        <nav class="hs-nav-links" aria-label="Primary Navigation">
          <button type="button" class="hs-nav-link ${this.screen === 'home' ? 'is-active' : ''}" data-nav="home">HOME</button>
          <button type="button" class="hs-nav-link ${this.screen === 'play_modes' || this.screen === 'quick_setup' || this.screen === 'toss' ? 'is-active' : ''}" data-nav="play">PLAY</button>
          <button type="button" class="hs-nav-link" data-nav="tournaments">TOURNAMENTS</button>
          <button type="button" class="hs-nav-link" data-nav="settings">SETTINGS</button>
          <button type="button" class="hs-nav-link" data-nav="studio">ASSET STUDIO</button>
        </nav>
      </header>
    `;
  }

  private render(): void {
    if (this.screen === 'match') {
      if (this.confirmExitOpen) {
        this.layer.hidden = false;
        this.layer.className = 'hs-root hs-root--modal-only';
        this.layer.innerHTML = `
          <div class="hs-confirm-backdrop">
            <div class="hs-confirm-card" role="dialog" aria-modal="true" aria-label="Return to Home">
              <h3>Return to Home Screen?</h3>
              <p>Your active live match will be paused and abandoned if you exit now.</p>
              <div class="hs-confirm-actions">
                <button type="button" class="hs-btn-ghost" data-el="stay-match">Stay in Match</button>
                <button type="button" class="hs-btn-danger" data-el="confirm-home">Exit to Home</button>
              </div>
            </div>
          </div>`;
        this.layer.querySelector('[data-el="stay-match"]')?.addEventListener('click', () => {
          this.confirmExitOpen = false;
          this.render();
        });
        this.layer.querySelector('[data-el="confirm-home"]')?.addEventListener('click', () => {
          this.confirmExitOpen = false;
          this.handlers.onReturnHomeFromMatch();
          this.showHome();
        });
        return;
      }
      this.layer.hidden = true;
      this.layer.innerHTML = '';
      return;
    }

    this.layer.hidden = false;
    this.layer.className = 'hs-root';

    if (this.screen === 'loading') {
      this.layer.innerHTML = `
        <div class="hs-loading-screen">
          <div class="hs-particles" aria-hidden="true"></div>
          <div class="hs-load-card">
            <div class="hs-load-badge">OFFICIAL 3D SIMULATOR</div>
            <h1 class="hs-load-title">ZONK CAM<br/><span>CRICKET 3D</span></h1>
            <p class="hs-load-tagline">YOUR GAME. YOUR CREASE. YOUR LEGACY.</p>
            <div class="hs-load-track"><div class="hs-load-fill" style="width:${this.loadingPct}%"></div></div>
            <div class="hs-load-txt" data-el="load-txt">${this.loadingText}</div>
          </div>
        </div>`;
      return;
    }

    if (this.screen === 'home') {
      this.layer.innerHTML = `
        <div class="hs-backdrop-vignette" aria-hidden="true"></div>
        <div class="hs-particles" aria-hidden="true"></div>
        ${this.buildTopNav()}

        <main class="hs-hero">
          <div class="hs-hero-copy">
            <span class="hs-eyebrow">● LIVE 3D STADIUM ENGINE · OFFLINE SINGLE-PLAYER</span>
            <h1 class="hs-title">ZONK CAM<br/><span>CRICKET 3D</span></h1>
            <p class="hs-tagline">YOUR GAME. YOUR CREASE. YOUR LEGACY.</p>
            <p class="hs-desc">
              12 international nations, 466 real players, ICC tournaments, intelligent AI batting,
              bowling &amp; fielding, live commentary, replays, and authentic T20, ODI &amp; 4-innings Test cricket.
            </p>
            <div class="hs-cta-row">
              <button type="button" class="hs-btn-play" data-el="play-now">PLAY NOW →</button>
              <button type="button" class="hs-btn-secondary" data-el="open-trn">🏆 TOURNAMENT</button>
            </div>
          </div>

          <aside class="hs-hero-side">
            <div class="hs-feature-card">
              <div class="hs-fc-label">MATCH FORMATS</div>
              <div class="hs-fc-val">T20 · ODI · TEST</div>
              <small>4-innings Test support with declarations &amp; follow-on</small>
            </div>
            <div class="hs-feature-card">
              <div class="hs-fc-label">QUICK ACCESS</div>
              <div class="hs-quick-pills">
                <button type="button" data-el="quick-teams">Teams &amp; Squads</button>
                <button type="button" data-el="quick-practice">Practice Nets</button>
              </div>
            </div>
          </aside>
        </main>

        <footer class="hs-footer">
          <div class="hs-foot-formats">T20 <span>|</span> ODI <span>|</span> TEST</div>
          <div class="hs-foot-mid">v${APP_VERSION} · <strong data-el="gfx-status">${this.graphicsLabel}</strong></div>
          <div class="hs-foot-ctrl">Controls: Space Bowl · Q/W/E/S/D Shots · B Scorecard · H Replay · L Tournament</div>
        </footer>`;
      this.bindNav();
      this.layer.querySelector('[data-el="play-now"]')?.addEventListener('click', () => this.showPlayModes());
      this.layer.querySelector('[data-el="open-trn"]')?.addEventListener('click', () => this.handlers.onOpenTournament());
      this.layer.querySelector('[data-el="quick-teams"]')?.addEventListener('click', () => {
        this.handlers.onOpenTeamsForQuickMatch(this.draft);
      });
      this.layer.querySelector('[data-el="quick-practice"]')?.addEventListener('click', () => {
        this.handlers.onStartPractice();
      });
      return;
    }

    if (this.screen === 'play_modes') {
      this.layer.innerHTML = `
        <div class="hs-backdrop-vignette" aria-hidden="true"></div>
        ${this.buildTopNav()}

        <main class="hs-panel-wrap">
          <div class="hs-panel">
            <div class="hs-panel-head">
              <div>
                <span class="hs-eyebrow">SELECT GAME MODE</span>
                <h2>CHOOSE YOUR MATCH</h2>
              </div>
              <button type="button" class="hs-btn-ghost" data-nav="home">← Back to Home</button>
            </div>

            <div class="hs-mode-grid">
              <button type="button" class="hs-mode-card is-primary" data-mode="quick">
                <div class="hs-mode-icon">🏏</div>
                <h3>QUICK MATCH</h3>
                <p>Choose T20, ODI, or Test. Configure stadium, difficulty, squads, toss &amp; play vs AI.</p>
                <span class="hs-mode-cta">Configure Match →</span>
              </button>

              <button type="button" class="hs-mode-card is-gold" data-mode="tournament">
                <div class="hs-mode-icon">🏆</div>
                <h3>TOURNAMENT</h3>
                <p>World Cup, T20 WC, Champions Trophy, Asia Cup, Tri-Series &amp; Custom championships.</p>
                <span class="hs-mode-cta">Open Tournaments →</span>
              </button>

              <button type="button" class="hs-mode-card is-cyan" data-mode="practice">
                <div class="hs-mode-icon">🎯</div>
                <h3>PRACTICE MODE</h3>
                <p>Face unlimited Pace &amp; Spin deliveries on the live 3D pitch to master timing &amp; shots.</p>
                <span class="hs-mode-cta">Start Practice →</span>
              </button>
            </div>
          </div>
        </main>`;
      this.bindNav();
      this.layer.querySelector('[data-mode="quick"]')?.addEventListener('click', () => this.showQuickSetup());
      this.layer.querySelector('[data-mode="tournament"]')?.addEventListener('click', () => this.handlers.onOpenTournament());
      this.layer.querySelector('[data-mode="practice"]')?.addEventListener('click', () => this.handlers.onStartPractice());
      return;
    }

    if (this.screen === 'quick_setup') {
      this.layer.innerHTML = `
        <div class="hs-backdrop-vignette" aria-hidden="true"></div>
        ${this.buildTopNav()}

        <main class="hs-panel-wrap">
          <div class="hs-panel">
            <div class="hs-panel-head">
              <div>
                <span class="hs-eyebrow">QUICK MATCH · STEP 1 OF 3</span>
                <h2>MATCH SETTINGS</h2>
              </div>
              <button type="button" class="hs-btn-ghost" data-el="back-modes">← Back</button>
            </div>

            <div class="hs-setup-grid">
              <div class="hs-field">
                <span>Match Format</span>
                <div class="hs-pill-row">
                  ${(['T20', 'ODI', 'TEST'] as MatchFormat[])
                    .map(
                      (f) => `<button type="button" class="hs-pill ${this.draft.format === f ? 'is-active' : ''}" data-fmt="${f}">${f === 'TEST' ? 'Test (4 Inn)' : f}</button>`,
                    )
                    .join('')}
                </div>
              </div>

              <div class="hs-field">
                <span>AI Difficulty</span>
                <div class="hs-pill-row">
                  ${(['EASY', 'NORMAL', 'HARD', 'PRO'] as DifficultyLevel[])
                    .map(
                      (d) => `<button type="button" class="hs-pill ${this.draft.difficulty === d ? 'is-active' : ''}" data-diff="${d}">${d}</button>`,
                    )
                    .join('')}
                </div>
              </div>

              <div class="hs-field">
                <span>Time of Day / Floodlights</span>
                <div class="hs-pill-row">
                  ${(['morning', 'afternoon', 'night'] as TimeOfDayPreset[])
                    .map(
                      (t) => `<button type="button" class="hs-pill ${this.draft.timeOfDay === t ? 'is-active' : ''}" data-tod="${t}">${t.toUpperCase()}</button>`,
                    )
                    .join('')}
                </div>
              </div>

              <div class="hs-field">
                <span>Player Role</span>
                <div class="hs-pill-row">
                  ${([
                    ['human_bat_ai_bowl', 'You Bat'],
                    ['ai_bat_human_bowl', 'You Bowl'],
                    ['ai_vs_ai', 'AI Watch'],
                  ] as [GameControlMode, string][])
                    .map(
                      ([m, lbl]) => `<button type="button" class="hs-pill ${this.draft.controlMode === m ? 'is-active' : ''}" data-cmode="${m}">${lbl}</button>`,
                    )
                    .join('')}
                </div>
              </div>

              <label class="hs-field hs-field--full">
                <span>Stadium Venue</span>
                <select class="hs-select" data-el="venue-sel">
                  ${TOURNAMENT_VENUES.map(
                    (v) => `<option value="${v.id}" ${this.draft.stadiumId === v.id ? 'selected' : ''}>${v.name} — ${v.city} (${v.country})</option>`,
                  ).join('')}
                </select>
              </label>
            </div>

            <div class="hs-panel-foot">
              <button type="button" class="hs-btn-ghost" data-nav="home">Home</button>
              <button type="button" class="hs-btn-play" data-el="to-teams">Select Teams &amp; Squads →</button>
            </div>
          </div>
        </main>`;
      this.bindNav();
      this.layer.querySelector('[data-el="back-modes"]')?.addEventListener('click', () => this.showPlayModes());
      this.layer.querySelectorAll<HTMLButtonElement>('[data-fmt]').forEach((b) => {
        b.addEventListener('click', () => {
          this.draft.format = b.dataset.fmt as MatchFormat;
          this.render();
        });
      });
      this.layer.querySelectorAll<HTMLButtonElement>('[data-diff]').forEach((b) => {
        b.addEventListener('click', () => {
          this.draft.difficulty = b.dataset.diff as DifficultyLevel;
          this.render();
        });
      });
      this.layer.querySelectorAll<HTMLButtonElement>('[data-tod]').forEach((b) => {
        b.addEventListener('click', () => {
          this.draft.timeOfDay = b.dataset.tod as TimeOfDayPreset;
          this.render();
        });
      });
      this.layer.querySelectorAll<HTMLButtonElement>('[data-cmode]').forEach((b) => {
        b.addEventListener('click', () => {
          this.draft.controlMode = b.dataset.cmode as GameControlMode;
          this.render();
        });
      });
      this.layer.querySelector('[data-el="venue-sel"]')?.addEventListener('change', (e) => {
        this.draft.stadiumId = (e.currentTarget as HTMLSelectElement).value;
      });
      this.layer.querySelector('[data-el="to-teams"]')?.addEventListener('click', () => {
        squadManager.setFormat(this.draft.format);
        this.handlers.onOpenTeamsForQuickMatch(this.draft);
      });
      return;
    }

    // TOSS SCREEN (Final confirmation step before actual match starts!)
    const metaA = getTeamMeta(this.tossTeamA);
    const metaB = getTeamMeta(this.tossTeamB);
    const batFirst =
      this.tossWinner
        ? this.tossDecision === 'bat'
          ? this.tossWinner
          : this.tossWinner === this.tossTeamA ? this.tossTeamB : this.tossTeamA
        : this.tossTeamA;
    const bowlFirst = batFirst === this.tossTeamA ? this.tossTeamB : this.tossTeamA;

    this.layer.innerHTML = `
      <div class="hs-backdrop-vignette" aria-hidden="true"></div>
      ${this.buildTopNav()}

      <main class="hs-panel-wrap">
        <div class="hs-panel">
          <div class="hs-panel-head">
            <div>
              <span class="hs-eyebrow">QUICK MATCH · STEP 3 OF 3 · OFFICIAL TOSS</span>
              <h2>${metaA.shortCode} vs ${metaB.shortCode} · ${this.draft.format}</h2>
            </div>
            <button type="button" class="hs-btn-ghost" data-el="back-teams">← Edit Teams</button>
          </div>

          <div class="hs-toss-stage">
            <div class="hs-toss-team">
              <img src="${getTeamFlagDataUrl(this.tossTeamA)}" alt="" />
              <strong>${metaA.name}</strong>
            </div>
            <span class="hs-vs">VS</span>
            <div class="hs-toss-team">
              <img src="${getTeamFlagDataUrl(this.tossTeamB)}" alt="" />
              <strong>${metaB.name}</strong>
            </div>
          </div>

          <div class="hs-toss-center">
            ${
              this.tossWinner
                ? `<div class="hs-toss-badge">🪙 <strong>${getTeamMeta(this.tossWinner).name}</strong> won the toss!</div>
                   <div class="hs-pill-row" style="justify-content:center;margin-top:10px">
                     <button type="button" class="hs-pill ${this.tossDecision === 'bat' ? 'is-active' : ''}" data-pick="bat">Bat First</button>
                     <button type="button" class="hs-pill ${this.tossDecision === 'bowl' ? 'is-active' : ''}" data-pick="bowl">Bowl First</button>
                   </div>
                   <p class="hs-toss-summary">${getTeamMeta(batFirst).name} will bat first against ${getTeamMeta(bowlFirst).name}.</p>`
                : `<button type="button" class="hs-btn-secondary" data-el="flip-coin">🪙 Flip the Coin</button>`
            }
          </div>

          <div class="hs-panel-foot">
            <button type="button" class="hs-btn-ghost" data-nav="home">Cancel &amp; Home</button>
            <button type="button" class="hs-btn-play" data-el="confirm-start" ${this.tossWinner ? '' : 'disabled'}>START MATCH →</button>
          </div>
        </div>
      </main>`;

    this.bindNav();
    this.layer.querySelector('[data-el="back-teams"]')?.addEventListener('click', () => {
      this.handlers.onOpenTeamsForQuickMatch(this.draft);
    });
    this.layer.querySelector('[data-el="flip-coin"]')?.addEventListener('click', () => {
      this.tossWinner = Math.random() < 0.5 ? this.tossTeamA : this.tossTeamB;
      this.tossDecision = Math.random() < 0.55 ? 'bat' : 'bowl';
      this.render();
    });
    this.layer.querySelectorAll<HTMLButtonElement>('[data-pick]').forEach((b) => {
      b.addEventListener('click', () => {
        this.tossDecision = b.dataset.pick as 'bat' | 'bowl';
        this.render();
      });
    });
    this.layer.querySelector('[data-el="confirm-start"]')?.addEventListener('click', () => {
      if (!this.tossWinner) return;
      this.handlers.onConfirmMatchStart(this.draft, batFirst, bowlFirst);
    });
  }

  private bindNav(): void {
    this.layer.querySelectorAll<HTMLButtonElement>('[data-nav]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const dest = btn.dataset.nav;
        if (dest === 'home') this.showHome();
        else if (dest === 'play') this.showPlayModes();
        else if (dest === 'tournaments') this.handlers.onOpenTournament();
        else if (dest === 'settings') this.handlers.onOpenSettings();
        else if (dest === 'studio') this.handlers.onOpenAssetStudio();
      });
    });
  }

  dispose(): void {
    this.layer.remove();
  }
}
