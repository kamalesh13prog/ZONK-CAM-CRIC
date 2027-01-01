import { assetRegistry } from '@/assets/assetStore';
import type { MatchFormat } from '@/core/types';
import {
  getDatabaseStats,
  getTeamMeta,
  INTERNATIONAL_TEAMS,
} from '@/database/playersDatabase';
import type { TeamId } from '@/database/types';
import {
  getPlayerPortraitDataUrl,
  getTeamFlagDataUrl,
} from '@/jerseys/teamJerseyTextures';
import { getTeamKitPalette } from '@/jerseys/teamKits';
import { squadManager } from '@/teams/SquadManager';

export interface TeamSelectionModalHandlers {
  onApplyMatch: (battingTeamId: TeamId, bowlingTeamId: TeamId, format: MatchFormat) => void;
}

type ActiveTab = 'teams' | 'batting_xi' | 'bowling_xi';

/**
 * Professional International Team & Squad Selection Modal.
 * Features all 12 ICC Full Member teams, crisp SVG flags, team jersey swatches,
 * stylized player portraits, ratings, Playing XI management, Captain/WK assignment,
 * substitute swaps, bowling options, and Asset Studio GLB model binding.
 */
export class TeamSelectionModal {
  private readonly root: HTMLElement;
  private readonly backdrop: HTMLDivElement;
  private readonly bodyEl: HTMLDivElement;
  private readonly errorEl: HTMLDivElement;
  private readonly statsEl: HTMLSpanElement;
  private readonly handlers: TeamSelectionModalHandlers;

  private activeTab: ActiveTab = 'teams';
  private pendingReplace: { teamId: TeamId; outPlayerId: string } | null = null;
  private isOpen = false;
  private unsub: (() => void) | null = null;

  constructor(root: HTMLElement, handlers: TeamSelectionModalHandlers) {
    this.root = root;
    this.handlers = handlers;

    this.backdrop = document.createElement('div');
    this.backdrop.className = 'ts-backdrop';
    this.backdrop.hidden = true;
    this.backdrop.innerHTML = `
      <div class="ts-modal" role="dialog" aria-modal="true" aria-label="International Teams & Squads">
        <header class="ts-header">
          <div>
            <h2>INTERNATIONAL TEAMS &amp; SQUADS</h2>
            <span class="ts-sub" data-el="stats"></span>
          </div>
          <button type="button" class="ts-close" data-el="close" aria-label="Close">×</button>
        </header>

        <nav class="ts-tabs" role="tablist">
          <button type="button" class="ts-tab is-active" data-tab="teams">1. Match &amp; Teams</button>
          <button type="button" class="ts-tab" data-tab="batting_xi">2. Batting XI</button>
          <button type="button" class="ts-tab" data-tab="bowling_xi">3. Bowling XI &amp; Options</button>
        </nav>

        <div class="ts-errors" data-el="errors" hidden></div>
        <div class="ts-body" data-el="body"></div>

        <footer class="ts-footer">
          <span class="ts-note">Ratings are gameplay-balanced values (0–99). GLB models lazy-load &amp; cache automatically.</span>
          <button type="button" class="ts-apply" data-el="apply">Apply Teams &amp; Play →</button>
        </footer>
      </div>
    `;

    this.bodyEl = this.backdrop.querySelector('[data-el="body"]') as HTMLDivElement;
    this.errorEl = this.backdrop.querySelector('[data-el="errors"]') as HTMLDivElement;
    this.statsEl = this.backdrop.querySelector('[data-el="stats"]') as HTMLSpanElement;

    this.backdrop.querySelector('[data-el="close"]')?.addEventListener('click', () => this.close());
    this.backdrop.querySelector('[data-el="apply"]')?.addEventListener('click', () => this.apply());
    this.backdrop.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeTab = btn.dataset.tab as ActiveTab;
        this.pendingReplace = null;
        this.render();
      });
    });

    this.backdrop.addEventListener('click', (e) => {
      if (e.target === this.backdrop) this.close();
    });

    this.unsub = squadManager.onChange(() => {
      if (this.isOpen) this.render();
    });

    this.root.appendChild(this.backdrop);
  }

  open(): void {
    this.isOpen = true;
    this.backdrop.hidden = false;
    this.render();
  }

  close(): void {
    this.isOpen = false;
    this.pendingReplace = null;
    this.backdrop.hidden = true;
  }

  toggle(): void {
    if (this.isOpen) this.close();
    else this.open();
  }

  private apply(): void {
    const batId = squadManager.getBattingTeamId();
    const bowlId = squadManager.getBowlingTeamId();
    const v1 = squadManager.validateSquad(batId);
    const v2 = squadManager.validateSquad(bowlId);
    const errors = [...v1.errors, ...v2.errors];
    if (errors.length > 0) {
      this.errorEl.hidden = false;
      this.errorEl.textContent = errors.join(' · ');
      return;
    }
    this.handlers.onApplyMatch(batId, bowlId, squadManager.getFormat());
    this.close();
  }

  private render(): void {
    const dbStats = getDatabaseStats();
    const batId = squadManager.getBattingTeamId();
    const bowlId = squadManager.getBowlingTeamId();
    const format = squadManager.getFormat();

    this.statsEl.textContent = `${dbStats.teamCount} Full Member Nations · ${dbStats.playerCount} Real International Players · ${format}`;

    this.backdrop.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.tab === this.activeTab);
    });

    const v1 = squadManager.validateSquad(batId);
    const v2 = squadManager.validateSquad(bowlId);
    const errors = [...v1.errors, ...v2.errors];
    this.errorEl.hidden = errors.length === 0;
    this.errorEl.textContent = errors.join(' · ');

    if (this.activeTab === 'teams') {
      this.renderTeamsTab(batId, bowlId, format);
    } else if (this.activeTab === 'batting_xi') {
      this.renderSquadTab(batId, 'batting', format);
    } else {
      this.renderSquadTab(bowlId, 'bowling', format);
    }
  }

  private renderTeamsTab(batId: TeamId, bowlId: TeamId, format: MatchFormat): void {
    const batMeta = getTeamMeta(batId);
    const bowlMeta = getTeamMeta(bowlId);
    const batKit = getTeamKitPalette(batId, format);
    const bowlKit = getTeamKitPalette(bowlId, format);

    const makeTeamCard = (team: (typeof INTERNATIONAL_TEAMS)[number], side: 'bat' | 'bowl') => {
      const selected = side === 'bat' ? team.id === batId : team.id === bowlId;
      const kit = getTeamKitPalette(team.id, format);
      return `
        <button type="button" class="ts-team-card ${selected ? 'is-selected' : ''}" data-pick-${side}="${team.id}">
          <img src="${getTeamFlagDataUrl(team.id)}" alt="${team.name} flag" class="ts-flag" />
          <div class="ts-team-info">
            <strong>${team.name}</strong>
            <span>${team.shortCode} · ${team.region}</span>
          </div>
          <span class="ts-swatch" style="background: linear-gradient(135deg, ${kit.primary} 55%, ${kit.accent} 100%)"></span>
        </button>
      `;
    };

    this.bodyEl.innerHTML = `
      <div class="ts-format-strip">
        <span class="ts-label">Match Format</span>
        <div class="ts-format-pills">
          ${(['T20', 'ODI', 'TEST'] as MatchFormat[])
            .map(
              (f) => `<button type="button" class="ts-pill ${format === f ? 'is-active' : ''}" data-fmt="${f}">${f === 'TEST' ? 'Test Match' : f}</button>`,
            )
            .join('')}
        </div>
        <button type="button" class="ts-swap-btn" data-el="swap-teams">⇄ Swap Batting / Bowling</button>
      </div>

      <div class="ts-matchup-banner">
        <div class="ts-matchup-side">
          <img src="${getTeamFlagDataUrl(batId)}" alt="" class="ts-flag-lg" />
          <div>
            <small>BATTING FIRST</small>
            <strong>${batMeta.name}</strong>
            <span class="ts-kit-tag" style="border-color:${batKit.accent};color:${batKit.accent}">${format} Kit</span>
          </div>
        </div>
        <span class="ts-vs">VS</span>
        <div class="ts-matchup-side">
          <img src="${getTeamFlagDataUrl(bowlId)}" alt="" class="ts-flag-lg" />
          <div>
            <small>BOWLING / FIELDING</small>
            <strong>${bowlMeta.name}</strong>
            <span class="ts-kit-tag" style="border-color:${bowlKit.accent};color:${bowlKit.accent}">${format} Kit</span>
          </div>
        </div>
      </div>

      <div class="ts-two-cols">
        <div>
          <h3 class="ts-col-title">Select Batting Team</h3>
          <div class="ts-team-grid">
            ${INTERNATIONAL_TEAMS.map((t) => makeTeamCard(t, 'bat')).join('')}
          </div>
        </div>
        <div>
          <h3 class="ts-col-title">Select Bowling Team</h3>
          <div class="ts-team-grid">
            ${INTERNATIONAL_TEAMS.map((t) => makeTeamCard(t, 'bowl')).join('')}
          </div>
        </div>
      </div>
    `;

    this.bodyEl.querySelectorAll<HTMLButtonElement>('[data-fmt]').forEach((b) => {
      b.addEventListener('click', () => squadManager.setFormat(b.dataset.fmt as MatchFormat));
    });
    this.bodyEl.querySelector('[data-el="swap-teams"]')?.addEventListener('click', () => squadManager.swapTeams());
    this.bodyEl.querySelectorAll<HTMLButtonElement>('[data-pick-bat]').forEach((b) => {
      b.addEventListener('click', () => squadManager.setBattingTeam(b.dataset.pickBat!));
    });
    this.bodyEl.querySelectorAll<HTMLButtonElement>('[data-pick-bowl]').forEach((b) => {
      b.addEventListener('click', () => squadManager.setBowlingTeam(b.dataset.pickBowl!));
    });
  }

  private renderSquadTab(teamId: TeamId, side: 'batting' | 'bowling', format: MatchFormat): void {
    const team = getTeamMeta(teamId);
    const squad = squadManager.ensureSquad(teamId);
    const xi = squadManager.getPlayingXI(teamId);
    const subs = squadManager.getSubstitutes(teamId);
    const playerAssets = assetRegistry.listAssets('players');

    const rows = xi
      .map((p) => {
        const isCap = squad.captainId === p.id;
        const isWk = squad.wicketkeeperId === p.id;
        const isBowl = squad.activeBowlerId === p.id;
        const isReplacing = this.pendingReplace?.teamId === teamId && this.pendingReplace.outPlayerId === p.id;
        const modelOverride = squad.playerModelOverrides[p.id] ?? '';

        return `
          <div class="ts-player-row ${isReplacing ? 'is-replacing' : ''}">
            <img class="ts-portrait" src="${getPlayerPortraitDataUrl(p.fullName, teamId, p.jerseyNumber, format)}" alt="${p.fullName}" />
            <div class="ts-player-meta">
              <strong>${p.fullName} ${isCap ? '<em class="ts-tag-c">C</em>' : ''} ${isWk ? '<em class="ts-tag-wk">WK</em>' : ''} ${side === 'bowling' && isBowl ? '<em class="ts-tag-bowl">BOWL</em>' : ''}</strong>
              <span>${p.role} · ${p.battingStyle} · ${p.bowlingStyle === 'None' ? 'No bowling' : p.bowlingStyle}${p.jerseyNumber !== null ? ` · #${p.jerseyNumber}` : ''}</span>
            </div>
            <div class="ts-ratings">
              <span title="Overall"><b>${p.overallRating}</b><small>OVR</small></span>
              <span title="Batting"><b>${p.battingRating}</b><small>BAT</small></span>
              <span title="Bowling"><b>${p.bowlingRating}</b><small>BWL</small></span>
              <span title="Fielding"><b>${p.fieldingRating}</b><small>FLD</small></span>
            </div>
            <div class="ts-row-actions">
              <button type="button" class="ts-mini ${isCap ? 'is-active' : ''}" data-cap="${p.id}" title="Set Captain">C</button>
              <button type="button" class="ts-mini ${isWk ? 'is-active' : ''}" data-wk="${p.id}" title="Set Wicketkeeper">WK</button>
              ${side === 'bowling' ? `<button type="button" class="ts-mini ${isBowl ? 'is-active' : ''}" data-bowler="${p.id}" title="Set Active Bowler">Bowl</button>` : ''}
              <select class="ts-model-sel" data-model="${p.id}" title="Assign 3D GLB Model">
                <option value="">Default Rig</option>
                ${playerAssets
                  .map(
                    (a) => `<option value="${a.id}" ${modelOverride === a.id ? 'selected' : ''}>${a.name.slice(0, 18)}</option>`,
                  )
                  .join('')}
              </select>
              <button type="button" class="ts-mini ts-mini--sub" data-out="${p.id}">${isReplacing ? 'Cancel' : 'Sub'}</button>
            </div>
          </div>
        `;
      })
      .join('');

    const subsHtml =
      subs.length === 0
        ? '<p class="ts-muted">All team players are in the Playing XI.</p>'
        : subs
            .map(
              (p) => `
          <div class="ts-sub-card">
            <img class="ts-portrait-sm" src="${getPlayerPortraitDataUrl(p.fullName, teamId, p.jerseyNumber, format)}" alt="" />
            <div>
              <strong>${p.fullName}</strong>
              <span>${p.role} · OVR ${p.overallRating} · ${p.gender === 'female' ? 'W' : 'M'}</span>
            </div>
            ${
              this.pendingReplace
                ? `<button type="button" class="ts-swap-in" data-in="${p.id}">Swap In</button>`
                : ''
            }
          </div>
        `,
            )
            .join('');

    this.bodyEl.innerHTML = `
      <div class="ts-squad-head">
        <img src="${getTeamFlagDataUrl(teamId)}" class="ts-flag" alt="" />
        <strong>${team.name} — Playing XI (${xi.length}/11)</strong>
        <span class="ts-muted">${this.pendingReplace ? 'Select a substitute below to swap in.' : 'Click Sub on any player to replace them from the squad.'}</span>
      </div>
      <div class="ts-xi-list">${rows}</div>
      <h3 class="ts-col-title" style="margin-top:14px">Squad Substitutes (${subs.length})</h3>
      <div class="ts-subs-grid">${subsHtml}</div>
    `;

    this.bodyEl.querySelectorAll<HTMLButtonElement>('[data-cap]').forEach((b) => {
      b.addEventListener('click', () => squadManager.setCaptain(teamId, b.dataset.cap!));
    });
    this.bodyEl.querySelectorAll<HTMLButtonElement>('[data-wk]').forEach((b) => {
      b.addEventListener('click', () => squadManager.setWicketkeeper(teamId, b.dataset.wk!));
    });
    this.bodyEl.querySelectorAll<HTMLButtonElement>('[data-bowler]').forEach((b) => {
      b.addEventListener('click', () => squadManager.setActiveBowler(teamId, b.dataset.bowler!));
    });
    this.bodyEl.querySelectorAll<HTMLSelectElement>('[data-model]').forEach((sel) => {
      sel.addEventListener('change', () => {
        squadManager.setPlayerModelOverride(teamId, sel.dataset.model!, sel.value || null);
      });
    });
    this.bodyEl.querySelectorAll<HTMLButtonElement>('[data-out]').forEach((b) => {
      b.addEventListener('click', () => {
        const outId = b.dataset.out!;
        if (this.pendingReplace?.outPlayerId === outId) {
          this.pendingReplace = null;
        } else {
          this.pendingReplace = { teamId, outPlayerId: outId };
        }
        this.render();
      });
    });
    this.bodyEl.querySelectorAll<HTMLButtonElement>('[data-in]').forEach((b) => {
      b.addEventListener('click', () => {
        if (!this.pendingReplace) return;
        squadManager.replacePlayer(teamId, this.pendingReplace.outPlayerId, b.dataset.in!);
        this.pendingReplace = null;
        this.render();
      });
    });
  }

  dispose(): void {
    this.unsub?.();
    this.backdrop.remove();
  }
}
