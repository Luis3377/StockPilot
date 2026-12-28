import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { DB_VERSION, IndexedDbStorage, NEWER_RECORDS_DB_VERSION, StorageTooNewError, openStorage } from './storage';

/** A database version newer than any this build knows. */
const UNKNOWN = NEWER_RECORDS_DB_VERSION + 1;

// The version guard with disposable, in-memory databases (a fresh IDBFactory per test). "Old app"
// below is the Oct 2026 release's behaviour, reproduced with the raw API: it opens version 1, creates
// the same two stores, and has no `onversionchange` handler (so it never lets go of the database).

const OLD_DATA = { schemaVersion: 1, items: [{ id: 'i1', name: 'Old lamp' }], sales: [], adjustments: [], countDraft: null, countHistory: [], snapshots: [] };
const OLD_SETTINGS = { onboarded: true, mode: 'reseller' };
const PHOTO = { id: 'p1', dataset: 'real', full: 'data:image/jpeg;base64,AAAA', thumb: 'data:image/jpeg;base64,AAAA', createdAt: '' };

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

/** Opens the database the way the Oct 2026 release does (version 1, no versionchange handler). */
function openAsOldApp(factory: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = factory.open('stockpilot', 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore('kv');
      r.result.createObjectStore('photos', { keyPath: 'id' }).createIndex('by_dataset', 'dataset');
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

async function oldAppSaves(factory: IDBFactory): Promise<IDBDatabase> {
  const db = await openAsOldApp(factory);
  const tx = db.transaction(['kv', 'photos'], 'readwrite');
  tx.objectStore('kv').put(OLD_DATA, 'data:real');
  tx.objectStore('kv').put(OLD_SETTINGS, 'settings');
  tx.objectStore('photos').put(PHOTO);
  await new Promise((r) => (tx.oncomplete = r));
  return db;
}

describe('version guard', () => {
  it('opens the database as version 2', () => {
    expect(DB_VERSION).toBe(2);
  });

  it('upgrading from the old release keeps every record exactly as it was', async () => {
    const factory = new IDBFactory();
    (await oldAppSaves(factory)).close();
    const storage = await IndexedDbStorage.open(factory);
    expect(await storage.getData('real')).toEqual(OLD_DATA);
    expect(await storage.getSettings()).toEqual(OLD_SETTINGS);
    expect(await storage.getPhoto('p1')).toEqual(PHOTO);
  });

  it('while an old tab is open, the new version waits (and says so), then opens when it closes', async () => {
    const factory = new IDBFactory();
    const oldTab = await oldAppSaves(factory);
    let blocked = 0;
    let opened = false;
    const opening = IndexedDbStorage.open(factory, { onBlocked: () => blocked++ }).then((s) => {
      opened = true;
      return s;
    });
    await new Promise((r) => setTimeout(r, 50));
    expect(blocked).toBe(1);
    expect(opened).toBe(false);
    // The old tab can still save while it's open (nothing is lost)…
    const tx = oldTab.transaction('kv', 'readwrite');
    tx.objectStore('kv').put({ ...OLD_DATA, items: [...OLD_DATA.items, { id: 'i2', name: 'Late edit' }] }, 'data:real');
    await new Promise((r) => (tx.oncomplete = r));
    // …and once it's closed, the new version opens and sees that last save.
    oldTab.close();
    const storage = await opening;
    expect(((await storage.getData('real')) as typeof OLD_DATA).items.map((i) => i.name)).toEqual(['Old lamp', 'Late edit']);
  });

  it('once the new version has opened it, the old release can no longer open the database', async () => {
    const factory = new IDBFactory();
    (await oldAppSaves(factory)).close();
    (await IndexedDbStorage.open(factory)).toString();
    await expect(openAsOldApp(factory)).rejects.toMatchObject({ name: 'VersionError' });
  });

  it('a newer version in another tab takes over: this tab lets go and is told', async () => {
    const factory = new IDBFactory();
    let replaced = false;
    await IndexedDbStorage.open(factory, { onVersionChange: () => (replaced = true) });
    const newer = await req(factory.open('stockpilot', UNKNOWN)); // not blocked
    expect(replaced).toBe(true);
    expect(newer.version).toBe(UNKNOWN);
    newer.close();
  });

  it('records saved by a newer version are never hidden behind an empty, unsaved session', async () => {
    const factory = new IDBFactory();
    (await req(factory.open('stockpilot', UNKNOWN))).close();
    await expect(IndexedDbStorage.open(factory)).rejects.toBeInstanceOf(StorageTooNewError);
    const global = globalThis as { indexedDB: IDBFactory };
    const saved = global.indexedDB;
    global.indexedDB = factory;
    try {
      await expect(openStorage()).rejects.toBeInstanceOf(StorageTooNewError);
    } finally {
      global.indexedDB = saved;
    }
  });
});
