import type { DifficultyLevel, FieldFormationId, GameControlMode } from '@/ai/types';
import type { BattingShotType, BowlingStyle } from '@/physics/CricketBallPhysics';
import type { GameplayUiState } from '@/gameplay/GameplayController';
import { squadManager } from '@/teams/SquadManager';
import { FieldMapWidget } from './FieldMapWidget';

export interface MatchHudHandlers {
  onBowl: () => void;
  onWarmUp?: () => void;
  onCountdown?: () => void;
  onShot: (shot: BattingShotType) => void;
  onToggleLofted?: () => void;
  onToggleWebcamBat?: () => void;
  onToggleSwipeBat?: () => void;
  onToggleBowlingStyle: () => void;
  onNextInningsOrRestart: () => void;
  onDifficultyChange?: (level: DifficultyLevel) => void;
  onControlModeChange?: (mode: GameControlMode) => void;
  onFieldChange?: (field: FieldFormationId) => void;
  onOpenScorecard?: () => void;
  onOpenHighlights?: () => void;
  onDeclareTest?: () => void;
}

/**
 * Compact broadcast-grade Phase P1 Live Batting HUD positioned cleanly at the bottom.
 * Includes:
 * - Field-Map mini radar (all 11 fielders + chosen shot arrow)
 * - Radial closing Timing Ring badge + instant PERFECT/GOOD/EARLY/LATE/MISSED grade
 * - Post-shot telemetry card (shot name, distance m, swing km/h, result)
 * - LOFTED / GROUND toggle, Warm-Up ball, 3-2-1 Countdown, Cam Bat & Swipe Bat toggles
 * - Explicit no-auto-bowl controls + Leave/Duck/On-Drive/Straight/Cover/Pull/Cut/Sweep
 */
export class MatchHud {
  private readonly root: HTMLElement;
  private readonly wrapper: HTMLDivElement;
  private readonly calloutEl: HTMLDivElement;
  private readonly gradeEl: HTMLDivElement;
  private readonly telemetryEl: HTMLDivElement;
  private readonly countdownEl: HTMLDivElement;
  private readonly deliveryEl: HTMLSpanElement;
  private readonly timingFillEl: HTMLDivElement;
  private readonly timingRingSvg: SVGCircleElement;
  private readonly scoreLineEl: HTMLSpanElement;
  private readonly overDotsEl: HTMLDivElement;
  private readonly styleBtn: HTMLButtonElement;
  private readonly loftBtn: HTMLButtonElement;
  private readonly camBatBtn: HTMLButtonElement;
  private readonly swipeBatBtn: HTMLButtonElement;
  private readonly warmupBtn: HTMLButtonElement;
  private readonly countdownBtn: HTMLButtonElement;
  private readonly bowlBtn: HTMLButtonElement;
  private readonly fieldMap: FieldMapWidget;
  private readonly handlers: MatchHudHandlers;

  private calloutHideTimer: number | null = null;
  private lastCalloutShown = '';
  private lastGradeShown = '';
  private active = false;

  constructor(root: HTMLElement, handlers: MatchHudHandlers) {
    this.root = root;
    this.handlers = handlers;

    this.fieldMap = new FieldMapWidget();

    this.wrapper = document.createElement('div');
    this.wrapper.className = 'mh-root';
    this.wrapper.hidden = true;
    this.wrapper.innerHTML = `
      <div class="mh-countdown" data-el="countdown" hidden>3</div>
      <div class="mh-callout" data-el="callout" hidden></div>
      <div class="mh-grade-pop" data-el="grade-pop" hidden></div>

      <div class="mh-side-cluster">
        <div class="mh-telemetry" data-el="telemetry" hidden></div>
        <div class="mh-ring-wrap" data-el="ring-wrap" hidden>
          <svg viewBox="0 0 64 64" class="mh-ring-svg">
            <circle cx="32" cy="32" r="24" fill="none" stroke="rgba(255,255,255,0.2)" stroke-width="4"/>
            <circle cx="32" cy="32" r="14" fill="none" stroke="rgba(190,242,57,0.9)" stroke-width="2.2" stroke-dasharray="4 3"/>
            <circle cx="32" cy="32" r="28" fill="none" stroke="#38bdf8" stroke-width="3.5" data-el="timing-ring"/>
          </svg>
          <span class="mh-ring-lbl">SWING</span>
        </div>
      </div>

      <div class="mh-map-slot" data-el="map-slot"></div>

      <div class="mh-meta-strip">
        <span class="mh-comm-ticker" data-el="comm">Press Warm-Up, 3-2-1, or Bowl (Space) to begin.</span>
        <div class="mh-meta-controls">
          <button type="button" class="mh-mini-btn" data-el="cam-bat-btn" title="On-device Webcam Batting">Cam Bat</button>
          <button type="button" class="mh-mini-btn" data-el="swipe-bat-btn" title="Swipe on canvas to bat">Swipe Bat</button>
          <select class="mh-mini-sel" data-el="diff-sel" title="AI Difficulty">
            <option value="EASY">AI: Easy</option>
            <option value="NORMAL" selected>AI: Normal</option>
            <option value="HARD">AI: Hard</option>
            <option value="PRO">AI: Pro</option>
          </select>
          <select class="mh-mini-sel" data-el="mode-sel" title="Play Mode">
            <option value="human_bat_ai_bowl" selected>You Bat</option>
            <option value="ai_bat_human_bowl">You Bowl</option>
            <option value="ai_vs_ai">AI Watch</option>
          </select>
          <select class="mh-mini-sel" data-el="field-sel" title="Field Formation">
            <option value="attacking">Attacking</option>
            <option value="defensive">Defensive</option>
            <option value="powerplay" selected>Powerplay</option>
            <option value="middle_overs">Middle Overs</option>
            <option value="death">Death</option>
            <option value="spin">Spin</option>
            <option value="pace">Pace</option>
            <option value="test_attacking">Test Attacking</option>
            <option value="test_defensive">Test Defensive</option>
          </select>
          <button type="button" class="mh-mini-btn" data-el="sc-btn" title="Scorecard (B)">Card (B)</button>
          <button type="button" class="mh-mini-btn" data-el="rpl-btn" title="Replays (H)">Replay (H)</button>
          <button type="button" class="mh-mini-btn" data-el="decl-btn" hidden>Declare</button>
        </div>
      </div>

      <div class="mh-bar mh-bar--compact" aria-label="Match Controls">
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
            <button type="button" class="mh-loft-btn" data-el="loft-btn" title="Toggle Ground / Lofted (L)">GROUND</button>
          </div>

          <div class="mh-shot-row mh-shot-row--p1">
            <button type="button" class="mh-shot-btn" data-shot="defensive"><span>Q</span>Defend</button>
            <button type="button" class="mh-shot-btn" data-shot="leave"><span>X</span>Leave</button>
            <button type="button" class="mh-shot-btn" data-shot="duck"><span>Z</span>Duck</button>
            <button type="button" class="mh-shot-btn" data-shot="straight_drive"><span>W</span>Straight</button>
            <button type="button" class="mh-shot-btn" data-shot="cover_drive"><span>E</span>Cover</button>
            <button type="button" class="mh-shot-btn" data-shot="on_drive"><span>A</span>On</button>
            <button type="button" class="mh-shot-btn" data-shot="pull_shot"><span>S</span>Pull</button>
            <button type="button" class="mh-shot-btn" data-shot="cut_shot"><span>D</span>Cut</button>
            <button type="button" class="mh-shot-btn" data-shot="sweep"><span>V</span>Sweep</button>
          </div>
        </div>

        <div class="mh-action-cluster">
          <button type="button" class="mh-style-btn" data-el="style-btn">Pace</button>
          <button type="button" class="mh-style-btn" data-el="warmup-btn" title="Non-scoring warm-up delivery">Warm-Up</button>
          <button type="button" class="mh-style-btn" data-el="cd-btn" title="Start 3-2-1 bowling countdown">3-2-1</button>
          <button type="button" class="mh-bowl-btn" data-el="bowl-btn">Bowl (Space)</button>
        </div>
      </div>
    `;

    this.wrapper.querySelector('[data-el="map-slot"]')?.appendChild(this.fieldMap.el);
    this.calloutEl = this.wrapper.querySelector('[data-el="callout"]') as HTMLDivElement;
    this.gradeEl = this.wrapper.querySelector('[data-el="grade-pop"]') as HTMLDivElement;
    this.telemetryEl = this.wrapper.querySelector('[data-el="telemetry"]') as HTMLDivElement;
    this.countdownEl = this.wrapper.querySelector('[data-el="countdown"]') as HTMLDivElement;
    this.deliveryEl = this.wrapper.querySelector('[data-el="delivery"]') as HTMLSpanElement;
    this.timingFillEl = this.wrapper.querySelector('[data-el="timing-fill"]') as HTMLDivElement;
    this.timingRingSvg = this.wrapper.querySelector('[data-el="timing-ring"]') as SVGCircleElement;
    this.scoreLineEl = this.wrapper.querySelector('[data-el="score"]') as HTMLSpanElement;
    this.overDotsEl = this.wrapper.querySelector('[data-el="over-dots"]') as HTMLDivElement;
    this.styleBtn = this.wrapper.querySelector('[data-el="style-btn"]') as HTMLButtonElement;
    this.loftBtn = this.wrapper.querySelector('[data-el="loft-btn"]') as HTMLButtonElement;
    this.camBatBtn = this.wrapper.querySelector('[data-el="cam-bat-btn"]') as HTMLButtonElement;
    this.swipeBatBtn = this.wrapper.querySelector('[data-el="swipe-bat-btn"]') as HTMLButtonElement;
    this.warmupBtn = this.wrapper.querySelector('[data-el="warmup-btn"]') as HTMLButtonElement;
    this.countdownBtn = this.wrapper.querySelector('[data-el="cd-btn"]') as HTMLButtonElement;
    this.bowlBtn = this.wrapper.querySelector('[data-el="bowl-btn"]') as HTMLButtonElement;

    this.wrapper.querySelector('[data-el="diff-sel"]')?.addEventListener('change', (e) => {
      this.handlers.onDifficultyChange?.((e.currentTarget as HTMLSelectElement).value as DifficultyLevel);
    });
    this.wrapper.querySelector('[data-el="mode-sel"]')?.addEventListener('change', (e) => {
      this.handlers.onControlModeChange?.((e.currentTarget as HTMLSelectElement).value as GameControlMode);
    });
    this.wrapper.querySelector('[data-el="field-sel"]')?.addEventListener('change', (e) => {
      this.handlers.onFieldChange?.((e.currentTarget as HTMLSelectElement).value as FieldFormationId);
    });
    this.wrapper.querySelector('[data-el="sc-btn"]')?.addEventListener('click', () => {
      this.handlers.onOpenScorecard?.();
    });
    this.wrapper.querySelector('[data-el="rpl-btn"]')?.addEventListener('click', () => {
      this.handlers.onOpenHighlights?.();
    });
    this.wrapper.querySelector('[data-el="decl-btn"]')?.addEventListener('click', () => {
      this.handlers.onDeclareTest?.();
    });

    this.loftBtn.addEventListener('click', () => this.handlers.onToggleLofted?.());
    this.camBatBtn.addEventListener('click', () => this.handlers.onToggleWebcamBat?.());
    this.swipeBatBtn.addEventListener('click', () => this.handlers.onToggleSwipeBat?.());
    this.warmupBtn.addEventListener('click', () => this.handlers.onWarmUp?.());
    this.countdownBtn.addEventListener('click', () => this.handlers.onCountdown?.());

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

  setInputModeState(webcamOn: boolean, swipeOn: boolean): void {
    this.camBatBtn.classList.toggle('is-active', webcamOn);
    this.swipeBatBtn.classList.toggle('is-active', swipeOn);
    this.swipeBatBtn.textContent = swipeOn ? 'Swipe: ON' : 'Swipe Bat';
    this.camBatBtn.textContent = webcamOn ? 'Cam: ON' : 'Cam Bat';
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
    const wuTxt = state.warmUpActive ? ' · WARM-UP' : '';
    this.scoreLineEl.textContent = `${s.battingTeam} ${s.runs}/${s.wickets} · ${s.oversText} ov${targetTxt}${fhTxt}${wuTxt}`;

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

    // LOFTED / GROUND toggle visual state
    this.loftBtn.textContent = state.loftedMode ? 'LOFTED' : 'GROUND';
    this.loftBtn.classList.toggle('is-lofted', state.loftedMode);

    // Field-Map radar update (mirrored for left-handed striker)
    const striker = squadManager.getActiveOnPitchInfo().striker;
    const isLH = Boolean(striker && /left/i.test(striker.battingStyle));
    this.fieldMap.update(state.fieldFormation, state.chosenShotDirDeg, isLH);

    // Live countdown overlay
    if (state.countdownSeconds > 0) {
      this.countdownEl.hidden = false;
      this.countdownEl.textContent = `BOWLING IN ${state.countdownSeconds}`;
    } else {
      this.countdownEl.hidden = true;
    }

    // Radial closing timing ring HUD
    const ringWrap = this.wrapper.querySelector('[data-el="ring-wrap"]') as HTMLDivElement | null;
    if (ringWrap) {
      const showRing = state.phase === 'ball_in_flight';
      ringWrap.hidden = !showRing;
      if (showRing) {
        const r = Math.max(10, 29 - state.timingProgress * 18);
        this.timingRingSvg.setAttribute('r', r.toFixed(1));
        const inZone = state.timingProgress >= 0.78 && state.timingProgress <= 0.98;
        this.timingRingSvg.setAttribute(
          'stroke',
          inZone ? '#bef239' : state.timingProgress > 0.98 ? '#fb7185' : '#38bdf8',
        );
      }
    }

    // Immediate Timing Grade pop badge
    if (state.timingGrade && state.phase !== 'bowler_runup' && state.phase !== 'idle') {
      const key = `${state.timingGrade}-${state.lastShotTelemetry?.swingSpeedKmh ?? 0}`;
      if (key !== this.lastGradeShown) {
        this.lastGradeShown = key;
        const gLabel = state.timingGrade === 'MISS' ? 'MISSED' : state.timingGrade;
        this.gradeEl.textContent = gLabel;
        this.gradeEl.className = `mh-grade-pop mh-grade--${state.timingGrade.toLowerCase()}`;
        this.gradeEl.hidden = false;
      }
    } else if (state.phase === 'bowler_runup' || state.phase === 'idle') {
      this.gradeEl.hidden = true;
      this.lastGradeShown = '';
    }

    // Post-shot telemetry card
    if (state.lastShotTelemetry && (state.phase === 'ball_hit' || state.phase === 'result')) {
      const t = state.lastShotTelemetry;
      const distPart = t.distanceM > 0 ? `${t.distanceM.toFixed(1)} m` : '—';
      const swPart = t.swingSpeedKmh > 0 ? `${t.swingSpeedKmh} km/h` : '—';
      this.telemetryEl.hidden = false;
      this.telemetryEl.innerHTML = `
        <div class="mh-tel-title">${t.warmUp ? 'WARM-UP · ' : ''}${t.shotName}</div>
        <div class="mh-tel-row"><span>Dist</span><strong>${distPart}</strong><span>Swing</span><strong>${swPart}</strong></div>
        <div class="mh-tel-res">${t.resultLabel}</div>
      `;
    } else if (state.phase === 'bowler_runup' || state.phase === 'idle') {
      this.telemetryEl.hidden = true;
    }

    // Live commentary strip & Test declare button & Replay badge
    const commEl = this.wrapper.querySelector('[data-el="comm"]') as HTMLSpanElement | null;
    if (commEl) {
      commEl.textContent = state.commentaryMuted
        ? `[Muted] ${state.strategyPhase}`
        : state.commentaryLine || `${state.strategyPhase} · ${s.strikerName} vs ${s.bowlerName}`;
    }
    const fieldSel = this.wrapper.querySelector('[data-el="field-sel"]') as HTMLSelectElement | null;
    if (fieldSel && document.activeElement !== fieldSel) fieldSel.value = state.fieldFormation;
    const rplBtn = this.wrapper.querySelector('[data-el="rpl-btn"]') as HTMLButtonElement | null;
    if (rplBtn) {
      rplBtn.textContent = state.replayActive
        ? 'Playing…'
        : state.highlightCount > 0
          ? `Replay (${state.highlightCount})`
          : 'Replay (H)';
    }
    const declBtn = this.wrapper.querySelector('[data-el="decl-btn"]') as HTMLButtonElement | null;
    if (declBtn) declBtn.hidden = !(s.format === 'TEST' && s.status === 'playing' && s.innings < 4);

    // Timing bar & delivery label
    this.timingFillEl.style.width = `${Math.round(state.timingProgress * 100)}%`;
    this.deliveryEl.textContent =
      state.phase === 'bowler_runup'
        ? `${state.deliveryLabel} · Running in…`
        : state.phase === 'ball_in_flight'
          ? `${state.deliveryLabel} · ${state.speedKmh} km/h`
          : state.phase === 'ball_hit'
            ? 'Ball in play…'
            : state.countdownSeconds > 0
              ? `Countdown · ${state.countdownSeconds}s`
              : `${state.bowlingStyle === 'pace' ? 'Pace' : 'Spin'} · Ready`;

    // Bowl / Warm-Up / Countdown busy states
    const busy =
      state.phase === 'bowler_runup' ||
      state.phase === 'ball_in_flight' ||
      state.phase === 'ball_hit';
    this.warmupBtn.disabled = busy;
    this.countdownBtn.disabled = busy;
    if (s.status === 'innings_break') {
      this.bowlBtn.textContent = '2nd Innings';
      this.bowlBtn.dataset.mode = 'next';
      this.bowlBtn.disabled = false;
    } else if (s.status === 'finished') {
      this.bowlBtn.textContent = 'New Match';
      this.bowlBtn.dataset.mode = 'next';
      this.bowlBtn.disabled = false;
    } else {
      this.bowlBtn.textContent = busy ? 'In Play…' : 'Bowl (Space)';
      this.bowlBtn.dataset.mode = 'bowl';
      this.bowlBtn.disabled = busy;
    }

    // Callout toast banner (FOUR / SIX / OUT / WARM-UP)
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
