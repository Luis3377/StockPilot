// App-wide state: settings + the active dataset (real or demo). Every change goes through
// `commit`, which applies a pure domain action, records today's value snapshot, updates the
// UI immediately and persists in the background (in order). Other open tabs are told to
// reload so they never overwrite newer data with a stale copy.

import { useSyncExternalStore } from 'react';
import { upsertSnapshot } from '../domain/actions';
import { startLedger, trackChanges } from '../domain/ledger';
import { assertClosedMonthsUnchanged } from '../domain/close';
import { assertFinalizedYearsUnchanged } from '../domain/yearEnd';
import { changeGeneration } from '../ai/assistant/history';
import { newId } from '../domain/ids';
import { DomainError } from '../domain/errors';
import { emptyData, defaultSettings, type AppData, type DatasetId, type PhotoRecord, type Settings } from '../domain/types';
import { sanitizeAppData, sanitizeSettings } from './sanitize';
import { buildDemoData } from './demo';
import { openStorage, type StorageAdapter } from './storage';
import { countRecords, createBackup, type ParsedBackup } from './backup';
import { BUILD_ID, BUILT_AT } from '../lib/buildInfo';

export interface AppState {
  /**
   * 'waiting': an older StockPilot tab holds the database (version guard); opening continues by
   * itself once it's closed. 'replaced': a newer StockPilot in another tab took the database over.
   */
  status: 'loading' | 'waiting' | 'ready' | 'replaced' | 'error';
  loadError: string | null;
  settings: Settings;
  data: AppData;
  dataset: DatasetId;
  /** In-memory only. Replacing all records invalidates drafts even if the dataset name stays the same. */
  datasetRevision: number;
  storageKind: 'indexeddb' | 'memory';
  persistGranted: boolean | null;
  saveError: string | null;
  /**
   * Another open tab runs a different version: 'newer' (reload this one) or 'older' (that tab
   * could save over records it doesn't know about). Null when none has been seen.
   */
  otherVersion: 'newer' | 'older' | null;
}

/** Messages between open tabs. Versions before Dec 2026 send only `from` and `kind`. */
interface TabMessage {
  from: string;
  kind: 'data' | 'settings' | 'hello' | 'here';
  replaced?: DatasetId;
  build?: string;
  builtAt?: string;
}

type Listener = () => void;

/** Which saved dataset the settings point at: a practice lesson, the demo, or the real records. */
export function datasetFor(settings: Pick<Settings, 'practiceActive' | 'demoActive'>): DatasetId {
  return settings.practiceActive ? 'practice' : settings.demoActive ? 'demo' : 'real';
}

/** Shown wherever data management is refused during a practice lesson. */
export const PRACTICE_DATA_LOCK = 'Leave Practice Mode to manage your data.';

/** Backups, restores, imports, demo switching, resets and erasing are refused while practicing. */
export class PracticeLockError extends Error {
  constructor() {
    super(PRACTICE_DATA_LOCK);
    this.name = 'PracticeLockError';
  }
}

const TAB_ID = Math.random().toString(36).slice(2);

export class AppStore {
  private state: AppState = {
    status: 'loading',
    loadError: null,
    settings: defaultSettings(),
    data: emptyData(),
    dataset: 'real',
    datasetRevision: 0,
    storageKind: 'indexeddb',
    persistGranted: null,
    saveError: null,
    otherVersion: null,
  };
  private listeners = new Set<Listener>();
  private adapter: StorageAdapter | null = null;
  private saving: Promise<void> = Promise.resolve();
  private channel: BroadcastChannel | null = null;

  getState = (): AppState => this.state;

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private set(patch: Partial<AppState>) {
    this.state = { ...this.state, ...patch };
    for (const l of this.listeners) l();
  }

  get storage(): StorageAdapter {
    if (!this.adapter) throw new Error('Storage not ready');
    return this.adapter;
  }

  async init(adapter?: StorageAdapter): Promise<void> {
    try {
      this.adapter =
        adapter ??
        (await openStorage({
          onBlocked: () => this.set({ status: 'waiting' }),
          // Only after a wait during a save (opening sets 'ready' itself once it has loaded).
          onUnblocked: () => {
            if (this.state.status === 'waiting' && this.adapter) this.set({ status: 'ready' });
          },
          onVersionChange: () => this.set({ status: 'replaced' }),
        }));
      let settings = sanitizeSettings(await this.adapter.getSettings());
      // Someone who already has records (e.g. their settings were lost but their data wasn't) isn't
      // a new user: no first-time onboarding and no welcome.
      if (!settings.onboarded) {
        const real = await this.storage.getData('real');
        const has = (k: string) => Array.isArray((real as Record<string, unknown> | undefined)?.[k]) && ((real as Record<string, unknown[]>)[k]).length > 0;
        if (has('items') || has('sales') || has('lots')) {
          settings = { ...settings, onboarded: true, tutorial: { ...settings.tutorial, welcome: settings.tutorial.welcome === 'pending' ? 'seen' : settings.tutorial.welcome } };
          void this.persist(() => this.storage.putSettings(settings), 'settings');
        }
      }
      const dataset = datasetFor(settings);
      const data = await this.loadDataset(dataset, settings.currency);
      this.set({ status: 'ready', settings, dataset, data, storageKind: this.adapter.kind });
      this.listenToOtherTabs();
      void this.cleanOrphanPhotos(dataset);
      if (typeof navigator !== 'undefined' && navigator.storage?.persisted) {
        navigator.storage.persisted().then((p) => this.set({ persistGranted: p }), () => undefined);
      }
    } catch (e) {
      this.set({ status: 'error', loadError: e instanceof Error ? e.message : String(e) });
    }
  }

  private async loadDataset(dataset: DatasetId, currency: string = this.state.settings.currency): Promise<AppData> {
    const raw = await this.storage.getData(dataset);
    if (raw === undefined || raw === null) {
      if (dataset === 'demo') {
        if (import.meta.env.MODE === 'askai') changeGeneration();
        const demo = startLedger(buildDemoData(undefined, currency));
        await this.storage.putData('demo', demo);
        return demo;
      }
      return startLedger(emptyData());
    }
    // The inventory ledger starts the first time this version loads the data (saved with the next change).
    return startLedger(sanitizeAppData(raw));
  }

  private listenToOtherTabs() {
    if (typeof BroadcastChannel === 'undefined') return;
    this.channel = new BroadcastChannel('stockpilot-sync');
    this.channel.onmessage = async (event: MessageEvent<TabMessage>) => {
      const msg = event.data;
      if (!msg || msg.from === TAB_ID || !this.adapter) return;
      // A newer StockPilot took the database over: this tab has let go and can't read it.
      if (this.state.status === 'replaced') return;
      this.noteOtherVersion(msg);
      // A tab saying it's open: answer, so it learns this tab's version too. Nothing to reload.
      if (msg.kind === 'hello') return this.post('here');
      if (msg.kind === 'here') return;
      const settings = sanitizeSettings(await this.adapter.getSettings());
      const dataset = datasetFor(settings);
      const data = await this.loadDataset(dataset);
      this.set({ settings, dataset, data,
        datasetRevision: this.state.datasetRevision + (msg.replaced === dataset ? 1 : 0),
      });
    };
    this.post('hello');
  }

  /** Remembers that another tab runs a different build (an old tab sends no build at all). */
  private noteOtherVersion(msg: TabMessage) {
    if (msg.build === BUILD_ID) return;
    const otherIsNewer = Boolean(msg.builtAt && BUILT_AT && msg.builtAt > BUILT_AT);
    const otherVersion = otherIsNewer ? 'newer' : 'older';
    // 'older' wins: it's the case that can lose records.
    if (this.state.otherVersion !== otherVersion && this.state.otherVersion !== 'older') this.set({ otherVersion });
  }

  private post(kind: TabMessage['kind'], replaced?: DatasetId) {
    this.channel?.postMessage({ from: TAB_ID, kind, replaced, build: BUILD_ID, builtAt: BUILT_AT } satisfies TabMessage);
  }

  private notifyOtherTabs(kind: 'data' | 'settings') {
    this.post(kind);
  }

  private pendingWrites = 0;

  /**
   * Marks the page while writes are pending (`<html data-saving>`), so automated tests can
   * wait for a save before reloading. Nothing in the UI depends on it.
   */
  private markSaving(delta: 1 | -1) {
    this.pendingWrites += delta;
    if (typeof document !== 'undefined') document.documentElement.toggleAttribute('data-saving', this.pendingWrites > 0);
  }

  /** Queues a write so saves always land in the order changes were made. */
  private persist(write: () => Promise<void>, kind: 'data' | 'settings'): Promise<void> {
    this.markSaving(1);
    this.saving = this.saving
      .then(write)
      .then(() => {
        if (this.state.saveError) this.set({ saveError: null });
        this.notifyOtherTabs(kind);
      })
      .catch((e: unknown) => {
        this.set({ saveError: e instanceof Error ? e.message : 'Your latest change could not be saved.' });
      })
      .finally(() => this.markSaving(-1));
    return this.saving;
  }

  /** Waits until all queued writes have finished. */
  flush(): Promise<void> {
    return this.saving;
  }

  private writeGuard: (() => string | null) | null = null;

  /**
   * Lets the Learning Center refuse changes to the practice records in a tab that isn't running
   * the lesson (e.g. a form left open in a second tab), so they can't move a lesson on elsewhere.
   * The guard returns why a change is refused, or null.
   */
  setPracticeWriteGuard(guard: (() => string | null) | null): void {
    this.writeGuard = guard;
  }

  /** Applies a change to the active dataset. Throws (without saving) if the action throws. */
  commit<R>(action: (data: AppData) => { data: AppData } & R): R {
    const refused = this.state.dataset === 'practice' ? (this.writeGuard?.() ?? null) : null;
    if (refused) throw new DomainError(refused);
    const before = this.state.data;
    const result = action(before);
    // Every change to inventory cost is dated in the ledger; a closed month's figures can't change.
    const tracked = trackChanges(before, result.data);
    assertClosedMonthsUnchanged(before, tracked);
    assertFinalizedYearsUnchanged(before, tracked);
    const data = upsertSnapshot(tracked);
    const dataset = this.state.dataset;
    this.set({ data });
    void this.persist(() => this.storage.putData(dataset, data), 'data');
    if (dataset === 'real' && this.state.persistGranted === false) void this.requestPersistence();
    return result;
  }

  /** After a failed save: writes the records and settings shown now again (they're still in memory). */
  async retrySave(): Promise<boolean> {
    const { dataset, data, settings } = this.state;
    await this.persist(async () => {
      await this.storage.putData(dataset, data);
      await this.storage.putSettings(settings);
    }, 'data');
    return this.state.saveError === null;
  }

  /** Like commit, for actions that just return the new data. */
  update(action: (data: AppData) => AppData): void {
    this.commit((d) => ({ data: action(d) }));
  }

  updateSettings(patch: Partial<Settings>): void {
    const settings = { ...this.state.settings, ...patch };
    this.set({ settings });
    void this.persist(() => this.storage.putSettings(settings), 'settings');
  }

  async requestPersistence(): Promise<boolean> {
    if (typeof navigator === 'undefined' || !navigator.storage?.persist) return false;
    try {
      const granted = await navigator.storage.persist();
      this.set({ persistGranted: granted });
      return granted;
    } catch {
      return false;
    }
  }

  /** True while a Learning Center practice lesson has the practice records open. */
  get practicing(): boolean {
    return this.state.dataset === 'practice' || this.state.settings.practiceActive;
  }

  /**
   * Data management (backups, restores, imports, demo switching and resets, erasing) only ever
   * acts on your own or the demo records, so it's refused while the practice records are open.
   * Enforced here, not only by disabled buttons.
   */
  assertCanManageData(): void {
    if (this.practicing) throw new PracticeLockError();
  }

  async setDemoActive(active: boolean): Promise<void> {
    this.assertCanManageData();
    await this.flush();
    const dataset: DatasetId = active ? 'demo' : 'real';
    const data = await this.loadDataset(dataset);
    const settings = { ...this.state.settings, demoActive: active, practiceActive: false };
    this.set({ dataset, data, settings });
    await this.persist(() => this.storage.putSettings(settings), 'settings');
  }

  /**
   * Switches to the practice dataset for a Learning Center lesson. `fresh` starts it empty
   * (restarting a lesson never piles up duplicate practice records). Real and demo data are
   * not read or written while practicing.
   */
  async enterPractice(fresh: boolean): Promise<void> {
    await this.flush();
    if (fresh) await this.storage.clearDataset('practice');
    const data = await this.loadDataset('practice');
    const settings = { ...this.state.settings, practiceActive: true };
    this.set({ dataset: 'practice', data, settings });
    await this.persist(() => this.storage.putSettings(settings), 'settings');
  }

  /** Leaves practice: back to the demo or the real records, exactly as they were. */
  async exitPractice(): Promise<void> {
    if (this.state.dataset !== 'practice' && !this.state.settings.practiceActive) return;
    await this.flush();
    const settings = { ...this.state.settings, practiceActive: false };
    const dataset = datasetFor(settings);
    const data = await this.loadDataset(dataset);
    this.set({ dataset, data, settings });
    await this.persist(() => this.storage.putSettings(settings), 'settings');
  }

  async resetDemo(): Promise<void> {
    this.assertCanManageData();
    await this.flush();
    await this.storage.clearDataset('demo');
    if (this.state.dataset === 'demo') {
      const data = await this.loadDataset('demo');
      this.set({ data, datasetRevision: this.state.datasetRevision + 1 });
    }
    this.post('data', 'demo');
  }

  /** Permanently erases the real dataset and its photos. */
  async clearRealData(): Promise<void> {
    this.assertCanManageData();
    await this.flush();
    await this.storage.clearDataset('real');
    if (this.state.dataset === 'real') this.set({ data: startLedger(emptyData()), datasetRevision: this.state.datasetRevision + 1 });
    this.post('data', 'real');
  }

  /**
   * Replaces the active dataset with a restored backup. New records are written before old
   * ones are removed, so a failure part-way (e.g. storage full) leaves the current data intact.
   * Photos get fresh ids so a backup restored into another dataset can't collide with it.
   */
  /** Replaces the open records with a backup's, then reads them back from storage to confirm they were all saved. */
  async restore(backup: ParsedBackup, restoreSettings: boolean): Promise<{ verified: boolean; problems: string[] }> {
    this.assertCanManageData();
    await this.flush();
    this.assertCanManageData();
    const dataset = this.state.dataset;
    const now = new Date().toISOString();
    const idMap = new Map(backup.photos.map((p) => [p.id, newId()]));
    const photos: PhotoRecord[] = backup.photos.map((p) => ({ id: idMap.get(p.id)!, full: p.full, thumb: p.thumb, dataset, createdAt: now }));
    const data: AppData = startLedger({
      ...backup.data,
      items: backup.data.items.map((i) => ({ ...i, photoIds: i.photoIds.flatMap((id) => (idMap.has(id) ? [idMap.get(id)!] : [])) })),
    });
    const oldPhotoIds = (await this.storage.listPhotos(dataset)).map((p) => p.id);
    await this.storage.putPhotos(photos);
    if (import.meta.env.MODE === 'askai' && dataset === 'demo') changeGeneration();
    await this.storage.putData(dataset, data);
    this.set({ data, datasetRevision: this.state.datasetRevision + 1 });
    await this.storage.deletePhotos(oldPhotoIds).catch(() => undefined);
    const problems = await this.checkStored(dataset, data, photos.length);
    if (restoreSettings) {
      // Which dataset is open stays as it is; tutorial progress comes from the backup, minus any running lesson.
      const { demoActive, practiceActive, onboarded, lastBackupAt } = this.state.settings;
      this.updateSettings({
        ...backup.settings,
        demoActive,
        practiceActive,
        onboarded,
        lastBackupAt,
        tutorial: {
          ...backup.settings.tutorial,
          // A backup never brings the welcome back once it was dealt with here.
          welcome: backup.settings.tutorial.welcome === 'pending' ? this.state.settings.tutorial.welcome : backup.settings.tutorial.welcome,
          active: null,
        },
      });
    }
    this.post('data', dataset);
    return { verified: problems.length === 0, problems };
  }

  /** Compares what storage now holds with what was meant to be saved: record counts by kind, and photos. */
  private async checkStored(dataset: DatasetId, expected: AppData, photoCount: number): Promise<string[]> {
    try {
      const want = countRecords(expected);
      const got = countRecords(sanitizeAppData(await this.storage.getData(dataset)));
      const problems = Object.entries(want)
        .filter(([key, n]) => got[key] !== n)
        .map(([key, n]) => `${key}: ${got[key] ?? 0} saved of ${n}`);
      const storedPhotos = (await this.storage.listPhotos(dataset)).length;
      if (storedPhotos < photoCount) problems.push(`photos: ${storedPhotos} saved of ${photoCount}`);
      return problems;
    } catch (e) {
      return [`the saved records couldn’t be read back (${e instanceof Error ? e.message : 'unknown error'})`];
    }
  }

  /** Applies a CSV import to the open records (refused while practicing). */
  importInventory<R>(apply: (data: AppData) => { data: AppData } & R): R {
    this.assertCanManageData();
    return this.commit(apply);
  }

  /** A backup file of the open records (refused while practicing: practice records aren't yours to back up). */
  async createBackupFile(): Promise<{ file: ReturnType<typeof createBackup>; dataset: DatasetId }> {
    this.assertCanManageData();
    await this.flush();
    this.assertCanManageData();
    const { settings, data, dataset } = this.state;
    const photos = await this.storage.listPhotos(dataset);
    return { file: createBackup(dataset, settings, data, photos), dataset };
  }

  /** Deletes the stored practice records (Learning Center → "Delete practice records"); never while practicing. */
  async clearPractice(): Promise<void> {
    this.assertCanManageData();
    await this.flush();
    await this.storage.clearDataset('practice');
  }

  async savePhotos(photos: Omit<PhotoRecord, 'dataset'>[]): Promise<void> {
    await this.storage.putPhotos(photos.map((p) => ({ ...p, dataset: this.state.dataset })));
  }

  async deletePhotos(ids: string[]): Promise<void> {
    await this.storage.deletePhotos(ids);
  }

  /** Removes stored photos no item refers to (e.g. from an abandoned "add item" form). */
  private async cleanOrphanPhotos(dataset: DatasetId): Promise<void> {
    try {
      const used = new Set(this.state.data.items.flatMap((i) => i.photoIds));
      const cutoff = Date.now() - 60 * 60 * 1000;
      const orphans = (await this.storage.listPhotos(dataset))
        .filter((p) => !used.has(p.id) && Date.parse(p.createdAt) < cutoff)
        .map((p) => p.id);
      if (orphans.length) await this.storage.deletePhotos(orphans);
    } catch {
      // Best effort; orphans are harmless.
    }
  }
}

export const store = new AppStore();

export function useAppState<T>(selector: (s: AppState) => T): T {
  return useSyncExternalStore(store.subscribe, () => selector(store.getState()));
}

export const useData = () => useAppState((s) => s.data);
export const useSettings = () => useAppState((s) => s.settings);
