import type { BattingShotType, BowlingStyle } from '@/physics/CricketBallPhysics';
import type { GameplayUiState } from '@/gameplay/GameplayController';

export interface MatchHudHandlers {
  onBowl: () => void;
  onShot: (shot: BattingShotType) => void;
  onToggleBowlingStyle: () => void;
  onNextInningsOrRestart: () => void;
}

/**
 * Compact broadcast-grade Phase 2 gameplay HUD positioned cleanly above the bottom bar.
 * Visible only after clicking "Start match →", preserving the clean ready screen and all menus.
 */
export class MatchHud {
  private readonly root: HTMLElement;
  private readonly wrapper: HTMLDivElement;
  private readonly calloutEl: HTMLDivElement;
  private readonly deliveryEl: HTMLSpanElement;
  private readonly timingFillEl: HTMLDivElement;
  private readonly scoreLineEl: HTMLSpanElement;
  private readonly overDotsEl: HTMLDivElement;
  private readonly styleBtn: HTMLButtonElement;
  private readonly bowlBtn: HTMLButtonElement;
  private readonly handlers: MatchHudHandlers;

  private calloutHideTimer: number | null = null;
  private lastCalloutShown = '';
  private active = false;

  constructor(root: HTMLElement, handlers: MatchHudHandlers) {
    this.root = root;
    this.handlers = handlers;

    this.wrapper = document.createElement('div');
    this.wrapper.className = 'mh-root';
    this.wrapper.hidden = true;
    this.wrapper.innerHTML = `
      <div class="mh-callout" data-el="callout" hidden></div>

      <div class="mh-bar" aria-label="Match Controls">
        <div class="mh-score-cluster">
          <span class="mh-score-main" data-el="score">IND 0/0 · 0.0 ov</span>
          <div class="mh-over-dots" data-el="over-dots"></div>
        </div>

        <div class="mh-center-cluster">
          <div class="mh-timing-row">
            <span class="mh-delivery-tag" data-el="delivery">Pace · Ready</span>
            <div class="mh-timing-track" aria-hidden="true">
              <div class="mh-timing-sweet"></div>
              <div class="mh-timing-fill" data-el="timing-fill"></div>
            </div>
          </div>

          <div class="mh-shot-row">
            <button type="button" class="mh-shot-btn" data-shot="defensive"><span>Q</span>Defend</button>
            <button type="button" class="mh-shot-btn" data-shot="straight_drive"><span>W</span>Straight</button>
            <button type="button" class="mh-shot-btn" data-shot="cover_drive"><span>E</span>Cover</button>
            <button type="button" class="mh-shot-btn" data-shot="pull_shot"><span>S</span>Pull</button>
            <button type="button" class="mh-shot-btn" data-shot="cut_shot"><span>D</span>Cut</button>
          </div>
        </div>

        <div class="mh-action-cluster">
          <button type="button" class="mh-style-btn" data-el="style-btn">Pace</button>
          <button type="button" class="mh-bowl-btn" data-el="bowl-btn">Bowl (Space)</button>
        </div>
      </div>
    `;

    this.calloutEl = this.wrapper.querySelector('[data-el="callout"]') as HTMLDivElement;
    this.deliveryEl = this.wrapper.querySelector('[data-el="delivery"]') as HTMLSpanElement;
    this.timingFillEl = this.wrapper.querySelector('[data-el="timing-fill"]') as HTMLDivElement;
    this.scoreLineEl = this.wrapper.querySelector('[data-el="score"]') as HTMLSpanElement;
    this.overDotsEl = this.wrapper.querySelector('[data-el="over-dots"]') as HTMLDivElement;
    this.styleBtn = this.wrapper.querySelector('[data-el="style-btn"]') as HTMLButtonElement;
    this.bowlBtn = this.wrapper.querySelector('[data-el="bowl-btn"]') as HTMLButtonElement;

    this.styleBtn.addEventListener('click', this.handleStyleClick);
    this.bowlBtn.addEventListener('click', this.handleBowlClick);
    this.wrapper.querySelectorAll<HTMLButtonElement>('[data-shot]').forEach((btn) => {
      btn.addEventListener('click', this.handleShotClick);
    });

    this.root.appendChild(this.wrapper);
  }

  private readonly handleStyleClick = (): void => {
    this.handlers.onToggleBowlingStyle();
  };

  private readonly handleBowlClick = (): void => {
    const label = this.bowlBtn.dataset.mode ?? 'bowl';
    if (label === 'next') {
      this.handlers.onNextInningsOrRestart();
    } else {
      this.handlers.onBowl();
    }
  };

  private readonly handleShotClick = (e: Event): void => {
    const shot = (e.currentTarget as HTMLButtonElement).dataset.shot as BattingShotType;
    this.handlers.onShot(shot);
  };

  setVisible(visible: boolean): void {
    this.active = visible;
    this.wrapper.hidden = !visible;
  }

  updateBowlingStyle(style: BowlingStyle): void {
    this.styleBtn.textContent = style === 'pace' ? 'Pace' : 'Spin';
    this.styleBtn.classList.toggle('is-spin', style === 'spin');
  }

  update(state: GameplayUiState): void {
    if (!this.active) return;

    const s = state.score;
    const targetTxt = s.targetRuns !== null ? ` · Tgt ${s.targetRuns}` : '';
    const fhTxt = s.freeHit ? ' · FREE HIT' : '';
    this.scoreLineEl.textContent = `${s.battingTeam} ${s.runs}/${s.wickets} · ${s.oversText} ov${targetTxt}${fhTxt}`;

    // Over dot badges
    this.overDotsEl.innerHTML = s.currentOverBadges
      .slice(-6)
      .map((b) => {
        const cls =
          b === '6'
            ? 'is-six'
            : b === '4'
              ? 'is-four'
              : b === 'W'
                ? 'is-wkt'
                : b.startsWith('W') || b.startsWith('N')
                  ? 'is-extra'
                  : '';
        return `<span class="mh-dot ${cls}">${b}</span>`;
      })
      .join('');

    this.updateBowlingStyle(state.bowlingStyle);

    // Timing bar & delivery label
    this.timingFillEl.style.width = `${Math.round(state.timingProgress * 100)}%`;
    this.deliveryEl.textContent =
      state.phase === 'bowler_runup'
        ? `${state.deliveryLabel} · Running in…`
        : state.phase === 'ball_in_flight'
          ? `${state.deliveryLabel} · ${state.speedKmh} km/h`
          : state.phase === 'ball_hit'
            ? 'Ball in play…'
            : `${state.bowlingStyle === 'pace' ? 'Pace' : 'Spin'} · Ready`;

    // Bowl / Next innings / Restart button state
    if (s.status === 'innings_break') {
      this.bowlBtn.textContent = '2nd Innings';
      this.bowlBtn.dataset.mode = 'next';
      this.bowlBtn.disabled = false;
    } else if (s.status === 'finished') {
      this.bowlBtn.textContent = 'New Match';
      this.bowlBtn.dataset.mode = 'next';
      this.bowlBtn.disabled = false;
    } else {
      const busy =
        state.phase === 'bowler_runup' ||
        state.phase === 'ball_in_flight' ||
        state.phase === 'ball_hit';
      this.bowlBtn.textContent = busy ? 'In Play…' : 'Bowl (Space)';
      this.bowlBtn.dataset.mode = 'bowl';
      this.bowlBtn.disabled = busy;
    }

    // Callout toast banner
    if (state.calloutText && state.calloutText !== this.lastCalloutShown) {
      this.lastCalloutShown = state.calloutText;
      this.calloutEl.textContent = state.calloutText;
      this.calloutEl.className = `mh-callout mh-callout--${state.calloutKind}`;
      this.calloutEl.hidden = false;
      if (this.calloutHideTimer !== null) window.clearTimeout(this.calloutHideTimer);
      this.calloutHideTimer = window.setTimeout(() => {
        this.calloutEl.hidden = true;
      }, 2200);
    } else if (!state.calloutText) {
      this.lastCalloutShown = '';
    }
  }

  dispose(): void {
    if (this.calloutHideTimer !== null) window.clearTimeout(this.calloutHideTimer);
    this.styleBtn.removeEventListener('click', this.handleStyleClick);
    this.bowlBtn.removeEventListener('click', this.handleBowlClick);
    this.wrapper.querySelectorAll<HTMLButtonElement>('[data-shot]').forEach((btn) => {
      btn.removeEventListener('click', this.handleShotClick);
    });
    this.wrapper.remove();
  }
}
