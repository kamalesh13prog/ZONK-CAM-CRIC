import type { CommentaryLine } from '@/commentary/CommentaryEngine';
import type { MatchScoreSnapshot } from '@/gameplay/MatchEngine';
import type { ReplayCameraMode, ReplayHighlightRecord } from '@/replay/ReplaySystem';

export interface ScorecardModalHandlers {
  onGetSnapshot: () => MatchScoreSnapshot;
  onGetCommentary: () => CommentaryLine[];
  onGetHighlights: () => ReplayHighlightRecord[];
  onToggleCommentaryMute: () => boolean;
  onPlayReplay: (highlightId: string, speed: number, cam: ReplayCameraMode) => void;
  onStopReplay: () => void;
}

type CardTab = 'scorecard' | 'commentary' | 'highlights';

/**
 * Full broadcast-style Match Scorecard, Commentary Feed & Highlights Replay modal.
 * Supports T20, ODI, and 4-innings Test scorecards using real player identities.
 */
export class ScorecardModal {
  private readonly root: HTMLElement;
  private readonly backdrop: HTMLDivElement;
  private readonly titleEl: HTMLHeadingElement;
  private readonly subEl: HTMLSpanElement;
  private readonly bodyEl: HTMLDivElement;
  private readonly footerEl: HTMLDivElement;
  private readonly handlers: ScorecardModalHandlers;

  private isOpen = false;
  private activeTab: CardTab = 'scorecard';
  private selectedInnings = 0; // 0 = live current innings, 1..4 = completed innings
  private replaySpeed = 0.35;
  private replayCam: ReplayCameraMode = 'ball_follow';

  constructor(root: HTMLElement, handlers: ScorecardModalHandlers) {
    this.root = root;
    this.handlers = handlers;

    this.backdrop = document.createElement('div');
    this.backdrop.className = 'trn-backdrop';
    this.backdrop.hidden = true;
    this.backdrop.innerHTML = `
      <div class="trn-modal sc-modal" role="dialog" aria-modal="true" aria-label="Match Scorecard">
        <header class="trn-header">
          <div class="trn-header-brand">
            <span class="trn-trophy-icon" aria-hidden="true">📊</span>
            <div>
              <h2 data-el="title">LIVE SCORECARD</h2>
              <span class="trn-sub" data-el="sub">Real-time Match Stats, Commentary &amp; Highlights</span>
            </div>
          </div>
          <button type="button" class="trn-close" data-el="close" aria-label="Close">×</button>
        </header>
        <div class="trn-body" data-el="body"></div>
        <footer class="trn-footer" data-el="footer"></footer>
      </div>
    `;

    this.titleEl = this.backdrop.querySelector('[data-el="title"]') as HTMLHeadingElement;
    this.subEl = this.backdrop.querySelector('[data-el="sub"]') as HTMLSpanElement;
    this.bodyEl = this.backdrop.querySelector('[data-el="body"]') as HTMLDivElement;
    this.footerEl = this.backdrop.querySelector('[data-el="footer"]') as HTMLDivElement;

    this.backdrop.querySelector('[data-el="close"]')?.addEventListener('click', () => this.close());
    this.backdrop.addEventListener('click', (e) => {
      if (e.target === this.backdrop) this.close();
    });

    this.root.appendChild(this.backdrop);
  }

  open(tab: CardTab = 'scorecard'): void {
    this.isOpen = true;
    this.activeTab = tab;
    this.selectedInnings = 0;
    this.backdrop.hidden = false;
    this.render();
  }

  close(): void {
    this.isOpen = false;
    this.backdrop.hidden = true;
  }

  toggle(): void {
    if (this.isOpen) this.close();
    else this.open();
  }

  refreshIfOpen(): void {
    if (this.isOpen) this.render();
  }

  private render(): void {
    const snap = this.handlers.onGetSnapshot();
    this.titleEl.textContent = `${snap.battingTeam} v ${snap.bowlingTeam} · ${snap.format}`;
    this.subEl.textContent =
      snap.status === 'finished'
        ? `${snap.resultText} · PotM: ${snap.playerOfTheMatchName}`
        : `Innings ${snap.innings}/${snap.maxInnings} · CRR ${snap.currentRunRate.toFixed(2)}${snap.requiredRunRate !== null ? ` · RRR ${snap.requiredRunRate.toFixed(2)}` : ''}`;

    const tabsHtml = `
      <nav class="trn-tabs">
        <button type="button" class="trn-tab ${this.activeTab === 'scorecard' ? 'is-active' : ''}" data-stab="scorecard">Scorecard</button>
        <button type="button" class="trn-tab ${this.activeTab === 'commentary' ? 'is-active' : ''}" data-stab="commentary">Commentary</button>
        <button type="button" class="trn-tab ${this.activeTab === 'highlights' ? 'is-active' : ''}" data-stab="highlights">Highlights &amp; Replay</button>
      </nav>`;

    let panelHtml = '';
    if (this.activeTab === 'scorecard') {
      panelHtml = this.buildScorecardHtml(snap);
    } else if (this.activeTab === 'commentary') {
      panelHtml = this.buildCommentaryHtml();
    } else {
      panelHtml = this.buildHighlightsHtml();
    }

    this.bodyEl.innerHTML = `${tabsHtml}${panelHtml}`;
    this.footerEl.innerHTML = `
      <span class="trn-foot-note">Partnership: <strong>${snap.partnershipRuns} (${snap.partnershipBalls})</strong> · Extras: <strong>${snap.extrasWides + snap.extrasNoBalls}</strong> (WD ${snap.extrasWides}, NB ${snap.extrasNoBalls})</span>
      <div class="trn-foot-actions">
        <button type="button" class="trn-btn-ghost" data-el="stop-rpl">Stop Replay</button>
        <button type="button" class="trn-btn-emerald" data-el="close-btn">Back to Match</button>
      </div>`;

    this.bodyEl.querySelectorAll<HTMLButtonElement>('[data-stab]').forEach((b) => {
      b.addEventListener('click', () => {
        this.activeTab = b.dataset.stab as CardTab;
        this.render();
      });
    });
    this.bodyEl.querySelectorAll<HTMLButtonElement>('[data-inn]').forEach((b) => {
      b.addEventListener('click', () => {
        this.selectedInnings = Number(b.dataset.inn);
        this.render();
      });
    });
    this.bodyEl.querySelector('[data-el="mute-comm"]')?.addEventListener('click', () => {
      this.handlers.onToggleCommentaryMute();
      this.render();
    });
    this.bodyEl.querySelectorAll<HTMLButtonElement>('[data-rpl-spd]').forEach((b) => {
      b.addEventListener('click', () => {
        this.replaySpeed = Number(b.dataset.rplSpd);
        this.render();
      });
    });
    this.bodyEl.querySelectorAll<HTMLButtonElement>('[data-rpl-cam]').forEach((b) => {
      b.addEventListener('click', () => {
        this.replayCam = b.dataset.rplCam as ReplayCameraMode;
        this.render();
      });
    });
    this.bodyEl.querySelectorAll<HTMLButtonElement>('[data-play-rpl]').forEach((b) => {
      b.addEventListener('click', () => {
        const id = b.dataset.playRpl!;
        this.close();
        this.handlers.onPlayReplay(id, this.replaySpeed, this.replayCam);
      });
    });
    this.footerEl.querySelector('[data-el="stop-rpl"]')?.addEventListener('click', () => {
      this.handlers.onStopReplay();
    });
    this.footerEl.querySelector('[data-el="close-btn"]')?.addEventListener('click', () => this.close());
  }

  private buildScorecardHtml(snap: MatchScoreSnapshot): string {
    const innButtons = [
      ...snap.completedInnings.map(
        (i) =>
          `<button type="button" class="trn-pill ${this.selectedInnings === i.inningsNumber ? 'is-active' : ''}" data-inn="${i.inningsNumber}">Inn ${i.inningsNumber}: ${i.battingTeam} ${i.runs}/${i.wickets}${i.declared ? 'd' : ''}</button>`,
      ),
      ...(snap.status !== 'finished'
        ? [
            `<button type="button" class="trn-pill ${this.selectedInnings === 0 ? 'is-active' : ''}" data-inn="0">Live Inn ${snap.innings}: ${snap.battingTeam} ${snap.runs}/${snap.wickets}</button>`,
          ]
        : []),
    ].join('');

    const completed =
      this.selectedInnings > 0
        ? snap.completedInnings.find((i) => i.inningsNumber === this.selectedInnings)
        : snap.status === 'finished'
          ? snap.completedInnings[snap.completedInnings.length - 1]
          : undefined;

    const batRows = completed ? completed.battingCard : snap.battingCard;
    const bowlRows = completed ? completed.bowlingCard : snap.bowlingCard;
    const fow = completed ? completed.fallOfWickets : snap.fallOfWickets;
    const teamLbl = completed ? completed.battingTeam : snap.battingTeam;
    const totalTxt = completed
      ? `${completed.runs}/${completed.wickets}${completed.declared ? ' dec' : ''} (${completed.oversText} ov)`
      : `${snap.runs}/${snap.wickets} (${snap.oversText} ov)`;

    return `
      <div class="trn-pill-row" style="margin-bottom:12px">${innButtons}</div>

      <h3 class="trn-sec-title">${teamLbl} Batting · ${totalTxt}</h3>
      <div class="trn-table-wrap">
        <table class="trn-table">
          <thead><tr><th>BATTER</th><th>STATUS</th><th>R</th><th>B</th><th>4s</th><th>6s</th><th>SR</th></tr></thead>
          <tbody>
            ${
              batRows.length === 0
                ? `<tr><td colspan="7" class="trn-muted-copy">No balls faced yet.</td></tr>`
                : batRows
                    .map(
                      (r) => `<tr>
                        <td class="trn-td-team"><strong>${r.name}${r.notOut ? '*' : ''}</strong></td>
                        <td style="font-size:11px;color:#94a3b8">${r.dismissal}</td>
                        <td><strong>${r.runs}</strong></td><td>${r.balls}</td><td>${r.fours}</td><td>${r.sixes}</td><td>${r.strikeRate.toFixed(1)}</td>
                      </tr>`,
                    )
                    .join('')
            }
          </tbody>
        </table>
      </div>

      <h3 class="trn-sec-title">Bowling Figures</h3>
      <div class="trn-table-wrap">
        <table class="trn-table">
          <thead><tr><th>BOWLER</th><th>OV</th><th>M</th><th>R</th><th>W</th><th>ECON</th><th>WD</th><th>NB</th></tr></thead>
          <tbody>
            ${
              bowlRows.length === 0
                ? `<tr><td colspan="8" class="trn-muted-copy">No deliveries bowled yet.</td></tr>`
                : bowlRows
                    .map(
                      (bw) => `<tr>
                        <td class="trn-td-team"><strong>${bw.name}</strong></td>
                        <td>${bw.oversText}</td><td>${bw.maidens}</td><td>${bw.runs}</td><td><strong>${bw.wickets}</strong></td>
                        <td>${bw.economy.toFixed(2)}</td><td>${bw.wides}</td><td>${bw.noBalls}</td>
                      </tr>`,
                    )
                    .join('')
            }
          </tbody>
        </table>
      </div>

      ${
        fow.length > 0
          ? `<h3 class="trn-sec-title">Fall of Wickets</h3>
             <div class="trn-team-chips">${fow
               .map((f) => `<span class="trn-status-pill is-in_progress">${f.wicketNumber}-${f.runs} (${f.batterName}, ${f.oversText})</span>`)
               .join('')}</div>`
          : ''
      }`;
  }

  private buildCommentaryHtml(): string {
    const lines = this.handlers.onGetCommentary();
    return `
      <div class="trn-order-head">
        <span>Live Ball-by-Ball Original Commentary</span>
        <button type="button" class="trn-btn-ghost" data-el="mute-comm">Toggle Mute</button>
      </div>
      <div class="trn-fixture-list">
        ${
          lines.length === 0
            ? `<div class="trn-empty">Bowl a delivery to start live match commentary!</div>`
            : lines
                .map(
                  (l) => `<div class="trn-fixture-row ${l.type === 'six' || l.type === 'wicket' ? 'is-final' : l.type === 'four' ? 'is-semi' : ''}">
                    <span class="trn-fx-num">${l.overTag || 'LIVE'}</span>
                    <div style="font-size:12.5px">${l.text}</div>
                    <span class="trn-status-pill is-${l.type === 'wicket' ? 'abandoned' : l.type === 'six' || l.type === 'four' ? 'completed' : 'ready'}">${l.type.replace('_', ' ')}</span>
                  </div>`,
                )
                .join('')
        }
      </div>`;
  }

  private buildHighlightsHtml(): string {
    const clips = this.handlers.onGetHighlights();
    return `
      <div class="trn-config-grid" style="margin-bottom:12px">
        <div class="trn-field">
          <span>Replay Speed</span>
          <div class="trn-pill-row">
            <button type="button" class="trn-pill ${this.replaySpeed === 0.35 ? 'is-active' : ''}" data-rpl-spd="0.35">Slow-Mo (0.35×)</button>
            <button type="button" class="trn-pill ${this.replaySpeed === 1.0 ? 'is-active' : ''}" data-rpl-spd="1">Normal (1×)</button>
          </div>
        </div>
        <div class="trn-field">
          <span>Replay Camera</span>
          <div class="trn-pill-row">
            <button type="button" class="trn-pill ${this.replayCam === 'ball_follow' ? 'is-active' : ''}" data-rpl-cam="ball_follow">Ball Follow</button>
            <button type="button" class="trn-pill ${this.replayCam === 'behind_bowler' ? 'is-active' : ''}" data-rpl-cam="behind_bowler">Bowler</button>
            <button type="button" class="trn-pill ${this.replayCam === 'side' ? 'is-active' : ''}" data-rpl-cam="side">Side</button>
            <button type="button" class="trn-pill ${this.replayCam === 'boundary' ? 'is-active' : ''}" data-rpl-cam="boundary">Boundary</button>
          </div>
        </div>
      </div>
      <div class="trn-fixture-list">
        ${
          clips.length === 0
            ? `<div class="trn-empty">No highlights recorded yet. Hit a 4, 6, or take a wicket to unlock instant replays!</div>`
            : clips
                .map(
                  (c) => `<div class="trn-fixture-row ${c.kind === 'wicket' || c.kind === 'six' ? 'is-final' : 'is-semi'}">
                    <div class="trn-fx-meta"><span class="trn-fx-num">${c.overTag}</span><span class="trn-fx-fmt">${c.kind.toUpperCase()}</span></div>
                    <div class="trn-fx-match"><strong>${c.title}</strong><div class="trn-fx-venue">${c.batterName} vs ${c.bowlerName} · ${c.deliveryLabel}</div></div>
                    <div class="trn-fx-actions"><button type="button" class="trn-btn-emerald" data-play-rpl="${c.id}">▶ Replay</button></div>
                  </div>`,
                )
                .join('')
        }
      </div>`;
  }

  dispose(): void {
    this.backdrop.remove();
  }
}
