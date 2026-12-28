// Persistence. The app talks to a StorageAdapter so the on-device IndexedDB implementation
// can later be swapped for (or synced with) a secure, per-user cloud backend without
// touching the UI or the calculation code.

import type { AppData, DatasetId, PhotoRecord, Settings } from '../domain/types';
import { newerRecords } from './newerRecords';

export interface StorageAdapter {
  readonly kind: 'indexeddb' | 'memory';
  getSettings(): Promise<unknown>;
  putSettings(settings: Settings): Promise<void>;
  getData(dataset: DatasetId): Promise<unknown>;
  putData(dataset: DatasetId, data: AppData): Promise<void>;
  getPhoto(id: string): Promise<PhotoRecord | undefined>;
  putPhotos(photos: PhotoRecord[]): Promise<void>;
  deletePhotos(ids: string[]): Promise<void>;
  listPhotos(dataset: DatasetId): Promise<PhotoRecord[]>;
  clearDataset(dataset: DatasetId): Promise<void>;
}

const DB_NAME = 'stockpilot';
/**
 * Version guard (docs/VERSION_GUARD.md). Version 2 changes no data and no stores: it exists so the
 * StockPilot released before Dec 2026, which opens version 1 and only knows six kinds of records,
 * can never open the database while or after this version does. Without it, an old tab left open
 * across an update would save its six-field copy over newer records.
 * - Old tab open, new one starts: the new one waits ("close your other StockPilot tabs").
 * - New version has opened the database: old code gets a VersionError and can't read or write it.
 * Raising this number can't be undone for a browser that has opened it.
 */
export const DB_VERSION = 2;
/**
 * Price-paid guard (docs/PRICE_PAID_GUARD.md). A browser's database goes from version 2 to 3 the
 * first time a save holds records an older build would damage (`newerRecords`), in the same
 * upgrade as that save: either it is version 3 and holds the save, or it is still version 2 and
 * holds neither. A version-2 database therefore never holds such records. Every build since the
 * version guard (beta RC1) lets go of a version-3 database ("updated in another tab") or refuses to
 * open it. Browsers that never save such records stay at version 2. It can't be undone for a
 * browser that has reached it, even by erasing.
 */
export const NEWER_RECORDS_DB_VERSION = 3;
/** The newest database version this build can read. */
const NEWEST_KNOWN = NEWER_RECORDS_DB_VERSION;
const KV = 'kv';
const PHOTOS = 'photos';

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('Transaction aborted'));
  });
}

/** What the app is told while opening storage, and after. */
export interface StorageEvents {
  /** An older StockPilot tab has the database open: opening waits until that tab is closed. */
  onBlocked?: () => void;
  /** The wait that `onBlocked` announced is over: the database is open. */
  onUnblocked?: () => void;
  /** A newer StockPilot in another tab needs the database: this tab has let go of it. */
  onVersionChange?: () => void;
}

/** The database was saved by a newer StockPilot than this one: never fall back to an empty session. */
export class StorageTooNewError extends Error {
  constructor() {
    super('Your records were saved by a newer version of StockPilot than this one. Reload to get the latest version.');
    this.name = 'StorageTooNewError';
  }
}

/**
 * Opens the database at `version` (undefined: whatever version it has now). On an upgrade, creates
 * the stores that are missing (from nothing, or from version 1, the Oct 2026 release: the stores are
 * the same, so no record is read, changed or moved) and runs `write` in the upgrade itself.
 */
function openAt(
  factory: IDBFactory,
  version: number | undefined,
  events: StorageEvents,
  write?: (tx: IDBTransaction) => void,
): Promise<{ db: IDBDatabase; upgraded: boolean }> {
  return new Promise((resolve, reject) => {
    const req = version === undefined ? factory.open(DB_NAME) : factory.open(DB_NAME, version);
    let upgraded = false;
    let blocked = false;
    let failed: unknown = null;
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(KV)) db.createObjectStore(KV);
      if (!db.objectStoreNames.contains(PHOTOS)) {
        db.createObjectStore(PHOTOS, { keyPath: 'id' }).createIndex('by_dataset', 'dataset');
      }
      upgraded = true;
      try {
        write?.(req.transaction!);
      } catch (e) {
        // For example, a value that can't be stored. The upgrade is undone: the version stays.
        failed = e;
        req.transaction!.abort();
      }
    };
    req.onsuccess = () => {
      if (blocked) events.onUnblocked?.();
      resolve({ db: req.result, upgraded });
    };
    req.onerror = () => reject(failed ?? (req.error?.name === 'VersionError' ? new StorageTooNewError() : req.error));
    // Not an error: the request stays open and succeeds once the other tab closes.
    req.onblocked = () => {
      blocked = true;
      events.onBlocked?.();
    };
  });
}

/** Opens at version 2, or at 3 if this browser is there already. Anything newer: too new. */
async function openForThisBuild(factory: IDBFactory, events: StorageEvents): Promise<IDBDatabase> {
  try {
    return (await openAt(factory, DB_VERSION, events)).db;
  } catch (e) {
    if (!(e instanceof StorageTooNewError)) throw e;
    return (await openAt(factory, NEWER_RECORDS_DB_VERSION, events)).db;
  }
}

/** Reopens after another tab changed the version, at whatever version it has now. */
async function reopen(factory: IDBFactory, events: StorageEvents): Promise<IDBDatabase> {
  const { db } = await openAt(factory, undefined, events);
  if (db.version > NEWEST_KNOWN || db.version < DB_VERSION) {
    db.close();
    throw new StorageTooNewError();
  }
  return db;
}

export class IndexedDbStorage implements StorageAdapter {
  readonly kind = 'indexeddb' as const;
  /** The open database. Replaced when the version changes; every call waits for the current one. */
  private db: Promise<IDBDatabase>;

  private constructor(
    private factory: IDBFactory,
    private events: StorageEvents,
    db: IDBDatabase,
  ) {
    this.db = Promise.resolve(this.watch(db));
  }

  static async open(factory: IDBFactory = indexedDB, events: StorageEvents = {}): Promise<IndexedDbStorage> {
    return new IndexedDbStorage(factory, events, await openForThisBuild(factory, events));
  }

  /** The database version this tab has open: 2, or 3 once the browser holds newer records. */
  async version(): Promise<number> {
    return (await this.db).version;
  }

  /** Lets go of the database when another tab needs a newer version, and follows it if this build knows it. */
  private watch(db: IDBDatabase): IDBDatabase {
    db.onversionchange = (event) => {
      db.close();
      const next = event.newVersion;
      if (next === null || next > NEWEST_KNOWN) {
        this.events.onVersionChange?.();
        return;
      }
      // Another tab of a build that knows this version is raising it (a first save of newer
      // records). Carry on at whatever version that leaves: other tabs reload after its save.
      this.db = reopen(this.factory, this.events).then((d) => this.watch(d));
      this.db.catch(() => this.events.onVersionChange?.());
    };
    return db;
  }

  /**
   * Starts a transaction on the current database. If the version changed while this call waited
   * (the old connection is closed and a new one is opening), it starts on the new one instead.
   */
  private async transaction(stores: string | string[], mode: IDBTransactionMode): Promise<IDBTransaction> {
    for (;;) {
      const current = this.db;
      const db = await current;
      try {
        return db.transaction(stores, mode);
      } catch (e) {
        if (this.db === current) throw e;
      }
    }
  }

  private async kvGet(key: string): Promise<unknown> {
    return request((await this.transaction(KV, 'readonly')).objectStore(KV).get(key));
  }

  private async kvPut(key: string, value: unknown): Promise<void> {
    const tx = await this.transaction(KV, 'readwrite');
    tx.objectStore(KV).put(value, key);
    await done(tx);
  }

  /**
   * The first save of records an older build would damage: raises the database to version 3 and
   * writes them in the same upgrade. If the upgrade fails, the database stays at version 2 without
   * them, this tab carries on at version 2, and the save fails (the app offers to retry).
   */
  private async raiseAndPut(key: string, value: unknown): Promise<void> {
    const current = await this.db;
    current.onversionchange = null; // This tab is the one raising it.
    current.close();
    const raising = openAt(this.factory, NEWER_RECORDS_DB_VERSION, this.events, (tx) => tx.objectStore(KV).put(value, key));
    this.db = raising.then(
      ({ db }) => this.watch(db),
      () => reopen(this.factory, this.events).then((d) => this.watch(d)),
    );
    this.db.catch(() => this.events.onVersionChange?.());
    const { upgraded } = await raising;
    // Another tab raised it between this tab's check and its upgrade: write as usual.
    if (!upgraded) await this.kvPut(key, value);
  }

  getSettings() {
    return this.kvGet('settings');
  }
  putSettings(settings: Settings) {
    return this.kvPut('settings', settings);
  }
  getData(dataset: DatasetId) {
    return this.kvGet(`data:${dataset}`);
  }
  /** Writes a dataset. Records an older build would damage go only into a version-3 database. */
  async putData(dataset: DatasetId, data: AppData) {
    const key = `data:${dataset}`;
    if (!newerRecords(data)) return this.kvPut(key, data);
    const tx = await this.transaction(KV, 'readwrite');
    if (tx.db.version < NEWER_RECORDS_DB_VERSION) {
      tx.abort();
      return this.raiseAndPut(key, data);
    }
    tx.objectStore(KV).put(data, key);
    await done(tx);
  }

  async getPhoto(id: string): Promise<PhotoRecord | undefined> {
    return request((await this.transaction(PHOTOS, 'readonly')).objectStore(PHOTOS).get(id));
  }

  async putPhotos(photos: PhotoRecord[]): Promise<void> {
    if (!photos.length) return;
    const tx = await this.transaction(PHOTOS, 'readwrite');
    const store = tx.objectStore(PHOTOS);
    for (const p of photos) store.put(p);
    await done(tx);
  }

  async deletePhotos(ids: string[]): Promise<void> {
    if (!ids.length) return;
    const tx = await this.transaction(PHOTOS, 'readwrite');
    const store = tx.objectStore(PHOTOS);
    for (const id of ids) store.delete(id);
    await done(tx);
  }

  async listPhotos(dataset: DatasetId): Promise<PhotoRecord[]> {
    const index = (await this.transaction(PHOTOS, 'readonly')).objectStore(PHOTOS).index('by_dataset');
    return request(index.getAll(dataset));
  }

  async clearDataset(dataset: DatasetId): Promise<void> {
    const ids = (await this.listPhotos(dataset)).map((p) => p.id);
    const tx = await this.transaction([KV, PHOTOS], 'readwrite');
    tx.objectStore(KV).delete(`data:${dataset}`);
    const photos = tx.objectStore(PHOTOS);
    for (const id of ids) photos.delete(id);
    await done(tx);
  }
}

/** Fallback when the browser blocks storage. Data lasts only until the tab closes. */
export class MemoryStorage implements StorageAdapter {
  readonly kind = 'memory' as const;
  private kv = new Map<string, unknown>();
  private photos = new Map<string, PhotoRecord>();

  async getSettings() {
    return structuredClone(this.kv.get('settings'));
  }
  async putSettings(settings: Settings) {
    this.kv.set('settings', structuredClone(settings));
  }
  async getData(dataset: DatasetId) {
    return structuredClone(this.kv.get(`data:${dataset}`));
  }
  async putData(dataset: DatasetId, data: AppData) {
    this.kv.set(`data:${dataset}`, structuredClone(data));
  }
  async getPhoto(id: string) {
    return this.photos.get(id);
  }
  async putPhotos(photos: PhotoRecord[]) {
    for (const p of photos) this.photos.set(p.id, p);
  }
  async deletePhotos(ids: string[]) {
    for (const id of ids) this.photos.delete(id);
  }
  async listPhotos(dataset: DatasetId) {
    return [...this.photos.values()].filter((p) => p.dataset === dataset);
  }
  async clearDataset(dataset: DatasetId) {
    this.kv.delete(`data:${dataset}`);
    for (const [id, p] of this.photos) if (p.dataset === dataset) this.photos.delete(id);
  }
}

export async function openStorage(events?: StorageEvents): Promise<StorageAdapter> {
  try {
    if (typeof indexedDB === 'undefined') throw new Error('IndexedDB unavailable');
    return await IndexedDbStorage.open(indexedDB, events);
  } catch (e) {
    // Records saved by a newer version exist here: an empty in-memory session would hide them.
    if (e instanceof StorageTooNewError) throw e;
    return new MemoryStorage(); // Storage blocked (e.g. private browsing): the app warns.
  }
}
