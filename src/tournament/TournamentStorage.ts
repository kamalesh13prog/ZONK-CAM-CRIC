import { localStore } from '@/core/storage';
import type { TournamentHistoryEntry, TournamentState } from './types';

const SAVED_LIST_KEY = 'zonk-tournaments-saved-v2';
const LEGACY_SINGLE_KEY = 'zonk-tournament-state-v1';
const HISTORY_LIST_KEY = 'zonk-tournament-history-v1';

function isValidTournamentState(val: unknown): val is TournamentState {
  if (!val || typeof val !== 'object') return false;
  const t = val as Record<string, unknown>;
  return (
    typeof t.id === 'string' &&
    typeof t.name === 'string' &&
    Array.isArray(t.teams) &&
    t.teams.length >= 2 &&
    Array.isArray(t.fixtures)
  );
}

function isValidHistoryEntry(val: unknown): val is TournamentHistoryEntry {
  if (!val || typeof val !== 'object') return false;
  const h = val as Record<string, unknown>;
  return (
    typeof h.id === 'string' &&
    typeof h.name === 'string' &&
    typeof h.championTeamId === 'string' &&
    isValidTournamentState(h.snapshot)
  );
}

/**
 * Safe IndexedDB persistence layer supporting:
 * - Multiple saved tournaments
 * - Legacy single-slot migration
 * - Safe recovery from corrupted records
 * - Separate Tournament History archive (no GLB assets stored)
 */
export class TournamentStorage {
  private writeQueue: Promise<unknown> = Promise.resolve();

  private enqueue<T>(op: () => Promise<T>): Promise<T> {
    const next = this.writeQueue.then(op, op);
    this.writeQueue = next.then(() => undefined, () => undefined);
    return next;
  }

  async loadAllSaved(): Promise<TournamentState[]> {
    try {
      const list = await localStore.get<unknown>(SAVED_LIST_KEY);
      if (Array.isArray(list)) {
        return list.filter(isValidTournamentState);
      }
      // One-time seamless migration from Phase 4 draft single slot
      const legacy = await localStore.get<unknown>(LEGACY_SINGLE_KEY);
      if (isValidTournamentState(legacy)) {
        const migrated = [legacy];
        await localStore.set(SAVED_LIST_KEY, migrated);
        return migrated;
      }
      return [];
    } catch {
      return [];
    }
  }

  saveTournament(state: TournamentState): Promise<void> {
    const clean = JSON.parse(JSON.stringify(state)) as TournamentState;
    return this.enqueue(async () => {
      try {
        const list = await this.loadAllSaved();
        const idx = list.findIndex((t) => t.id === clean.id);
        if (idx >= 0) list[idx] = clean;
        else list.unshift(clean);
        await localStore.set(SAVED_LIST_KEY, list);
        await localStore.set(LEGACY_SINGLE_KEY, clean);
      } catch {
        // Ignore storage quota errors cleanly
      }
    });
  }

  deleteTournament(tournamentId: string): Promise<TournamentState[]> {
    return this.enqueue(async () => {
      try {
        const next = (await this.loadAllSaved()).filter((t) => t.id !== tournamentId);
        await localStore.set(SAVED_LIST_KEY, next);
        await localStore.set(LEGACY_SINGLE_KEY, next[0] ?? null);
        return next;
      } catch {
        return [];
      }
    });
  }

  async loadHistory(): Promise<TournamentHistoryEntry[]> {
    try {
      const raw = await localStore.get<unknown>(HISTORY_LIST_KEY);
      if (!Array.isArray(raw)) return [];
      return raw.filter(isValidHistoryEntry);
    } catch {
      return [];
    }
  }

  archiveToHistory(entry: TournamentHistoryEntry): Promise<void> {
    const clean = JSON.parse(JSON.stringify(entry)) as TournamentHistoryEntry;
    return this.enqueue(async () => {
      try {
        const list = await this.loadHistory();
        if (list.some((h) => h.tournamentId === clean.tournamentId)) return;
        list.unshift(clean);
        await localStore.set(HISTORY_LIST_KEY, list.slice(0, 30));
      } catch {
        // Ignore storage quota errors
      }
    });
  }

  deleteHistoryEntry(entryId: string): Promise<TournamentHistoryEntry[]> {
    return this.enqueue(async () => {
      try {
        const next = (await this.loadHistory()).filter((h) => h.id !== entryId);
        await localStore.set(HISTORY_LIST_KEY, next);
        return next;
      } catch {
        return [];
      }
    });
  }
}

export const tournamentStorage = new TournamentStorage();
