import type {
  AssetAssignments,
  AssetCategory,
  AssetMetadata,
  AssetValidationReport,
  CricketAnimationState,
  EquipmentSlotId,
  PlayerSlotId,
  StadiumSlotId,
  EnvironmentSlotId,
  StaticAssetManifest,
} from './types';

const ASSET_DB_NAME = 'zonk-cam-assets-v1';
const ASSET_DB_VERSION = 1;
const META_STORE = 'metadata';
const BLOB_STORE = 'binaries';
const ASSIGN_STORE = 'assignments';
const ASSIGN_KEY = 'active-assignments';

function emptyAssignments(): AssetAssignments {
  return {
    players: {},
    equipment: {},
    stadium: {},
    environment: {},
    teams: {},
    animations: {},
  };
}

function defaultValidation(size = 0): AssetValidationReport {
  return {
    fileSizeBytes: size,
    triangleCount: 0,
    vertexCount: 0,
    meshCount: 0,
    materialCount: 0,
    textureCount: 0,
    hasSkeleton: false,
    boneCount: 0,
    detectedBones: [],
    animationClips: [],
    missingTextures: [],
    missingRecommendedClips: [],
    boundsSize: [0, 0, 0],
    warnings: [],
    errors: [],
    isValid: true,
  };
}

/**
 * Persistent GLB Asset Store backed by IndexedDB + optional static /assets/manifest.json.
 * Stores binary GLB/GLTF ArrayBuffers, rendered thumbnails, validation metadata,
 * and active player/equipment/stadium/environment/team/animation assignments.
 */
function resolveBaseAssetUrl(pathOrUrl: string): string {
  if (/^(https?:|data:|blob:)/i.test(pathOrUrl)) {
    return pathOrUrl;
  }
  const base = import.meta.env.BASE_URL || './';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  const normalizedPath = pathOrUrl.replace(/^\.?\//, '');
  return `${normalizedBase}${normalizedPath}`;
}

export class AssetRegistry {
  private dbPromise: Promise<IDBDatabase | null> | null = null;
  private metaCache = new Map<string, AssetMetadata>();
  private assignments: AssetAssignments = emptyAssignments();
  private initialized = false;
  private listeners = new Set<() => void>();

  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(): void {
    for (const fn of this.listeners) {
      fn();
    }
  }

  private open(): Promise<IDBDatabase | null> {
    if (this.dbPromise) return this.dbPromise;
    this.dbPromise = new Promise((resolve) => {
      if (typeof indexedDB === 'undefined') {
        resolve(null);
        return;
      }
      try {
        const req = indexedDB.open(ASSET_DB_NAME, ASSET_DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(META_STORE)) {
            db.createObjectStore(META_STORE, { keyPath: 'id' });
          }
          if (!db.objectStoreNames.contains(BLOB_STORE)) {
            db.createObjectStore(BLOB_STORE);
          }
          if (!db.objectStoreNames.contains(ASSIGN_STORE)) {
            db.createObjectStore(ASSIGN_STORE);
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    return this.dbPromise;
  }

  async initialize(): Promise<void> {
    if (this.initialized) return;
    this.initialized = true;

    // 1. Load persisted metadata & assignments from IndexedDB
    const db = await this.open();
    if (db) {
      const metas = await this.idbGetAll<AssetMetadata>(db, META_STORE);
      for (const meta of metas) {
        this.metaCache.set(meta.id, meta);
      }
      const savedAssign = await this.idbGet<AssetAssignments>(db, ASSIGN_STORE, ASSIGN_KEY);
      if (savedAssign) {
        this.assignments = {
          players: { ...(savedAssign.players ?? {}) },
          equipment: { ...(savedAssign.equipment ?? {}) },
          stadium: { ...(savedAssign.stadium ?? {}) },
          environment: { ...(savedAssign.environment ?? {}) },
          teams: { ...(savedAssign.teams ?? {}) },
          animations: { ...(savedAssign.animations ?? {}) },
        };
      }
    }

    // 2. Load static /assets/manifest.json entries (if any real GLB assets are listed)
    try {
      const res = await fetch(resolveBaseAssetUrl('assets/manifest.json'), { cache: 'no-cache' });
      if (res.ok) {
        const manifest = (await res.json()) as StaticAssetManifest;
        for (const entry of manifest.assets ?? []) {
          if (!this.metaCache.has(entry.id)) {
            this.metaCache.set(entry.id, {
              id: entry.id,
              name: entry.name,
              fileName: entry.fileName,
              category: entry.category,
              sourceType: 'static_manifest',
              url: resolveBaseAssetUrl(entry.url),
              thumbnailDataUrl: entry.thumbnailUrl,
              teamId: entry.teamId,
              format: entry.format,
              gender: entry.gender,
              validation: defaultValidation(0),
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            });
          }
        }
        if (manifest.defaultAssignments) {
          this.mergeDefaultAssignments(manifest.defaultAssignments);
        }
      }
    } catch {
      // Manifest fetch is optional; ignore offline/missing manifest gracefully
    }

    this.emit();
  }

  private mergeDefaultAssignments(defaults: Partial<AssetAssignments>): void {
    for (const [k, v] of Object.entries(defaults.players ?? {})) {
      const key = k as PlayerSlotId;
      if (!this.assignments.players[key] && v) this.assignments.players[key] = v;
    }
    for (const [k, v] of Object.entries(defaults.equipment ?? {})) {
      const key = k as EquipmentSlotId;
      if (!this.assignments.equipment[key] && v) this.assignments.equipment[key] = v;
    }
    for (const [k, v] of Object.entries(defaults.stadium ?? {})) {
      const key = k as StadiumSlotId;
      if (!this.assignments.stadium[key] && v) this.assignments.stadium[key] = v;
    }
    for (const [k, v] of Object.entries(defaults.environment ?? {})) {
      const key = k as EnvironmentSlotId;
      if (!this.assignments.environment[key] && v) this.assignments.environment[key] = v;
    }
    for (const [k, v] of Object.entries(defaults.teams ?? {})) {
      if (!this.assignments.teams[k] && v) this.assignments.teams[k] = v;
    }
    for (const [k, v] of Object.entries(defaults.animations ?? {})) {
      const key = k as CricketAnimationState;
      if (!this.assignments.animations[key] && v) this.assignments.animations[key] = v;
    }
  }

  listAssets(category?: AssetCategory): AssetMetadata[] {
    const all = Array.from(this.metaCache.values());
    all.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return category ? all.filter((a) => a.category === category) : all;
  }

  getAsset(id: string): AssetMetadata | undefined {
    return this.metaCache.get(id);
  }

  getAssignments(): AssetAssignments {
    return {
      players: { ...this.assignments.players },
      equipment: { ...this.assignments.equipment },
      stadium: { ...this.assignments.stadium },
      environment: { ...this.assignments.environment },
      teams: { ...this.assignments.teams },
      animations: { ...this.assignments.animations },
    };
  }

  async saveAsset(meta: AssetMetadata, binary?: ArrayBuffer): Promise<AssetMetadata> {
    const updated: AssetMetadata = {
      ...meta,
      updatedAt: new Date().toISOString(),
    };
    this.metaCache.set(updated.id, updated);

    const db = await this.open();
    if (db) {
      await this.idbPut(db, META_STORE, updated);
      if (binary) {
        await this.idbPutKeyed(db, BLOB_STORE, updated.id, binary);
      }
    }

    this.emit();
    return updated;
  }

  async loadBinary(id: string): Promise<ArrayBuffer | null> {
    const meta = this.metaCache.get(id);
    if (!meta) return null;

    if (meta.url) {
      const res = await fetch(meta.url);
      if (!res.ok) return null;
      return res.arrayBuffer();
    }

    const db = await this.open();
    if (!db) return null;
    return (await this.idbGet<ArrayBuffer>(db, BLOB_STORE, id)) ?? null;
  }

  async deleteAsset(id: string): Promise<void> {
    this.metaCache.delete(id);

    // Clean any active assignment pointing to the deleted asset
    let changed = false;
    for (const [k, v] of Object.entries(this.assignments.players)) {
      if (v === id) {
        delete this.assignments.players[k as PlayerSlotId];
        changed = true;
      }
    }
    for (const [k, v] of Object.entries(this.assignments.equipment)) {
      if (v === id) {
        delete this.assignments.equipment[k as EquipmentSlotId];
        changed = true;
      }
    }
    for (const [k, v] of Object.entries(this.assignments.stadium)) {
      if (v === id) {
        delete this.assignments.stadium[k as StadiumSlotId];
        changed = true;
      }
    }
    for (const [k, v] of Object.entries(this.assignments.environment)) {
      if (v === id) {
        delete this.assignments.environment[k as EnvironmentSlotId];
        changed = true;
      }
    }
    for (const [k, v] of Object.entries(this.assignments.teams)) {
      if (v === id) {
        delete this.assignments.teams[k];
        changed = true;
      }
    }
    for (const [k, v] of Object.entries(this.assignments.animations)) {
      if (v === id) {
        delete this.assignments.animations[k as CricketAnimationState];
        changed = true;
      }
    }

    const db = await this.open();
    if (db) {
      await this.idbDelete(db, META_STORE, id);
      await this.idbDelete(db, BLOB_STORE, id);
      if (changed) {
        await this.idbPutKeyed(db, ASSIGN_STORE, ASSIGN_KEY, this.assignments);
      }
    }

    this.emit();
  }

  async assignPlayerSlot(slot: PlayerSlotId, assetId: string | null): Promise<void> {
    if (assetId) this.assignments.players[slot] = assetId;
    else delete this.assignments.players[slot];
    await this.persistAssignments();
  }

  async assignAllPlayerSlots(assetId: string): Promise<void> {
    const slots: PlayerSlotId[] = [
      'striker',
      'nonstriker',
      'bowler',
      'wicketkeeper',
      'fielder_cover',
      'fielder_midoff',
      'fielder_midon',
      'umpire',
    ];
    for (const slot of slots) {
      this.assignments.players[slot] = assetId;
    }
    await this.persistAssignments();
  }

  async assignEquipmentSlot(slot: EquipmentSlotId, assetId: string | null): Promise<void> {
    if (assetId) this.assignments.equipment[slot] = assetId;
    else delete this.assignments.equipment[slot];
    await this.persistAssignments();
  }

  async assignStadiumSlot(slot: StadiumSlotId, assetId: string | null): Promise<void> {
    if (assetId) this.assignments.stadium[slot] = assetId;
    else delete this.assignments.stadium[slot];
    await this.persistAssignments();
  }

  async assignEnvironmentSlot(slot: EnvironmentSlotId, assetId: string | null): Promise<void> {
    if (assetId) this.assignments.environment[slot] = assetId;
    else delete this.assignments.environment[slot];
    await this.persistAssignments();
  }

  async assignTeamAsset(teamId: string, assetId: string | null): Promise<void> {
    if (assetId) this.assignments.teams[teamId] = assetId;
    else delete this.assignments.teams[teamId];
    await this.persistAssignments();
  }

  async assignAnimationClip(state: CricketAnimationState, assetId: string | null): Promise<void> {
    if (assetId) this.assignments.animations[state] = assetId;
    else delete this.assignments.animations[state];
    await this.persistAssignments();
  }

  exportManifestJson(): string {
    const manifest = {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      assets: this.listAssets().map((m) => ({
        id: m.id,
        name: m.name,
        fileName: m.fileName,
        category: m.category,
        url: m.url ?? `/assets/${m.category}/${m.fileName}`,
        teamId: m.teamId,
        format: m.format,
        gender: m.gender,
        triangleCount: m.validation.triangleCount,
        hasSkeleton: m.validation.hasSkeleton,
        animationClips: m.validation.animationClips.map((c) => c.name),
      })),
      defaultAssignments: this.getAssignments(),
    };
    return JSON.stringify(manifest, null, 2);
  }

  private async persistAssignments(): Promise<void> {
    const db = await this.open();
    if (db) {
      await this.idbPutKeyed(db, ASSIGN_STORE, ASSIGN_KEY, this.assignments);
    }
    this.emit();
  }

  private idbGetAll<T>(db: IDBDatabase, storeName: string): Promise<T[]> {
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(storeName, 'readonly');
        const req = tx.objectStore(storeName).getAll();
        req.onsuccess = () => resolve((req.result as T[]) ?? []);
        req.onerror = () => resolve([]);
      } catch {
        resolve([]);
      }
    });
  }

  private idbGet<T>(db: IDBDatabase, storeName: string, key: string): Promise<T | undefined> {
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(storeName, 'readonly');
        const req = tx.objectStore(storeName).get(key);
        req.onsuccess = () => resolve(req.result as T | undefined);
        req.onerror = () => resolve(undefined);
      } catch {
        resolve(undefined);
      }
    });
  }

  private idbPut<T>(db: IDBDatabase, storeName: string, value: T): Promise<void> {
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(storeName, 'readwrite');
        const req = tx.objectStore(storeName).put(value);
        req.onsuccess = () => resolve();
        req.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  private idbPutKeyed<T>(db: IDBDatabase, storeName: string, key: string, value: T): Promise<void> {
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(storeName, 'readwrite');
        const req = tx.objectStore(storeName).put(value, key);
        req.onsuccess = () => resolve();
        req.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  private idbDelete(db: IDBDatabase, storeName: string, key: string): Promise<void> {
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(storeName, 'readwrite');
        const req = tx.objectStore(storeName).delete(key);
        req.onsuccess = () => resolve();
        req.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }
}

export const assetRegistry = new AssetRegistry();
