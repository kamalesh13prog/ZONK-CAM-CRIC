import type { MatchFormat } from '@/core/types';
import { getTeamMeta, INTERNATIONAL_TEAMS } from '@/database/playersDatabase';
import type { TeamId } from '@/database/types';
import {
  getPlayerPortraitDataUrl,
  getTeamFlagDataUrl,
} from '@/jerseys/teamJerseyTextures';
import { getTeamKitPalette } from '@/jerseys/teamKits';
import { squadManager } from '@/teams/SquadManager';
import {
  formatBallsAsOvers,
  tournamentEngine,
} from '@/tournament/TournamentEngine';
import { mountTrophyStage, type TrophyStageHandle } from '@/tournament/TournamentTrophyCanvas';
import {
  TOURNAMENT_PRESETS,
  TOURNAMENT_VENUES,
  type TournamentFixture,
  type TournamentHistoryEntry,
  type TournamentStructure,
  type TournamentTypeId,
} from '@/tournament/types';

export interface TournamentModalHandlers {
  onLaunchLiveMatch: (
    fixture: TournamentFixture,
    battingTeamId: TeamId,
    bowlingTeamId: TeamId,
  ) => void;
  onCelebrateChampion: () => void;
  onOpenTeamsModal: () => void;
}

type HubTab = 'dashboard' | 'schedule' | 'points' | 'bracket' | 'stats' | 'awards' | 'squads' | 'history';
type StatsSubTab = 'batting' | 'bowling' | 'fielding' | 'records';
type SubView = 'hub' | 'create' | 'preview' | 'result' | 'champion' | 'history_detail';

function getVenueName(stadiumId: string): string {
  const v = TOURNAMENT_VENUES.find((x) => x.id === stadiumId);
  return v ? `${v.name}, ${v.city}` : stadiumId;
}

function getTournamentLogoSvg(typeId: TournamentTypeId, accent: string): string {
  const iconMap: Record<TournamentTypeId, string> = {
    icc_cwc: `<circle cx="24" cy="24" r="18" fill="${accent}22" stroke="${accent}" stroke-width="2.5"/><path d="M16 14h16v8a8 8 0 0 1-16 0z" fill="${accent}"/><rect x="21" y="30" width="6" height="5" fill="${accent}"/><rect x="17" y="35" width="14" height="3" rx="1.5" fill="${accent}"/>`,
    icc_t20_wc: `<polygon points="24,4 42,16 36,40 12,40 6,16" fill="${accent}22" stroke="${accent}" stroke-width="2.5"/><path d="M19 15l10 0-4 9h6l-11 13 2-10h-5z" fill="${accent}"/>`,
    icc_champions: `<path d="M24 5l16 7v11c0 10-7 17-16 20C15 40 8 33 8 23V12z" fill="${accent}22" stroke="${accent}" stroke-width="2.5"/><circle cx="24" cy="22" r="7" fill="${accent}"/><path d="M24 17l1.8 3.6 4 .6-2.9 2.8.7 4-3.6-1.9-3.6 1.9.7-4-2.9-2.8 4-.6z" fill="#07111e"/>`,
    asia_cup: `<circle cx="24" cy="24" r="18" fill="${accent}22" stroke="${accent}" stroke-width="2.5"/><path d="M14 29c4-11 16-11 20 0" stroke="${accent}" stroke-width="3" fill="none" stroke-linecap="round"/><circle cx="24" cy="18" r="5" fill="${accent}"/>`,
    tri_series: `<polygon points="24,6 42,38 6,38" fill="${accent}22" stroke="${accent}" stroke-width="2.5"/><circle cx="24" cy="28" r="5" fill="${accent}"/>`,
    custom: `<rect x="7" y="7" width="34" height="34" rx="9" fill="${accent}22" stroke="${accent}" stroke-width="2.5"/><path d="M15 24h18M24 15v18" stroke="${accent}" stroke-width="3" stroke-linecap="round"/>`,
  };
  return `<svg class="trn-logo-svg" viewBox="0 0 48 48" aria-hidden="true">${iconMap[typeId]}</svg>`;
}

/**
 * Complete International Tournament Presentation & Management Modal.
 * Features: 6-step Creation Wizard, Multi-save IndexedDB manager, Group & Knockout
 * Brackets, Points Table + ICC NRR, Full Batting/Bowling/Fielding/Records Dashboard,
 * 9 Deterministic Awards, Squad & Vice-Captain Ordering, Live MatchEngine Handoff,
 * Tournament History Archive & 3D Procedural Three.js Championship Trophy Celebration.
 */
export class TournamentModal {
  private readonly root: HTMLElement;
  private readonly backdrop: HTMLDivElement;
  private readonly titleEl: HTMLHeadingElement;
  private readonly subEl: HTMLSpanElement;
  private readonly bodyEl: HTMLDivElement;
  private readonly footerEl: HTMLDivElement;
  private readonly handlers: TournamentModalHandlers;

  private isOpen = false;
  private hubTab: HubTab = 'dashboard';
  private statsSubTab: StatsSubTab = 'batting';
  private subView: SubView = 'create';
  private wizardStep = 1;
  private selectedFixtureId: string | null = null;
  private selectedHistoryId: string | null = null;
  private confirmDeleteId: string | null = null;
  private squadViewTeamId: TeamId = 'IND';
  private trophyStage: TrophyStageHandle | null = null;

  // Creation wizard draft
  private draftType: TournamentTypeId = 'icc_t20_wc';
  private draftName = 'ICC T20 World Cup';
  private draftEdition = `${new Date().getFullYear()} Edition`;
  private draftFormat: MatchFormat = 'T20';
  private draftStructure: TournamentStructure = 'group_knockout';
  private draftStadiumId = 'zonk_oval';
  private draftTeams: TeamId[] = [...TOURNAMENT_PRESETS[1].defaultTeams];
  private draftGroups: Record<string, 'A' | 'B'> = {};
  private draftIncludeQuarters = false;
  private draftIncludeSemis = true;
  private draftIncludeThirdPlace = false;
  private draftError = '';

  private unsub: (() => void) | null = null;

  constructor(root: HTMLElement, handlers: TournamentModalHandlers) {
    this.root = root;
    this.handlers = handlers;

    this.backdrop = document.createElement('div');
    this.backdrop.className = 'trn-backdrop';
    this.backdrop.hidden = true;
    this.backdrop.innerHTML = `
      <div class="trn-modal" role="dialog" aria-modal="true" aria-label="International Tournament">
        <header class="trn-header">
          <div class="trn-header-brand">
            <span class="trn-trophy-icon" aria-hidden="true">🏆</span>
            <div>
              <h2 data-el="title">TOURNAMENT MODE</h2>
              <span class="trn-sub" data-el="sub">ZONK CAM CRICKET 3D · Official International Championships</span>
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

    this.unsub = tournamentEngine.onChange(() => {
      if (this.isOpen) this.render();
    });

    this.syncDefaultGroups();
    this.root.appendChild(this.backdrop);
  }

  private disposeTrophyStage(): void {
    if (this.trophyStage) {
      this.trophyStage.dispose();
      this.trophyStage = null;
    }
  }

  private syncDefaultGroups(): void {
    const half = Math.ceil(this.draftTeams.length / 2);
    const next: Record<string, 'A' | 'B'> = {};
    this.draftTeams.forEach((t, i) => {
      next[t] = this.draftGroups[t] === 'A' || this.draftGroups[t] === 'B'
        ? this.draftGroups[t]
        : i < half ? 'A' : 'B';
    });
    this.draftGroups = next;
  }

  async open(): Promise<void> {
    this.isOpen = true;
    this.backdrop.hidden = false;
    const state = tournamentEngine.getState() ?? (await tournamentEngine.loadSaved());
    if (state) {
      this.subView = state.stage === 'completed' ? 'champion' : 'hub';
      this.squadViewTeamId = state.teams[0] ?? 'IND';
    } else {
      this.wizardStep = 1;
      this.subView = 'create';
    }
    this.render();
  }

  openFixtureResult(fixtureId: string): void {
    this.isOpen = true;
    this.backdrop.hidden = false;
    this.selectedFixtureId = fixtureId;
    const state = tournamentEngine.getState();
    this.subView = state?.stage === 'completed' ? 'champion' : 'result';
    this.render();
  }

  close(): void {
    this.disposeTrophyStage();
    this.isOpen = false;
    this.backdrop.hidden = true;
  }

  toggle(): void {
    if (this.isOpen) this.close();
    else void this.open();
  }

  private render(): void {
    this.disposeTrophyStage();
    const state = tournamentEngine.getState();

    if (this.subView === 'history_detail' && this.selectedHistoryId) {
      const h = tournamentEngine.getHistory().find((x) => x.id === this.selectedHistoryId);
      if (h) {
        this.renderHistoryDetail(h);
        return;
      }
    }

    if (!state || this.subView === 'create') {
      this.renderWizardView(tournamentEngine.getSavedTournaments());
      return;
    }

    if (this.subView === 'champion' && state.championTeamId) {
      this.renderChampionView(state);
      return;
    }
    if (this.subView === 'preview' && this.selectedFixtureId) {
      const f = state.fixtures.find((x) => x.id === this.selectedFixtureId);
      if (f) {
        this.renderMatchPreview(f, state.name);
        return;
      }
    }
    if (this.subView === 'result' && this.selectedFixtureId) {
      const f = state.fixtures.find((x) => x.id === this.selectedFixtureId);
      if (f && f.result) {
        this.renderMatchResult(f, state.name);
        return;
      }
    }

    this.subView = 'hub';
    this.renderHubView(state);
  }

  // ── 6-STEP CREATION WIZARD ────────────────────────────────────────────────
  private renderWizardView(savedList: NonNullable<ReturnType<typeof tournamentEngine.getState>>[]): void {
    const steps = ['Tournament', 'Format', 'Teams', 'Structure', 'Stadium', 'Confirm'];
    this.titleEl.textContent = 'CREATE INTERNATIONAL TOURNAMENT';
    this.subEl.textContent = `Step ${this.wizardStep} of 6 · ${steps[this.wizardStep - 1]} · Strictly T20, ODI & Test · No Career Mode`;

    const savedBanner =
      savedList.length > 0 && this.wizardStep === 1
        ? `<div class="trn-saved-box">
             <div class="trn-saved-head">Saved Tournaments (${savedList.length})</div>
             <div class="trn-saved-list">
               ${savedList
                 .map((s) => {
                   const done = s.fixtures.filter((f) => f.status === 'completed').length;
                   const confirming = this.confirmDeleteId === s.id;
                   return `<div class="trn-saved-item">
                     <div>
                       <strong>${s.name}</strong>
                       <span>${s.format} · ${s.edition} · ${done}/${s.fixtures.length} matches${s.championTeamId ? ` · Winner: ${getTeamMeta(s.championTeamId).shortCode}` : ''}</span>
                     </div>
                     <div class="trn-saved-btns">
                       <button type="button" class="trn-btn-emerald" data-resume-id="${s.id}">Resume</button>
                       ${
                         confirming
                           ? `<button type="button" class="trn-btn-danger" data-del-confirm="${s.id}">Confirm Delete</button>
                              <button type="button" class="trn-btn-ghost" data-del-cancel>Cancel</button>`
                           : `<button type="button" class="trn-btn-ghost" data-del-ask="${s.id}">Delete</button>`
                       }
                     </div>
                   </div>`;
                 })
                 .join('')}
             </div>
           </div>`
        : '';

    const stepperHtml = `<div class="trn-stepper">
      ${steps
        .map(
          (lbl, i) =>
            `<button type="button" class="trn-step ${this.wizardStep === i + 1 ? 'is-active' : this.wizardStep > i + 1 ? 'is-done' : ''}" data-step="${i + 1}">
               <span>${i + 1}</span> ${lbl}
             </button>`,
        )
        .join('')}
    </div>`;

    let stepContent = '';
    if (this.wizardStep === 1) {
      stepContent = `
        ${savedBanner}
        <h3 class="trn-sec-title">Select Championship</h3>
        <div class="trn-preset-grid">
          ${TOURNAMENT_PRESETS.map(
            (p) => `
            <button type="button" class="trn-preset-card ${this.draftType === p.id ? 'is-active' : ''}" data-preset="${p.id}">
              <div class="trn-preset-brand">
                ${getTournamentLogoSvg(p.id, p.accentColor)}
                <div>
                  <div class="trn-preset-top">
                    <strong>${p.name}</strong>
                    <span class="trn-badge">${p.defaultFormat}</span>
                  </div>
                  <div class="trn-preset-meta">${p.structureLabel} · ${p.defaultTeams.length} teams</div>
                </div>
              </div>
              <p>${p.description}</p>
            </button>`,
          ).join('')}
        </div>`;
    } else if (this.wizardStep === 2) {
      stepContent = `
        <h3 class="trn-sec-title">Format &amp; Edition Details</h3>
        <div class="trn-config-grid">
          <label class="trn-field">
            <span>Tournament Name</span>
            <input type="text" data-el="draft-name" value="${this.draftName.replace(/"/g, '&quot;')}" maxlength="48" />
          </label>
          <label class="trn-field">
            <span>Edition Label</span>
            <input type="text" data-el="draft-edition" value="${this.draftEdition.replace(/"/g, '&quot;')}" maxlength="24" />
          </label>
        </div>
        <div class="trn-field" style="margin-top:12px">
          <span>Select Match Format (strictly T20, ODI, or Test)</span>
          <div class="trn-format-cards">
            ${([
              { id: 'T20', label: 'T20 International', desc: '20 overs per innings · Fast-paced white ball cricket' },
              { id: 'ODI', label: 'One Day International', desc: '50 overs per innings · Classic championship format' },
              { id: 'TEST', label: 'Test Championship', desc: '90 overs session · Classic red-ball format' },
            ] as const)
              .map(
                (f) => `<button type="button" class="trn-format-card ${this.draftFormat === f.id ? 'is-active' : ''}" data-fmt="${f.id}">
                  <strong>${f.label}</strong>
                  <span>${f.desc}</span>
                </button>`,
              )
              .join('')}
          </div>
        </div>`;
    } else if (this.wizardStep === 3) {
      const preset = TOURNAMENT_PRESETS.find((x) => x.id === this.draftType)!;
      stepContent = `
        <h3 class="trn-sec-title">Select Participating Teams (${this.draftTeams.length} selected · min ${this.draftType === 'custom' ? 2 : preset.minTeams})</h3>
        <div class="trn-team-select-grid">
          ${INTERNATIONAL_TEAMS.map((t) => {
            const active = this.draftTeams.includes(t.id);
            const kit = getTeamKitPalette(t.id, this.draftFormat);
            return `<button type="button" class="trn-team-pick ${active ? 'is-active' : ''}" data-team="${t.id}">
              <img src="${getTeamFlagDataUrl(t.id)}" class="trn-flag" alt="" />
              <div class="trn-team-pick-meta">
                <strong>${t.name}</strong>
                <span>${t.shortCode}</span>
              </div>
              <span class="trn-color-dot" style="background:${kit.primary};border-color:${kit.accent}"></span>
            </button>`;
          }).join('')}
        </div>`;
    } else if (this.wizardStep === 4) {
      this.syncDefaultGroups();
      const usesGroups =
        (this.draftStructure === 'groups' || this.draftStructure === 'group_knockout') &&
        this.draftTeams.length >= 4;
      stepContent = `
        <h3 class="trn-sec-title">Competition Structure &amp; Knockout Rules</h3>
        <div class="trn-pill-row" style="margin-bottom:14px">
          ${([
            ['round_robin', 'Round-Robin'],
            ['double_round_robin', 'Double Round-Robin'],
            ['group_knockout', 'Group Stage + Knockout'],
            ['groups', 'Groups (2 Pools)'],
            ['knockout', 'Direct Knockout'],
          ] as [TournamentStructure, string][])
            .map(
              ([id, lbl]) =>
                `<button type="button" class="trn-pill ${this.draftStructure === id ? 'is-active' : ''}" data-struct="${id}">${lbl}</button>`,
            )
            .join('')}
        </div>
        <div class="trn-toggle-row">
          <label class="trn-check"><input type="checkbox" data-el="chk-qf" ${this.draftIncludeQuarters ? 'checked' : ''} ${this.draftTeams.length < 8 ? 'disabled' : ''}/> Include Quarter-Finals (8+ teams)</label>
          <label class="trn-check"><input type="checkbox" data-el="chk-sf" ${this.draftIncludeSemis ? 'checked' : ''} ${this.draftTeams.length < 4 ? 'disabled' : ''}/> Include Semi-Finals (4+ teams)</label>
          <label class="trn-check"><input type="checkbox" data-el="chk-3rd" ${this.draftIncludeThirdPlace ? 'checked' : ''} ${!this.draftIncludeSemis || this.draftTeams.length < 4 ? 'disabled' : ''}/> Include 3rd-Place Playoff</label>
        </div>
        ${
          usesGroups
            ? `<h3 class="trn-sec-title">Manual Group Assignment (Click to toggle Group A / B)</h3>
               <div class="trn-group-assign">
                 <div class="trn-group-box">
                   <h4>Group A (${this.draftTeams.filter((t) => this.draftGroups[t] === 'A').length})</h4>
                   <div class="trn-team-chips">
                     ${this.draftTeams
                       .filter((t) => this.draftGroups[t] === 'A')
                       .map(
                         (t) => `<button type="button" class="trn-team-chip is-active" data-move-grp="${t}">
                           <img src="${getTeamFlagDataUrl(t)}" alt="" /><span>${t} → B</span>
                         </button>`,
                       )
                       .join('')}
                   </div>
                 </div>
                 <div class="trn-group-box">
                   <h4>Group B (${this.draftTeams.filter((t) => this.draftGroups[t] === 'B').length})</h4>
                   <div class="trn-team-chips">
                     ${this.draftTeams
                       .filter((t) => this.draftGroups[t] === 'B')
                       .map(
                         (t) => `<button type="button" class="trn-team-chip is-gold" data-move-grp="${t}">
                           <img src="${getTeamFlagDataUrl(t)}" alt="" /><span>${t} → A</span>
                         </button>`,
                       )
                       .join('')}
                   </div>
                 </div>
               </div>`
            : ''
        }`;
    } else if (this.wizardStep === 5) {
      stepContent = `
        <h3 class="trn-sec-title">Choose Primary Stadium &amp; Final Venue</h3>
        <div class="trn-venue-grid">
          ${TOURNAMENT_VENUES.map(
            (v) => `<button type="button" class="trn-venue-card ${this.draftStadiumId === v.id ? 'is-active' : ''}" data-venue="${v.id}">
              <img src="${getTeamFlagDataUrl(v.country)}" class="trn-flag-sm" alt="" />
              <div>
                <strong>${v.name}</strong>
                <span>${v.city} · ${v.country}</span>
              </div>
            </button>`,
          ).join('')}
        </div>`;
    } else {
      const venue = getVenueName(this.draftStadiumId);
      const preset = TOURNAMENT_PRESETS.find((p) => p.id === this.draftType)!;
      stepContent = `
        <h3 class="trn-sec-title">Confirm Tournament Settings</h3>
        <div class="trn-confirm-card">
          <div class="trn-confirm-hero">
            ${getTournamentLogoSvg(preset.id, preset.accentColor)}
            <div>
              <h3>${this.draftName}</h3>
              <span>${this.draftEdition} · ${this.draftFormat} · ${this.draftStructure.replace(/_/g, ' ').toUpperCase()}</span>
            </div>
          </div>
          <div class="trn-confirm-grid">
            <div><small>Participating Teams</small><strong>${this.draftTeams.length} Nations</strong></div>
            <div><small>Primary / Final Venue</small><strong>${venue}</strong></div>
            <div><small>Quarter-Finals</small><strong>${this.draftIncludeQuarters && this.draftTeams.length >= 8 ? 'Enabled' : 'No'}</strong></div>
            <div><small>Semi-Finals &amp; 3rd Place</small><strong>${this.draftIncludeSemis && this.draftTeams.length >= 4 ? `SF${this.draftIncludeThirdPlace ? ' + 3rd Place' : ''}` : 'Direct Final'}</strong></div>
          </div>
          <div class="trn-team-chips" style="margin-top:12px">
            ${this.draftTeams
              .map((t) => `<span class="trn-team-chip is-active"><img src="${getTeamFlagDataUrl(t)}" alt="" /><span>${t}</span></span>`)
              .join('')}
          </div>
        </div>`;
    }

    this.bodyEl.innerHTML = `${stepperHtml}${stepContent}${this.draftError ? `<div class="trn-err">${this.draftError}</div>` : ''}`;

    this.footerEl.innerHTML = `
      <div class="trn-foot-actions">
        ${this.wizardStep > 1 ? `<button type="button" class="trn-btn-ghost" data-el="wiz-back">← Back</button>` : `<span class="trn-foot-note">All standings, NRR, stats &amp; awards come strictly from real match results.</span>`}
      </div>
      <div class="trn-foot-actions">
        ${
          this.wizardStep < 6
            ? `<button type="button" class="trn-btn-emerald" data-el="wiz-next">Next Step →</button>`
            : `<button type="button" class="trn-btn-gold" data-el="create-start">Create Tournament &amp; Generate Fixtures →</button>`
        }
      </div>
    `;

    // Bind wizard handlers
    this.bodyEl.querySelectorAll<HTMLButtonElement>('[data-resume-id]').forEach((b) => {
      b.addEventListener('click', () => {
        const s = tournamentEngine.switchToTournament(b.dataset.resumeId!);
        if (s) {
          this.squadViewTeamId = s.teams[0] ?? 'IND';
          this.subView = s.stage === 'completed' ? 'champion' : 'hub';
          this.render();
        }
      });
    });
    this.bodyEl.querySelectorAll<HTMLButtonElement>('[data-del-ask]').forEach((b) => {
      b.addEventListener('click', () => {
        this.confirmDeleteId = b.dataset.delAsk!;
        this.render();
      });
    });
    this.bodyEl.querySelector('[data-del-cancel]')?.addEventListener('click', () => {
      this.confirmDeleteId = null;
      this.render();
    });
    this.bodyEl.querySelectorAll<HTMLButtonElement>('[data-del-confirm]').forEach((b) => {
      b.addEventListener('click', () => {
        const id = b.dataset.delConfirm!;
        this.confirmDeleteId = null;
        void tournamentEngine.deleteSavedTournament(id).then(() => this.render());
      });
    });

    this.bodyEl.querySelectorAll<HTMLButtonElement>('[data-step]').forEach((b) => {
      b.addEventListener('click', () => {
        this.wizardStep = Number(b.dataset.step);
        this.draftError = '';
        this.render();
      });
    });

    this.bodyEl.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((b) => {
      b.addEventListener('click', () => {
        const p = TOURNAMENT_PRESETS.find((x) => x.id === b.dataset.preset);
        if (!p) return;
        this.draftType = p.id;
        this.draftName = p.name;
        this.draftFormat = p.defaultFormat;
        this.draftStructure = p.defaultStructure;
        this.draftTeams = [...p.defaultTeams];
        this.draftGroups = {};
        this.syncDefaultGroups();
        this.draftIncludeSemis = p.id !== 'asia_cup' && p.id !== 'tri_series';
        this.draftIncludeQuarters = false;
        this.draftError = '';
        this.render();
      });
    });

    this.bodyEl.querySelector('[data-el="draft-name"]')?.addEventListener('input', (e) => {
      this.draftName = (e.currentTarget as HTMLInputElement).value;
    });
    this.bodyEl.querySelector('[data-el="draft-edition"]')?.addEventListener('input', (e) => {
      this.draftEdition = (e.currentTarget as HTMLInputElement).value;
    });
    this.bodyEl.querySelectorAll<HTMLButtonElement>('[data-fmt]').forEach((b) => {
      b.addEventListener('click', () => {
        this.draftFormat = b.dataset.fmt as MatchFormat;
        this.render();
      });
    });
    this.bodyEl.querySelectorAll<HTMLButtonElement>('[data-team]').forEach((b) => {
      b.addEventListener('click', () => {
        const id = b.dataset.team!;
        if (this.draftTeams.includes(id)) this.draftTeams = this.draftTeams.filter((t) => t !== id);
        else this.draftTeams.push(id);
        this.syncDefaultGroups();
        this.draftError = '';
        this.render();
      });
    });
    this.bodyEl.querySelectorAll<HTMLButtonElement>('[data-struct]').forEach((b) => {
      b.addEventListener('click', () => {
        this.draftStructure = b.dataset.struct as TournamentStructure;
        this.render();
      });
    });
    this.bodyEl.querySelector('[data-el="chk-qf"]')?.addEventListener('change', (e) => {
      this.draftIncludeQuarters = (e.currentTarget as HTMLInputElement).checked;
      this.render();
    });
    this.bodyEl.querySelector('[data-el="chk-sf"]')?.addEventListener('change', (e) => {
      this.draftIncludeSemis = (e.currentTarget as HTMLInputElement).checked;
      if (!this.draftIncludeSemis) this.draftIncludeThirdPlace = false;
      this.render();
    });
    this.bodyEl.querySelector('[data-el="chk-3rd"]')?.addEventListener('change', (e) => {
      this.draftIncludeThirdPlace = (e.currentTarget as HTMLInputElement).checked;
      this.render();
    });
    this.bodyEl.querySelectorAll<HTMLButtonElement>('[data-move-grp]').forEach((b) => {
      b.addEventListener('click', () => {
        const id = b.dataset.moveGrp!;
        this.draftGroups[id] = this.draftGroups[id] === 'A' ? 'B' : 'A';
        this.render();
      });
    });
    this.bodyEl.querySelectorAll<HTMLButtonElement>('[data-venue]').forEach((b) => {
      b.addEventListener('click', () => {
        this.draftStadiumId = b.dataset.venue!;
        this.render();
      });
    });

    this.footerEl.querySelector('[data-el="wiz-back"]')?.addEventListener('click', () => {
      this.wizardStep = Math.max(1, this.wizardStep - 1);
      this.draftError = '';
      this.render();
    });
    this.footerEl.querySelector('[data-el="wiz-next"]')?.addEventListener('click', () => {
      const preset = TOURNAMENT_PRESETS.find((x) => x.id === this.draftType)!;
      const minT = this.draftType === 'custom' ? 2 : preset.minTeams;
      if (this.wizardStep === 3 && this.draftTeams.length < minT) {
        this.draftError = `Please select at least ${minT} teams to continue.`;
        this.render();
        return;
      }
      this.wizardStep = Math.min(6, this.wizardStep + 1);
      this.draftError = '';
      this.render();
    });
    this.footerEl.querySelector('[data-el="create-start"]')?.addEventListener('click', () => {
      try {
        const created = tournamentEngine.createTournament({
          type: this.draftType,
          name: this.draftName,
          edition: this.draftEdition,
          format: this.draftFormat,
          structure: this.draftStructure,
          teams: this.draftTeams,
          groupAssignments: this.draftGroups,
          stadiumId: this.draftStadiumId,
          includeQuarters: this.draftIncludeQuarters,
          includeSemis: this.draftIncludeSemis,
          includeThirdPlace: this.draftIncludeThirdPlace,
        });
        this.squadViewTeamId = created.teams[0] ?? 'IND';
        this.hubTab = 'dashboard';
        this.subView = 'hub';
        this.render();
      } catch (err) {
        this.draftError = err instanceof Error ? err.message : 'Unable to create tournament.';
        this.render();
      }
    });
  }

  // ── TOURNAMENT HUB ────────────────────────────────────────────────────────
  private renderHubView(state: NonNullable<ReturnType<typeof tournamentEngine.getState>>): void {
    const completed = state.fixtures.filter(
      (f) => f.status === 'completed' || f.status === 'no_result' || f.status === 'abandoned',
    ).length;
    const total = state.fixtures.length;
    const stageLabels: Record<typeof state.stage, string> = {
      group: 'GROUP / LEAGUE STAGE',
      quarter_final: 'QUARTER-FINALS',
      semi_final: 'SEMI-FINALS',
      third_place: '3RD-PLACE PLAYOFF',
      final: 'GRAND FINAL',
      completed: 'CHAMPION CROWNED',
    };

    this.titleEl.textContent = state.name.toUpperCase();
    this.subEl.textContent = `${stageLabels[state.stage]} · ${state.edition} · ${state.format} · ${completed}/${total} Matches`;

    let panelHtml = '';
    switch (this.hubTab) {
      case 'dashboard': panelHtml = this.buildDashboardHtml(state, completed, total); break;
      case 'schedule': panelHtml = this.buildScheduleHtml(state.fixtures); break;
      case 'points': panelHtml = this.buildPointsHtml(state); break;
      case 'bracket': panelHtml = this.buildBracketHtml(state.fixtures); break;
      case 'stats': panelHtml = this.buildStatsHtml(); break;
      case 'awards': panelHtml = this.buildAwardsHtml(); break;
      case 'squads': panelHtml = this.buildSquadsOrderHtml(state.teams, state.format); break;
      case 'history': panelHtml = this.buildHistoryHtml(); break;
    }

    const tabs: Array<[HubTab, string]> = [
      ['dashboard', 'Dashboard'],
      ['schedule', 'Fixtures'],
      ['points', 'Points Table'],
      ['bracket', 'Bracket'],
      ['stats', 'Statistics'],
      ['awards', 'Awards'],
      ['squads', 'Squads'],
      ['history', 'History'],
    ];

    this.bodyEl.innerHTML = `
      <nav class="trn-tabs">
        ${tabs.map(([id, lbl]) => `<button type="button" class="trn-tab ${this.hubTab === id ? 'is-active' : ''}" data-htab="${id}">${lbl}</button>`).join('')}
      </nav>
      <div class="trn-tab-panel">${panelHtml}</div>
    `;

    this.footerEl.innerHTML = `
      <div class="trn-foot-actions">
        <button type="button" class="trn-btn-ghost" data-el="new-trn">+ New / Saved</button>
      </div>
      <div class="trn-foot-actions">
        ${
          state.stage === 'completed'
            ? `<button type="button" class="trn-btn-gold" data-el="view-trophy">🏆 Trophy Ceremony</button>`
            : `<button type="button" class="trn-btn-emerald" data-el="sim-next">Simulate Next Match</button>`
        }
      </div>
    `;

    this.bindHubListeners(state);
  }

  private bindHubListeners(state: NonNullable<ReturnType<typeof tournamentEngine.getState>>): void {
    this.bodyEl.querySelectorAll<HTMLButtonElement>('[data-htab]').forEach((b) => {
      b.addEventListener('click', () => {
        this.hubTab = b.dataset.htab as HubTab;
        this.render();
      });
    });
    this.bodyEl.querySelectorAll<HTMLButtonElement>('[data-stab]').forEach((b) => {
      b.addEventListener('click', () => {
        this.statsSubTab = b.dataset.stab as StatsSubTab;
        this.render();
      });
    });
    this.bodyEl.querySelectorAll<HTMLButtonElement>('[data-preview]').forEach((b) => {
      b.addEventListener('click', () => {
        this.selectedFixtureId = b.dataset.preview!;
        this.subView = 'preview';
        this.render();
      });
    });
    this.bodyEl.querySelectorAll<HTMLButtonElement>('[data-sim]').forEach((b) => {
      b.addEventListener('click', () => this.runSim(b.dataset.sim!));
    });
    this.bodyEl.querySelectorAll<HTMLButtonElement>('[data-nr]').forEach((b) => {
      b.addEventListener('click', () => {
        tournamentEngine.markFixtureNoResult(b.dataset.nr!, 'no_result');
        this.render();
      });
    });
    this.bodyEl.querySelectorAll<HTMLSelectElement>('[data-fx-venue]').forEach((sel) => {
      sel.addEventListener('change', () => {
        tournamentEngine.setFixtureVenue(sel.dataset.fxVenue!, sel.value);
      });
    });
    this.bodyEl.querySelectorAll<HTMLButtonElement>('[data-result]').forEach((b) => {
      b.addEventListener('click', () => {
        this.selectedFixtureId = b.dataset.result!;
        this.subView = 'result';
        this.render();
      });
    });
    this.bodyEl.querySelectorAll<HTMLButtonElement>('[data-sqteam]').forEach((b) => {
      b.addEventListener('click', () => {
        this.squadViewTeamId = b.dataset.sqteam!;
        this.render();
      });
    });
    this.bodyEl.querySelectorAll<HTMLButtonElement>('[data-move-up]').forEach((b) => {
      b.addEventListener('click', () => {
        const idx = Number(b.dataset.moveUp);
        squadManager.movePlayerInOrder(this.squadViewTeamId, idx, idx - 1);
        this.render();
      });
    });
    this.bodyEl.querySelectorAll<HTMLButtonElement>('[data-move-dn]').forEach((b) => {
      b.addEventListener('click', () => {
        const idx = Number(b.dataset.moveDn);
        squadManager.movePlayerInOrder(this.squadViewTeamId, idx, idx + 1);
        this.render();
      });
    });
    this.bodyEl.querySelectorAll<HTMLButtonElement>('[data-set-vc]').forEach((b) => {
      b.addEventListener('click', () => {
        squadManager.setViceCaptain(this.squadViewTeamId, b.dataset.setVc!);
        this.render();
      });
    });
    this.bodyEl.querySelectorAll<HTMLButtonElement>('[data-hist-view]').forEach((b) => {
      b.addEventListener('click', () => {
        this.selectedHistoryId = b.dataset.histView!;
        this.subView = 'history_detail';
        this.render();
      });
    });
    this.bodyEl.querySelectorAll<HTMLButtonElement>('[data-hist-del]').forEach((b) => {
      b.addEventListener('click', () => {
        void tournamentEngine.deleteHistoryEntry(b.dataset.histDel!).then(() => this.render());
      });
    });
    this.bodyEl.querySelector('[data-el="open-full-squads"]')?.addEventListener('click', () => {
      this.close();
      this.handlers.onOpenTeamsModal();
    });
    this.footerEl.querySelector('[data-el="new-trn"]')?.addEventListener('click', () => {
      this.wizardStep = 1;
      this.subView = 'create';
      this.render();
    });
    this.footerEl.querySelector('[data-el="view-trophy"]')?.addEventListener('click', () => {
      this.subView = 'champion';
      this.render();
    });
    this.footerEl.querySelector('[data-el="sim-next"]')?.addEventListener('click', () => {
      const nextFix = state.fixtures.find(
        (f) => f.status !== 'completed' && f.status !== 'no_result' && f.status !== 'abandoned' && f.teamA && f.teamB,
      );
      if (nextFix) this.runSim(nextFix.id);
    });
  }

  private runSim(fixtureId: string): void {
    tournamentEngine.simulateFixture(fixtureId);
    this.selectedFixtureId = fixtureId;
    const next = tournamentEngine.getState();
    if (next?.stage === 'completed') {
      this.subView = 'champion';
      this.handlers.onCelebrateChampion();
    } else {
      this.subView = 'result';
    }
    this.render();
  }

  private buildDashboardHtml(
    state: NonNullable<ReturnType<typeof tournamentEngine.getState>>,
    completed: number,
    total: number,
  ): string {
    const pct = total > 0 ? Math.round((completed / total) * 100) : 0;
    const preset = TOURNAMENT_PRESETS.find((p) => p.id === state.type) ?? TOURNAMENT_PRESETS[0];
    const nextFx = state.fixtures.find(
      (f) => f.status !== 'completed' && f.status !== 'no_result' && f.status !== 'abandoned' && f.teamA && f.teamB,
    );
    const stats = tournamentEngine.getStatistics();
    const topRun = [...stats].sort((a, b) => b.runs - a.runs)[0];
    const topWkt = [...stats].filter((s) => s.wickets > 0).sort((a, b) => b.wickets - a.wickets)[0];

    return `
      <div class="trn-dash-banner">
        ${getTournamentLogoSvg(preset.id, preset.accentColor)}
        <div class="trn-dash-info">
          <h3>${state.name} <span>${state.edition}</span></h3>
          <p>${state.teams.length} Nations · ${state.format} · ${getVenueName(state.stadiumId)}</p>
          <div class="trn-progress"><div class="trn-progress-fill" style="width:${pct}%"></div></div>
          <small>${completed} of ${total} matches completed (${pct}%)</small>
        </div>
      </div>

      <div class="trn-dash-grid">
        <div class="trn-dash-card">
          <h4>Next Match</h4>
          ${
            nextFx
              ? `<div class="trn-fx-teams" style="margin:8px 0">
                   <img src="${getTeamFlagDataUrl(nextFx.teamA!)}" class="trn-flag" alt="" />
                   <strong>${getTeamMeta(nextFx.teamA!).shortCode}</strong>
                   <span class="trn-vs">vs</span>
                   <strong>${getTeamMeta(nextFx.teamB!).shortCode}</strong>
                   <img src="${getTeamFlagDataUrl(nextFx.teamB!)}" class="trn-flag" alt="" />
                 </div>
                 <small>${nextFx.stageLabel} · ${getVenueName(nextFx.stadiumId)}</small>
                 <div class="trn-fx-actions" style="margin-top:10px">
                   <button type="button" class="trn-btn-emerald" data-preview="${nextFx.id}">Play / Toss</button>
                   <button type="button" class="trn-btn-ghost" data-sim="${nextFx.id}">Simulate</button>
                 </div>`
              : `<p class="trn-muted-copy">${state.championTeamId ? `Champion: ${getTeamMeta(state.championTeamId).name}` : 'All scheduled matches complete.'}</p>`
          }
        </div>
        <div class="trn-dash-card">
          <h4>Orange Cap (Most Runs)</h4>
          ${topRun ? `<div class="trn-leader-val">${topRun.runs} <span>runs</span></div><strong>${topRun.playerName}</strong><small>${getTeamMeta(topRun.teamId).name} · SR ${topRun.strikeRate}</small>` : `<p class="trn-muted-copy">Play or simulate a match to populate live leaders.</p>`}
        </div>
        <div class="trn-dash-card">
          <h4>Purple Cap (Most Wickets)</h4>
          ${topWkt ? `<div class="trn-leader-val">${topWkt.wickets} <span>wkts</span></div><strong>${topWkt.playerName}</strong><small>${getTeamMeta(topWkt.teamId).name} · Econ ${topWkt.economy}</small>` : `<p class="trn-muted-copy">Play or simulate a match to populate live leaders.</p>`}
        </div>
      </div>`;
  }

  private buildScheduleHtml(fixtures: TournamentFixture[]): string {
    return `<div class="trn-fixture-list">${fixtures
      .map((f) => {
        const aName = f.teamA ? getTeamMeta(f.teamA).shortCode : 'TBD';
        const bName = f.teamB ? getTeamMeta(f.teamB).shortCode : 'TBD';
        const ready = Boolean(f.teamA && f.teamB);
        const flagA = f.teamA ? `<img src="${getTeamFlagDataUrl(f.teamA)}" class="trn-flag" alt="" />` : '<span class="trn-flag-tbd">?</span>';
        const flagB = f.teamB ? `<img src="${getTeamFlagDataUrl(f.teamB)}" class="trn-flag" alt="" />` : '<span class="trn-flag-tbd">?</span>';
        const isDone = f.status === 'completed' || f.status === 'no_result' || f.status === 'abandoned';
        const venueSel = !isDone
          ? `<select class="trn-venue-mini" data-fx-venue="${f.id}">${TOURNAMENT_VENUES.map((v) => `<option value="${v.id}" ${v.id === f.stadiumId ? 'selected' : ''}>${v.name}</option>`).join('')}</select>`
          : '';
        const scoreHtml = f.result
          ? `<div class="trn-fx-score">${f.result.outcome === 'no_result' ? '' : `${f.result.teamAScore.runs}/${f.result.teamAScore.wickets} (${f.result.teamAScore.oversText}) vs ${f.result.teamBScore.runs}/${f.result.teamBScore.wickets} (${f.result.teamBScore.oversText}) · `}<em>${f.result.summaryText}</em></div>`
          : `<div class="trn-fx-venue">${getVenueName(f.stadiumId)} ${venueSel}</div>`;

        return `
        <div class="trn-fixture-row ${f.stage === 'final' ? 'is-final' : f.stage === 'semi_final' || f.stage === 'quarter_final' ? 'is-semi' : ''}">
          <div class="trn-fx-meta">
            <span class="trn-fx-num">M${f.matchNumber}</span>
            <span class="trn-fx-stage">${f.stageLabel}</span>
            <span class="trn-status-pill is-${f.status}">${f.status.replace('_', ' ')}</span>
          </div>
          <div class="trn-fx-match">
            <div class="trn-fx-teams">${flagA} <strong>${aName}</strong> <span class="trn-vs">vs</span> <strong>${bName}</strong> ${flagB}</div>
            ${scoreHtml}
          </div>
          <div class="trn-fx-actions">
            ${
              f.status === 'completed'
                ? `<button type="button" class="trn-btn-ghost" data-result="${f.id}">Result</button>`
                : f.status === 'no_result' || f.status === 'abandoned'
                  ? `<span class="trn-tbd-pill">NR · 1pt</span>`
                  : ready
                    ? `<button type="button" class="trn-btn-emerald" data-preview="${f.id}">Play / Toss</button>
                       <button type="button" class="trn-btn-ghost" data-sim="${f.id}">Sim</button>
                       ${f.stage === 'group' ? `<button type="button" class="trn-btn-ghost" title="Mark No Result" data-nr="${f.id}">NR</button>` : ''}`
                    : `<span class="trn-tbd-pill">Awaiting Qualifier</span>`
            }
          </div>
        </div>`;
      })
      .join('')}</div>`;
  }

  private buildPointsHtml(state: NonNullable<ReturnType<typeof tournamentEngine.getState>>): string {
    const usesGroups =
      (state.structure === 'groups' || state.structure === 'group_knockout') &&
      state.teams.length >= 4;
    const renderTable = (groupName: string | undefined, heading: string) => {
      const rows = tournamentEngine.getPointsTable(groupName);
      return `
        <div class="trn-table-wrap">
          <h3 class="trn-sec-title">${heading}</h3>
          <table class="trn-table">
            <thead>
              <tr><th>POS</th><th>TEAM</th><th>P</th><th>W</th><th>L</th><th>T</th><th>NR</th><th>PTS</th><th>NRR</th></tr>
            </thead>
            <tbody>
              ${rows
                .map(
                  (r, i) => `
                <tr class="${r.qualified ? 'is-qual' : ''}">
                  <td>${i + 1}${r.qualified ? ' <em class="trn-q">Q</em>' : ''}</td>
                  <td class="trn-td-team"><img src="${getTeamFlagDataUrl(r.teamId)}" class="trn-flag-sm" alt="" /> <strong>${getTeamMeta(r.teamId).name}</strong></td>
                  <td>${r.played}</td>
                  <td>${r.won}</td>
                  <td>${r.lost}</td>
                  <td>${r.tied}</td>
                  <td>${r.noResult}</td>
                  <td><strong>${r.points}</strong></td>
                  <td class="${r.nrr > 0 ? 'is-pos' : r.nrr < 0 ? 'is-neg' : ''}">${r.nrr >= 0 ? '+' : ''}${r.nrr.toFixed(3)}</td>
                </tr>`,
                )
                .join('')}
            </tbody>
          </table>
        </div>`;
    };
    if (usesGroups) return renderTable('A', 'Group A Standings') + renderTable('B', 'Group B Standings');
    return renderTable(undefined, 'Official League Standings');
  }

  private buildBracketHtml(fixtures: TournamentFixture[]): string {
    const qfs = fixtures.filter((f) => f.stage === 'quarter_final');
    const sfs = fixtures.filter((f) => f.stage === 'semi_final');
    const third = fixtures.find((f) => f.stage === 'third_place');
    const fin = fixtures.find((f) => f.stage === 'final');

    const slot = (f: TournamentFixture) => {
      const winner = f.result?.winnerId;
      const side = (id: TeamId | null, scoreText: string) => `
        <div class="trn-brk-team ${winner && id === winner ? 'is-win' : ''}">
          ${id ? `<img src="${getTeamFlagDataUrl(id)}" class="trn-flag-xs" alt="" /> <strong>${getTeamMeta(id).shortCode}</strong>` : `<span class="trn-brk-tbd">TBD</span>`}
          <span class="trn-brk-sc">${scoreText}</span>
        </div>`;
      return `
        <div class="trn-brk-match ${f.stage === 'final' ? 'is-final' : ''}">
          <div class="trn-brk-lbl">${f.stageLabel}</div>
          ${side(f.teamA, f.result ? `${f.result.teamAScore.runs}/${f.result.teamAScore.wickets}` : '')}
          ${side(f.teamB, f.result ? `${f.result.teamBScore.runs}/${f.result.teamBScore.wickets}` : '')}
        </div>`;
    };

    return `
      <div class="trn-bracket">
        ${qfs.length > 0 ? `<div class="trn-brk-col"><h4>Quarter-Finals</h4>${qfs.map(slot).join('')}</div>` : ''}
        ${sfs.length > 0 ? `<div class="trn-brk-col"><h4>Semi-Finals</h4>${sfs.map(slot).join('')}</div>` : ''}
        <div class="trn-brk-col">
          <h4>Grand Final</h4>
          ${fin ? slot(fin) : ''}
          ${third ? `<h4 style="margin-top:16px">3rd Place</h4>${slot(third)}` : ''}
        </div>
      </div>`;
  }

  private buildStatsHtml(): string {
    const stats = tournamentEngine.getStatistics();
    const rec = tournamentEngine.getRecords();
    if (stats.length === 0) {
      return `<div class="trn-empty">No completed match statistics yet. Play or simulate a match to populate real tournament dashboards.</div>`;
    }

    const subNav = `<div class="trn-pill-row" style="margin-bottom:12px">
      ${([
        ['batting', 'Batting'],
        ['bowling', 'Bowling'],
        ['fielding', 'Fielding'],
        ['records', 'Tournament Records'],
      ] as [StatsSubTab, string][])
        .map(([id, lbl]) => `<button type="button" class="trn-pill ${this.statsSubTab === id ? 'is-active' : ''}" data-stab="${id}">${lbl}</button>`)
        .join('')}
    </div>`;

    if (this.statsSubTab === 'batting') {
      const rows = [...stats].filter((s) => s.innings > 0).sort((a, b) => b.runs - a.runs);
      return `${subNav}<div class="trn-table-wrap"><table class="trn-table">
        <thead><tr><th>PLAYER</th><th>M</th><th>INN</th><th>RUNS</th><th>HS</th><th>AVG</th><th>SR</th><th>100s</th><th>50s</th><th>4s</th><th>6s</th></tr></thead>
        <tbody>${rows.slice(0, 30).map((s) => `<tr>
          <td class="trn-td-team"><img src="${getTeamFlagDataUrl(s.teamId)}" class="trn-flag-xs" alt="" /><strong>${s.playerName}</strong></td>
          <td>${s.matches}</td><td>${s.innings}</td><td><strong>${s.runs}</strong></td><td>${s.highScore}</td>
          <td>${s.battingAvg.toFixed(1)}</td><td>${s.strikeRate.toFixed(1)}</td><td>${s.hundreds}</td><td>${s.fifties}</td>
          <td>${s.fours}</td><td>${s.sixes}</td></tr>`).join('')}
        </tbody></table></div>`;
    }
    if (this.statsSubTab === 'bowling') {
      const rows = [...stats].filter((s) => s.ballsBowled > 0).sort((a, b) => b.wickets - a.wickets || a.economy - b.economy);
      return `${subNav}<div class="trn-table-wrap"><table class="trn-table">
        <thead><tr><th>BOWLER</th><th>M</th><th>OV</th><th>MDNS</th><th>RUNS</th><th>WKTS</th><th>AVG</th><th>ECON</th><th>SR</th><th>BEST</th></tr></thead>
        <tbody>${rows.slice(0, 30).map((s) => `<tr>
          <td class="trn-td-team"><img src="${getTeamFlagDataUrl(s.teamId)}" class="trn-flag-xs" alt="" /><strong>${s.playerName}</strong></td>
          <td>${s.matches}</td><td>${formatBallsAsOvers(s.ballsBowled)}</td><td>${s.maidens}</td><td>${s.runsConceded}</td>
          <td><strong>${s.wickets}</strong></td><td>${s.bowlingAvg.toFixed(1)}</td><td>${s.economy.toFixed(2)}</td>
          <td>${s.bowlingStrikeRate.toFixed(1)}</td><td>${s.bestBowlingWickets}/${s.bestBowlingRuns}</td></tr>`).join('')}
        </tbody></table></div>`;
    }
    if (this.statsSubTab === 'fielding') {
      const rows = [...stats].filter((s) => s.catches + s.runOuts + s.stumpings > 0).sort((a, b) => (b.catches + b.runOuts + b.stumpings) - (a.catches + a.runOuts + a.stumpings));
      return `${subNav}<div class="trn-table-wrap"><table class="trn-table">
        <thead><tr><th>FIELDER</th><th>M</th><th>CATCHES</th><th>RUN-OUTS</th><th>STUMPINGS</th><th>TOTAL</th></tr></thead>
        <tbody>${rows.slice(0, 30).map((s) => `<tr>
          <td class="trn-td-team"><img src="${getTeamFlagDataUrl(s.teamId)}" class="trn-flag-xs" alt="" /><strong>${s.playerName}</strong></td>
          <td>${s.matches}</td><td>${s.catches}</td><td>${s.runOuts}</td><td>${s.stumpings}</td>
          <td><strong>${s.catches + s.runOuts + s.stumpings}</strong></td></tr>`).join('')}
        </tbody></table></div>`;
    }

    const rCard = (lbl: string, val: string, sub: string) => `<div class="trn-stat-card"><h4>${lbl}</h4><div class="trn-rec-val">${val}</div><small class="trn-muted-copy">${sub}</small></div>`;
    return `${subNav}<div class="trn-stats-grid">
      ${rCard('Highest Team Total', rec.highestTeamTotal ? `${rec.highestTeamTotal.runs}/${rec.highestTeamTotal.wickets}` : '-', rec.highestTeamTotal ? `${getTeamMeta(rec.highestTeamTotal.teamId).name} vs ${getTeamMeta(rec.highestTeamTotal.oppId).shortCode}` : '')}
      ${rCard('Lowest Team Total', rec.lowestTeamTotal ? `${rec.lowestTeamTotal.runs}/${rec.lowestTeamTotal.wickets}` : '-', rec.lowestTeamTotal ? `${getTeamMeta(rec.lowestTeamTotal.teamId).name} vs ${getTeamMeta(rec.lowestTeamTotal.oppId).shortCode}` : '')}
      ${rCard('Highest Individual Score', rec.highestIndividualScore ? `${rec.highestIndividualScore.runs} runs` : '-', rec.highestIndividualScore ? `${rec.highestIndividualScore.playerName} (${getTeamMeta(rec.highestIndividualScore.teamId).shortCode})` : '')}
      ${rCard('Best Bowling Figures', rec.bestBowlingFigures ? `${rec.bestBowlingFigures.wickets}/${rec.bestBowlingFigures.runs}` : '-', rec.bestBowlingFigures ? `${rec.bestBowlingFigures.playerName} (${getTeamMeta(rec.bestBowlingFigures.teamId).shortCode})` : '')}
      ${rCard('Most Sixes', rec.mostSixes ? `${rec.mostSixes.count} × 6` : '-', rec.mostSixes ? rec.mostSixes.playerName : '')}
      ${rCard('Most Fours', rec.mostFours ? `${rec.mostFours.count} × 4` : '-', rec.mostFours ? rec.mostFours.playerName : '')}
      ${rCard('Highest Successful Chase', rec.highestSuccessfulChase ? `${rec.highestSuccessfulChase.runs}/${rec.highestSuccessfulChase.wickets}` : '-', rec.highestSuccessfulChase ? `${getTeamMeta(rec.highestSuccessfulChase.teamId).name} (target ${rec.highestSuccessfulChase.target})` : 'None yet')}
      ${rCard('Biggest Winning Margin', rec.biggestWinningMargin ? rec.biggestWinningMargin.marginText : '-', rec.biggestWinningMargin ? `${getTeamMeta(rec.biggestWinningMargin.winnerId).name} vs ${getTeamMeta(rec.biggestWinningMargin.oppId).shortCode}` : 'None yet')}
    </div>`;
  }

  private buildAwardsHtml(): string {
    const awards = tournamentEngine.getAwards();
    if (awards.length === 0) {
      return `<div class="trn-empty">Tournament awards are calculated transparently from completed matches. No matches completed yet.</div>`;
    }
    return `<div class="trn-stats-grid">${awards
      .map(
        (a) => `<div class="trn-award-card ${a.id === 'pott' ? 'is-gold' : ''}">
          <div class="trn-award-head"><span>${a.icon}</span><strong>${a.title}</strong></div>
          <div class="trn-award-player">
            ${a.teamId ? `<img src="${getTeamFlagDataUrl(a.teamId)}" class="trn-flag-sm" alt="" />` : ''}
            <strong>${a.playerName}</strong>
          </div>
          <div class="trn-award-metric">${a.metricValue}</div>
          <small>${a.criteria}</small>
        </div>`,
      )
      .join('')}</div>`;
  }

  private buildSquadsOrderHtml(teams: TeamId[], format: MatchFormat): string {
    const teamId = teams.includes(this.squadViewTeamId) ? this.squadViewTeamId : teams[0];
    this.squadViewTeamId = teamId;
    const squad = squadManager.ensureSquad(teamId);
    const xi = squadManager.getPlayingXI(teamId);

    const chips = teams
      .map(
        (t) => `<button type="button" class="trn-team-chip ${t === teamId ? 'is-active' : ''}" data-sqteam="${t}">
          <img src="${getTeamFlagDataUrl(t)}" alt="" /><span>${t}</span>
        </button>`,
      )
      .join('');

    const rows = xi
      .map(
        (p, idx) => `
      <div class="trn-order-row">
        <span class="trn-order-num">${idx + 1}</span>
        <img src="${getPlayerPortraitDataUrl(p.fullName, teamId, p.jerseyNumber, format)}" class="trn-portrait" alt="" />
        <div class="trn-order-meta">
          <strong>${p.fullName} ${squad.captainId === p.id ? '<em class="trn-q">C</em>' : ''} ${squad.viceCaptainId === p.id ? '<em class="trn-vc">VC</em>' : ''} ${squad.wicketkeeperId === p.id ? '<em class="trn-wk">WK</em>' : ''}</strong>
          <span>${p.role} · #${p.jerseyNumber} · OVR ${p.overallRating} · ${p.battingStyle} · ${p.bowlingStyle}</span>
        </div>
        <div class="trn-order-btns">
          <button type="button" class="trn-mini" title="Make Vice-Captain" data-set-vc="${p.id}">VC</button>
          <button type="button" class="trn-mini" data-move-up="${idx}" ${idx === 0 ? 'disabled' : ''}>▲</button>
          <button type="button" class="trn-mini" data-move-dn="${idx}" ${idx === xi.length - 1 ? 'disabled' : ''}>▼</button>
        </div>
      </div>`,
      )
      .join('');

    return `
      <div class="trn-team-chips" style="margin-bottom:10px">${chips}</div>
      <div class="trn-order-head">
        <span>Playing XI, Captain (C), Vice-Captain (VC) &amp; Batting Order · <strong>${getTeamMeta(teamId).name}</strong></span>
        <button type="button" class="trn-btn-ghost" data-el="open-full-squads">Edit Full Squad / Subs →</button>
      </div>
      <div class="trn-order-list">${rows}</div>`;
  }

  private buildHistoryHtml(): string {
    const hist = tournamentEngine.getHistory();
    if (hist.length === 0) {
      return `<div class="trn-empty">No completed tournaments in history yet. Finish a Grand Final to archive its edition here!</div>`;
    }
    return `<div class="trn-fixture-list">${hist
      .map(
        (h) => `<div class="trn-fixture-row is-final">
          <div class="trn-fx-meta">
            <span class="trn-fx-fmt">${h.format}</span>
            <span class="trn-fx-stage">${h.edition}</span>
          </div>
          <div class="trn-fx-match">
            <div class="trn-fx-teams">
              <img src="${getTeamFlagDataUrl(h.championTeamId)}" class="trn-flag" alt="" />
              <strong>${h.name}</strong> · Champion: <em style="color:#fde047">${getTeamMeta(h.championTeamId).name}</em>
            </div>
            <div class="trn-fx-score">${h.finalSummary} · PotT: <strong>${h.playerOfTheTournamentName}</strong></div>
          </div>
          <div class="trn-fx-actions">
            <button type="button" class="trn-btn-emerald" data-hist-view="${h.id}">Inspect</button>
            <button type="button" class="trn-btn-ghost" data-hist-del="${h.id}">Delete</button>
          </div>
        </div>`,
      )
      .join('')}</div>`;
  }

  private renderHistoryDetail(h: TournamentHistoryEntry): void {
    this.titleEl.textContent = `${h.name.toUpperCase()} · ARCHIVE`;
    this.subEl.textContent = `${h.edition} · ${h.format} · Champion: ${getTeamMeta(h.championTeamId).name}`;
    this.bodyEl.innerHTML = `
      <div class="trn-result-card">
        <div class="trn-trophy-big">🏆</div>
        <h3 class="trn-champ-name">${getTeamMeta(h.championTeamId).name.toUpperCase()}</h3>
        <div class="trn-result-banner">${h.finalSummary}</div>
        <div class="trn-res-highlights">
          <span>Runner-up: <strong>${h.runnerUpTeamId ? getTeamMeta(h.runnerUpTeamId).name : 'N/A'}</strong></span>
          <span>Player of the Tournament: <strong>${h.playerOfTheTournamentName}</strong></span>
          <span>Teams: <strong>${h.teams.join(', ')}</strong></span>
        </div>
      </div>`;
    this.footerEl.innerHTML = `<button type="button" class="trn-btn-ghost" data-el="back-hist">← Back to History</button>`;
    this.footerEl.querySelector('[data-el="back-hist"]')?.addEventListener('click', () => {
      this.hubTab = 'history';
      this.subView = 'hub';
      this.render();
    });
  }

  // ── MATCH PREVIEW & INTERACTIVE TOSS ──────────────────────────────────────
  private renderMatchPreview(f: TournamentFixture, tournamentName: string): void {
    const teamA = f.teamA!;
    const teamB = f.teamB!;
    const metaA = getTeamMeta(teamA);
    const metaB = getTeamMeta(teamB);
    const kitA = getTeamKitPalette(teamA, f.format);
    const kitB = getTeamKitPalette(teamB, f.format);
    const sqA = squadManager.ensureSquad(teamA);
    const sqB = squadManager.ensureSquad(teamB);
    const xiA = squadManager.getPlayingXI(teamA);
    const xiB = squadManager.getPlayingXI(teamB);

    this.titleEl.textContent = `${f.stageLabel.toUpperCase()} · ${tournamentName.toUpperCase()}`;
    this.subEl.textContent = `${getVenueName(f.stadiumId)} · ${f.format}`;

    const tossHtml = f.tossWinner
      ? `<div class="trn-toss-done">
           <div class="trn-toss-result">🪙 <strong>${getTeamMeta(f.tossWinner).name}</strong> won the toss and elected to <strong>${f.tossDecision?.toUpperCase()} FIRST</strong></div>
           <div class="trn-pill-row" style="justify-content:center;margin-top:8px">
             <button type="button" class="trn-pill ${f.tossDecision === 'bat' ? 'is-active' : ''}" data-toss-pick="bat">Bat First</button>
             <button type="button" class="trn-pill ${f.tossDecision === 'bowl' ? 'is-active' : ''}" data-toss-pick="bowl">Bowl First</button>
           </div>
         </div>`
      : `<button type="button" class="trn-btn-gold" data-el="flip-toss">🪙 Flip Toss Coin</button>`;

    const batFirst =
      f.tossWinner && f.tossDecision
        ? f.tossDecision === 'bat'
          ? f.tossWinner
          : f.tossWinner === teamA ? teamB : teamA
        : teamA;
    const bowlFirst = batFirst === teamA ? teamB : teamA;

    this.bodyEl.innerHTML = `
      <div class="trn-match-hero">
        <div class="trn-hero-side">
          <img src="${getTeamFlagDataUrl(teamA)}" class="trn-flag-xl" alt="" />
          <strong style="color:${kitA.accent}">${metaA.name}</strong>
        </div>
        <span class="trn-vs-xl">VS</span>
        <div class="trn-hero-side">
          <img src="${getTeamFlagDataUrl(teamB)}" class="trn-flag-xl" alt="" />
          <strong style="color:${kitB.accent}">${metaB.name}</strong>
        </div>
      </div>

      <div class="trn-toss-box">${tossHtml}</div>

      <h3 class="trn-sec-title">Playing XI Announcement</h3>
      <div class="trn-xi-two">
        <div>
          <h4>${metaA.name} XI</h4>
          ${xiA.map((p, i) => `<div class="trn-xi-mini"><span>${i + 1}. ${p.fullName} ${sqA.captainId === p.id ? '<em class="trn-q">C</em>' : ''} ${sqA.viceCaptainId === p.id ? '<em class="trn-vc">VC</em>' : ''} ${sqA.wicketkeeperId === p.id ? '<em class="trn-wk">WK</em>' : ''}</span><small>${p.role}</small></div>`).join('')}
        </div>
        <div>
          <h4>${metaB.name} XI</h4>
          ${xiB.map((p, i) => `<div class="trn-xi-mini"><span>${i + 1}. ${p.fullName} ${sqB.captainId === p.id ? '<em class="trn-q">C</em>' : ''} ${sqB.viceCaptainId === p.id ? '<em class="trn-vc">VC</em>' : ''} ${sqB.wicketkeeperId === p.id ? '<em class="trn-wk">WK</em>' : ''}</span><small>${p.role}</small></div>`).join('')}
        </div>
      </div>`;

    this.footerEl.innerHTML = `
      <button type="button" class="trn-btn-ghost" data-el="back-hub">← Back to Hub</button>
      <div class="trn-foot-actions">
        <button type="button" class="trn-btn-ghost" data-el="sim-this">Simulate Match</button>
        <button type="button" class="trn-btn-emerald" data-el="play-3d">Play Live in 3D →</button>
      </div>`;

    this.bodyEl.querySelector('[data-el="flip-toss"]')?.addEventListener('click', () => {
      tournamentEngine.performToss(f.id);
      this.render();
    });
    this.bodyEl.querySelectorAll<HTMLButtonElement>('[data-toss-pick]').forEach((b) => {
      b.addEventListener('click', () => {
        tournamentEngine.setTossDecision(f.id, b.dataset.tossPick as 'bat' | 'bowl');
        this.render();
      });
    });
    this.footerEl.querySelector('[data-el="back-hub"]')?.addEventListener('click', () => {
      this.subView = 'hub';
      this.render();
    });
    this.footerEl.querySelector('[data-el="sim-this"]')?.addEventListener('click', () => this.runSim(f.id));
    this.footerEl.querySelector('[data-el="play-3d"]')?.addEventListener('click', () => {
      if (!f.tossWinner) tournamentEngine.performToss(f.id);
      tournamentEngine.setActiveFixture(f.id);
      this.close();
      this.handlers.onLaunchLiveMatch(f, batFirst, bowlFirst);
    });
  }

  // ── MATCH RESULT ──────────────────────────────────────────────────────────
  private renderMatchResult(f: TournamentFixture, tournamentName: string): void {
    const res = f.result!;
    const metaA = getTeamMeta(f.teamA!);
    const metaB = getTeamMeta(f.teamB!);
    const topBat = [...res.playerStats].sort((a, b) => b.runs - a.runs)[0];
    const topBowl = [...res.playerStats].filter((p) => p.wickets > 0).sort((a, b) => b.wickets - a.wickets || a.runsConceded - b.runsConceded)[0];

    this.titleEl.textContent = `MATCH RESULT · ${f.stageLabel.toUpperCase()}`;
    this.subEl.textContent = `${tournamentName} · ${getVenueName(f.stadiumId)}`;

    this.bodyEl.innerHTML = `
      <div class="trn-result-card">
        <div class="trn-result-teams">
          <div>
            <img src="${getTeamFlagDataUrl(f.teamA!)}" class="trn-flag-lg" alt="" />
            <strong>${metaA.shortCode}</strong>
            <span class="trn-big-score">${res.teamAScore.runs}/${res.teamAScore.wickets} <small>(${res.teamAScore.oversText})</small></span>
          </div>
          <span class="trn-vs">VS</span>
          <div>
            <img src="${getTeamFlagDataUrl(f.teamB!)}" class="trn-flag-lg" alt="" />
            <strong>${metaB.shortCode}</strong>
            <span class="trn-big-score">${res.teamBScore.runs}/${res.teamBScore.wickets} <small>(${res.teamBScore.oversText})</small></span>
          </div>
        </div>
        <div class="trn-result-banner">${res.summaryText}</div>
        <div class="trn-potm-card">
          <span class="trn-trophy-mini">⭐ PLAYER OF THE MATCH</span>
          <strong>${res.playerOfTheMatchName}</strong>
        </div>
        <div class="trn-res-highlights">
          ${topBat ? `<span>Top Batter: <strong>${topBat.playerName}</strong> (${topBat.runs} off ${topBat.ballsFaced})</span>` : ''}
          ${topBowl ? `<span>Top Bowler: <strong>${topBowl.playerName}</strong> (${topBowl.wickets}/${topBowl.runsConceded} in ${formatBallsAsOvers(topBowl.ballsBowled)})</span>` : ''}
        </div>
      </div>`;

    this.footerEl.innerHTML = `
      <button type="button" class="trn-btn-ghost" data-el="to-points">View Points Table</button>
      <button type="button" class="trn-btn-emerald" data-el="to-hub">Continue Tournament →</button>`;

    this.footerEl.querySelector('[data-el="to-points"]')?.addEventListener('click', () => {
      this.hubTab = 'points';
      this.subView = 'hub';
      this.render();
    });
    this.footerEl.querySelector('[data-el="to-hub"]')?.addEventListener('click', () => {
      this.hubTab = 'schedule';
      this.subView = 'hub';
      this.render();
    });
  }

  // ── GRAND FINAL & 3D THREE.JS TROPHY CELEBRATION ──────────────────────────
  private renderChampionView(state: NonNullable<ReturnType<typeof tournamentEngine.getState>>): void {
    const champ = getTeamMeta(state.championTeamId!);
    const fin = state.fixtures.find((f) => f.stage === 'final');
    const stats = tournamentEngine.getStatistics();
    const topRun = [...stats].sort((a, b) => b.runs - a.runs)[0];
    const topWkt = [...stats].sort((a, b) => b.wickets - a.wickets)[0];

    this.titleEl.textContent = `CHAMPIONS · ${state.name.toUpperCase()}`;
    this.subEl.textContent = `${state.edition} · ${state.format} International Championship Complete`;

    this.bodyEl.innerHTML = `
      <div class="trn-champion-stage">
        <div class="trn-trophy-3d" data-el="trophy-canvas"></div>
        <img src="${getTeamFlagDataUrl(champ.id)}" class="trn-flag-xl" alt="" />
        <h3 class="trn-champ-name">${champ.name.toUpperCase()}</h3>
        <span class="trn-champ-tag">TOURNAMENT CHAMPIONS</span>
        ${fin?.result ? `<div class="trn-result-banner">${fin.result.summaryText}</div>` : ''}

        <div class="trn-potm-row">
          ${
            fin?.result?.playerOfTheMatchName
              ? `<div class="trn-potm-card">
                   <span class="trn-trophy-mini">⭐ FINAL PLAYER OF THE MATCH</span>
                   <strong>${fin.result.playerOfTheMatchName}</strong>
                 </div>`
              : ''
          }
          <div class="trn-potm-card trn-potm-card--gold">
            <span class="trn-trophy-mini">🏅 PLAYER OF THE TOURNAMENT</span>
            <strong>${state.playerOfTheTournamentName ?? 'TBD'}</strong>
          </div>
        </div>

        <div class="trn-res-highlights">
          ${topRun ? `<span>Most Runs: <strong>${topRun.playerName}</strong> (${topRun.runs})</span>` : ''}
          ${topWkt ? `<span>Most Wickets: <strong>${topWkt.playerName}</strong> (${topWkt.wickets})</span>` : ''}
        </div>
      </div>`;

    this.footerEl.innerHTML = `
      <button type="button" class="trn-btn-ghost" data-el="view-stats">View Stats, Awards &amp; History</button>
      <button type="button" class="trn-btn-gold" data-el="start-another">Start New Tournament →</button>`;

    const mountEl = this.bodyEl.querySelector('[data-el="trophy-canvas"]') as HTMLElement | null;
    if (mountEl) {
      this.trophyStage = mountTrophyStage(mountEl);
    }

    this.footerEl.querySelector('[data-el="view-stats"]')?.addEventListener('click', () => {
      this.hubTab = 'awards';
      this.subView = 'hub';
      this.render();
    });
    this.footerEl.querySelector('[data-el="start-another"]')?.addEventListener('click', () => {
      this.wizardStep = 1;
      this.subView = 'create';
      this.render();
    });
  }

  dispose(): void {
    this.disposeTrophyStage();
    this.unsub?.();
    this.backdrop.remove();
  }
}
