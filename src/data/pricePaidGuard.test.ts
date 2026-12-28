import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { DB_VERSION, IndexedDbStorage, NEWER_RECORDS_DB_VERSION, StorageTooNewError } from './storage';
import { newerRecords } from './newerRecords';
import { backupVersionFor, createBackup, parseBackup } from './backup';
import { AppStore } from './store';
import { createLot, type LotInput } from '../domain/lots';
import { defaultSettings, emptyData, type AppData } from '../domain/types';
import { clock } from '../domain/testUtils';

// The price-paid guard (docs/PRICE_PAID_GUARD.md), with disposable in-memory databases. "Older
// build" is any guarded build before price paid (beta RC1 to 12e628e): it opens version 2, lets go
// when another tab asks for a newer version, and is refused a database newer than 2.

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

const receipt = (method: LotInput['method']): LotInput => ({
  name: 'Thrift store receipt',
  purchasePrice: 40,
  extraCosts: [{ label: 'Sales tax', amount: 4 }],
  purchaseDate: '2026-10-01',
  source: 'Northside Thrift',
  notes: '',
  method,
  lines: [
    { name: 'Lamp', quantity: 1, estimatedUnitValue: null, pricePaid: method === 'price_paid' ? 10 : null },
    { name: 'Jacket', quantity: 3, estimatedUnitValue: null, pricePaid: method === 'price_paid' ? 30 : null },
  ],
});
const pricePaidData = () => createLot(emptyData(), receipt('price_paid'), clock()).data;
const equalData = () => createLot(emptyData(), receipt('equal'), clock()).data;

/** What the database holds, read the way an older build would if it could open it. */
async function raw(factory: IDBFactory): Promise<{ version: number; real: unknown }> {
  const db = await req(factory.open('stockpilot'));
  const real = await req(db.transaction('kv').objectStore('kv').get('data:real'));
  const version = db.version;
  db.close();
  return { version, real };
}

/** Opens the database the way an older guarded build does: version 2, letting go on a version change. */
async function openAsOlderBuild(factory: IDBFactory, onLetGo: () => void): Promise<IDBDatabase> {
  const open = factory.open('stockpilot', 2);
  open.onupgradeneeded = () => {
    open.result.createObjectStore('kv');
    open.result.createObjectStore('photos', { keyPath: 'id' }).createIndex('by_dataset', 'dataset');
  };
  const db = await req(open);
  db.onversionchange = () => {
    db.close();
    onLetGo();
  };
  return db;
}

describe('which records an older build would damage', () => {
  it('price paid, a cost set by hand, and the document fields; nothing else', () => {
    expect(newerRecords(emptyData())).toBe(null);
    expect(newerRecords(equalData())).toBe(null);
    expect(newerRecords(pricePaidData())).toBe('price_paid');
    const withDocument = equalData();
    (withDocument.lots[0] as unknown as Record<string, unknown>).sourceDocument = { sha256: 'a'.repeat(64) };
    expect(newerRecords(withDocument)).toBe('documents');
    const withIdentifier: AppData = { ...emptyData(), items: [{ ...equalData().items[0], sourceIdentifier: { kind: 'upc', value: '012345678905' } } as never] };
    expect(newerRecords(withIdentifier)).toBe('documents');
  });

  it('the same records make a version-2 backup, which an older build refuses', () => {
    expect(backupVersionFor(equalData())).toBe(1);
    expect(backupVersionFor(pricePaidData())).toBe(2);
    const withDocument = equalData();
    (withDocument.items[0] as unknown as Record<string, unknown>).sourceDocument = { sha256: 'b'.repeat(64) };
    expect(backupVersionFor(withDocument)).toBe(2);
    expect(createBackup('real', defaultSettings(), withDocument, []).version).toBe(2);
  });
});

describe('price-paid guard: database version 3 on the first save that needs it', () => {
  it('1. a save without price paid leaves the database at version 2', async () => {
    const factory = new IDBFactory();
    const storage = await IndexedDbStorage.open(factory);
    await storage.putData('real', equalData());
    await storage.putSettings(defaultSettings());
    expect(await storage.version()).toBe(DB_VERSION);
    expect((await raw(factory)).version).toBe(2);
  });

  it('1b. a save with a document field (receipt reader) raises it too; erasing the records does not lower it', async () => {
    const factory = new IDBFactory();
    const storage = await IndexedDbStorage.open(factory);
    const data = equalData();
    (data.lots[0] as unknown as Record<string, unknown>).sourceDocument = { sha256: 'c'.repeat(64) };
    await storage.putData('real', data);
    expect(await raw(factory)).toEqual({ version: 3, real: data });
    await storage.clearDataset('real');
    expect(await raw(factory)).toEqual({ version: 3, real: undefined });
  });

  it('2a. the first price-paid save raises the database to version 3 and holds the save', async () => {
    const factory = new IDBFactory();
    const storage = await IndexedDbStorage.open(factory);
    await storage.putSettings(defaultSettings());
    const data = pricePaidData();
    await storage.putData('real', data);
    expect(await storage.version()).toBe(NEWER_RECORDS_DB_VERSION);
    const after = await raw(factory);
    expect(after.version).toBe(3);
    expect(after.real).toEqual(data);
    // The same connection keeps working: settings, a later save, a read.
    await storage.putSettings({ ...defaultSettings(), onboarded: true });
    expect(await storage.getSettings()).toMatchObject({ onboarded: true });
    const later = equalData();
    await storage.putData('real', later);
    expect(await storage.getData('real')).toEqual(later);
    expect(await storage.version()).toBe(3);
  });

  it('2b. an upgrade that fails part-way leaves version 2 with the earlier records, and the save fails', async () => {
    const factory = new IDBFactory();
    const storage = await IndexedDbStorage.open(factory);
    const earlier = equalData();
    await storage.putData('real', earlier);
    // A value IndexedDB can't store makes the write inside the upgrade throw, as a full disk would fail it.
    const bad = { ...pricePaidData(), notStorable: () => undefined } as unknown as AppData;
    await expect(storage.putData('real', bad)).rejects.toBeTruthy();
    expect(await storage.version()).toBe(2);
    expect(await raw(factory)).toEqual({ version: 2, real: earlier });
    // This tab carries on at version 2, and a later good save raises it.
    expect(await storage.getData('real')).toEqual(earlier);
    const data = pricePaidData();
    await storage.putData('real', data);
    expect(await raw(factory)).toEqual({ version: 3, real: data });
  });

  it('3. no write puts price-paid data into a version-2 database', async () => {
    // Every dataset goes through the same check: real, demo and practice.
    for (const dataset of ['practice', 'demo', 'real'] as const) {
      const f = new IDBFactory();
      const s = await IndexedDbStorage.open(f);
      await s.putData(dataset, pricePaidData());
      const db = await req(f.open('stockpilot'));
      expect(db.version).toBe(3);
      db.close();
    }
    // A database held at version 2 by an older build that won't let go: the save waits and writes nothing.
    const factory = new IDBFactory();
    let blocked = false;
    const held = await IndexedDbStorage.open(factory, { onBlocked: () => (blocked = true) });
    const holder = await req(factory.open('stockpilot', 2)); // no onversionchange: never lets go
    const data = pricePaidData();
    const save = held.putData('real', data);
    await new Promise((r) => setTimeout(r, 50));
    expect(blocked).toBe(true);
    const peek = await req(holder.transaction('kv').objectStore('kv').get('data:real'));
    expect(peek).toBeUndefined();
    holder.close();
    await save;
    expect(await raw(factory)).toEqual({ version: 3, real: data });
  });

  it('4. a version-3 database opens; a version-4 one is refused as too new', async () => {
    const at3 = new IDBFactory();
    const data = pricePaidData();
    await (await IndexedDbStorage.open(at3)).putData('real', data);
    const reopened = await IndexedDbStorage.open(at3);
    expect(await reopened.version()).toBe(3);
    expect(await reopened.getData('real')).toEqual(data);

    const at4 = new IDBFactory();
    (await req(at4.open('stockpilot', 4))).close();
    await expect(IndexedDbStorage.open(at4)).rejects.toBeInstanceOf(StorageTooNewError);
  });

  it('5. another tab of this build lets go, reopens at version 3 and sees the new lot', async () => {
    const factory = new IDBFactory();
    let replaced = false;
    const tabA = await IndexedDbStorage.open(factory);
    const tabB = await IndexedDbStorage.open(factory, { onVersionChange: () => (replaced = true) });
    await tabB.putData('real', equalData());
    const data = pricePaidData();
    await tabA.putData('real', data);
    expect(await tabB.getData('real')).toEqual(data);
    expect(await tabB.version()).toBe(3);
    expect(replaced).toBe(false);
    // Tab B keeps saving, now at version 3.
    const later = equalData();
    await tabB.putData('real', later);
    expect(await tabA.getData('real')).toEqual(later);
  });

  it('6. an older build is told to let go, and can never open the database again', async () => {
    const factory = new IDBFactory();
    let letGo = false;
    const older = await openAsOlderBuild(factory, () => (letGo = true));
    const storage = await IndexedDbStorage.open(factory);
    await storage.putData('real', pricePaidData());
    expect(letGo).toBe(true);
    expect(() => older.transaction('kv', 'readwrite')).toThrow(); // closed: it can't write
    const again = factory.open('stockpilot', 2);
    await expect(req(again)).rejects.toMatchObject({ name: 'VersionError' });
  });

  it('7. restoring a version-2 backup raises the database; restoring a version-1 backup does not', async () => {
    for (const [data, version] of [
      [equalData(), 2],
      [pricePaidData(), 3],
    ] as const) {
      const factory = new IDBFactory();
      const store = new AppStore();
      await store.init(await IndexedDbStorage.open(factory));
      const file = createBackup('real', defaultSettings(), data, []);
      expect(file.version).toBe(version === 3 ? 2 : 1);
      const result = await store.restore(parseBackup(JSON.stringify(file)), false);
      expect(result).toEqual({ verified: true, problems: [] });
      const after = await raw(factory);
      expect(after.version).toBe(version);
      expect((after.real as AppData).lots.map((l) => l.method)).toEqual(data.lots.map((l) => l.method));
    }
  });

  it('a save made through the app raises the database once, and the app carries on', async () => {
    const factory = new IDBFactory();
    const store = new AppStore();
    await store.init(await IndexedDbStorage.open(factory));
    store.update((d) => createLot(d, receipt('price_paid'), clock()).data);
    await store.flush();
    expect(store.getState().saveError).toBe(null);
    expect((await raw(factory)).version).toBe(3);
    store.update((d) => createLot(d, { ...receipt('equal'), name: 'Second receipt' }, clock()).data);
    await store.flush();
    expect(store.getState().saveError).toBe(null);
    expect(((await raw(factory)).real as AppData).lots).toHaveLength(2);
  });
});
