import { expect, it } from 'vitest';
import { createBackup, parseBackup } from '../../data/backup';
import { createLot } from '../../domain/lots';
import { defaultSettings, emptyData } from '../../domain/types';
import { clock, withItem } from '../../domain/testUtils';
import { mockStatus } from '../assistant/mock';
import { check, decode, lotInput, purchaseKey } from './review';
import { sample, field, bowl } from './fixtures';
import { bounds } from './media';

const read = (document: object, requestId = 'r') => decode({ requestId, document, usage: { allowance: mockStatus.allowance } }, 'r', 'purchase_document', 2).draft;
const inspect = (doc: object) => check(read(doc), emptyData(), [], 'USD', '', '2026-12-27');
it('keeps printed and normalized data separate and checks the arithmetic in cents', () => {
  expect(inspect(sample())).toMatchObject({ errors: [], warnings: [], duplicates: [] });
  const doc = sample();
  doc.items[0].unitPrice = field('3.12','high','3.13');
  doc.items[1].lineTotal = field('2.20');
  doc.total = field('9.99');
  const result = inspect(doc);
  expect(result.warnings.join(' ')).toMatch(/6.24.*8.20.*9.00.*9.99/);
  expect(read(doc).items[0].unitPrice.issue).toBe('Check printed digits');
});

it('catches shifted decimals and checks a receipt with no printed subtotal without filling it in', () => {
  const doc = sample();
  doc.subtotal = field(null);
  doc.total = field('90.0', 'high', '$9.00');
  expect(read(doc).total.issue).toContain('decimal');
  expect(read(doc).subtotal.value).toBe('');
  expect(inspect(doc).warnings.join(' ')).toMatch(/Lines.*9\.00.*90\.00/);
});

it('flags refunds and foreign currency and does not assume a missing date or quantity', () => {
  const doc = sample();
  doc.currency = field('CAD');
  doc.date = { ...field(null,'low','01/02/24'), missing: 'ambiguous' };
  doc.items[0].quantity = { ...field(null,'low','?'), missing: 'unreadable' };
  doc.items[0].lineTotal = field(null,'low','-6.00');
  doc.unreadablePages = [2];
  const { errors, warnings } = inspect(doc);
  expect(errors.join(' ')).toMatch(/quantity.*refund.*USD.*purchase date/i);
  expect(warnings[0]).toContain('Unreadable pages');
  expect(read(doc).date).toMatchObject({ value: '', issue: 'Ambiguous' });
  expect(read(doc).items[0].quantity.issue).toBe('Unreadable');
});

it('requires manual discount handling and uses equal cost without inventing resale values', () => {
  const doc = sample();
  doc.discount = field('1.50');
  doc.total = field('7.50');
  expect(inspect(doc).warnings).toEqual([expect.stringContaining('Discount')]);
  const { items, lot } = createLot(emptyData(), lotInput(read(doc), 6.5), clock());
  expect(lot.method).toBe('equal');
  expect(items.map(i => [i.unitCost, i.estimatedValue])).toEqual([[2.5,null],[2.5,null]]);
});

it('refuses mismatches, unreadable data, invalid page indices and 101 lines without accepting a partial answer', () => {
  expect(() => read(sample(), 'other')).toThrow();
  expect(() => read({ ...sample(), readable: false })).toThrow(/Unreadable/);
  expect(() => read({ ...sample(), items: [{ ...bowl, page: 3 }] })).toThrow();
  expect(() => read({ ...sample(), items: Array(101).fill(bowl) })).toThrow();
  expect(() => read({ ...sample(), items: [{ ...bowl, name: 'not a field' }] })).toThrow();
  expect(() => read({ ...sample(), kind: 'item_photo' })).toThrow();
  const draft = read({ ...sample(), items: Array(100).fill(bowl) });
  expect(createLot(emptyData(), lotInput(draft, 600), clock()).items).toHaveLength(100);
});

it('warns on original bytes, seller and number, seller/date/total, and inventory independently', async () => {
  const draft = read(sample());
  const hash = 'a'.repeat(64), second = 'b'.repeat(64);
  const key = await purchaseKey('Made Up Shop', '123');
  const { data } = createLot(withItem({ name:'Something else', sku:'DEMO' }).data, lotInput(draft,8), clock());
  const saved = check(draft, data, [], 'USD', '');
  expect(saved.duplicates).toContain('Possible duplicate purchase from this seller.');
  data.lots[0].sourceDocument = { sha256: hash, otherPages:[second], addedAt:'2024-02-01', kind:'invoice', purchaseKey:key };
  draft.date.value = '2024-03-01';
  draft.items[0].identifier.value = 'demo';
  expect(check(draft,data,[second],'USD',key).duplicates.join(' ')).toMatch(/added this file.*Already in inventory.*duplicate purchase/i);
  expect(check(draft,data,[],'USD','').duplicates.join(' ')).not.toContain('duplicate purchase');
});

it('round-trips only allowed fingerprint fields, tolerates older records and rejects malformed hashes', () => {
  const { data } = createLot(emptyData(), lotInput(read(sample()),8), clock());
  const roundtrip = () => parseBackup(JSON.stringify(createBackup('demo', defaultSettings(), data, []))).data;
  expect(roundtrip().lots[0].sourceDocument).toBeUndefined();
  const meta = { sha256:'a'.repeat(64), kind:'invoice' as const, addedAt:'2024-02-01' };
  data.lots[0].sourceDocument = meta;
  data.items[0].sourceDocument = { ...meta, kind:'item_photo' };
  Object.assign(meta,{ rawPages:'private' });
  const restored = roundtrip();
  expect(restored.lots[0].sourceDocument?.sha256).toBe(meta.sha256);
  expect(restored.items[0].sourceDocument?.kind).toBe('item_photo');
  expect(JSON.stringify(restored)).not.toContain('rawPages');
  meta.sha256 = 'invalid';
  expect(roundtrip().lots[0].sourceDocument).toBeUndefined();
});

it('enforces hard client ceilings even if status advertises larger values', () => {
  expect(bounds({ maxPages:100, maxPhotos:30, maxSide:8000, maxImageBytes:1e8, maxTotalBytes:1e9,
    mediaTypes:['image/jpeg'], documentsPerDay:30 })).toEqual({ pages:20, photos:4, side:2048, image:2097152, total:12582912 });
});

it('checks a barcode and the name independently, including repeat lines and restored purchases', () => {
  const { data } = withItem({ name: 'Pyrex bowl', sku: 'SP-0001' });
  const draft = read(sample());
  const first = draft.items[0], second = draft.items[1];
  first.name.value = 'Pyrex bowl';
  first.identifier.value = '012345678905';
  second.name.value = first.name.value;
  second.identifier.value = '999999';
  const rows = (stock = data) => check(draft, stock, [], 'USD', '').rows;
  expect(rows()[0]).toBe('Already in inventory');
  expect(rows(emptyData())[1]).toBe('Repeated line');
  data.items[0].sourceIdentifier = first.identifier.value;
  first.name.value = 'Mixing dish';
  const saved = parseBackup(JSON.stringify(createBackup('demo', defaultSettings(), data, []))).data;
  expect(rows(saved)[0]).toBe('Already in inventory');
  const old = createLot(emptyData(), lotInput(read(sample()),8), clock()).data;
  old.lots[0].sourceDocument = { kind:'invoice', addedAt:'2024-02-01', sha256:'c'.repeat(64) };
  old.items[0].notes = 'Example · 012345678905';
  expect(rows(old)[0]).toBe('Already in inventory');
  second.identifier.value = first.identifier.value;
  expect(rows(emptyData())[1]).toBe('Repeated line');
});

it('accepts currency grouping, harmless zeroes and a quantity with its unit price', () => {
  const doc = sample();
  doc.total = field('1234.56','high','$1,234.56');
  doc.tax = field('10.00','high','$10');
  doc.shipping = field('1234.56','high','1.234,56 €');
  doc.items[0].quantity = field('2','high','2 @ 12.99');
  doc.items[0].unitPrice = field('12.99','high','2 @ 12.99');
  const d = read(doc);
  for (const f of [d.total,d.tax,d.shipping,d.items[0].quantity,d.items[0].unitPrice]) expect(f.issue).toBe('');
  doc.items[0].quantity.value = '3';
  expect(read(doc).items[0].quantity.issue).toContain('digits');
});

it('rejects omitted lines and only lets the reviewer override a name-based return hint', () => {
  expect(() => decode({ requestId:'r', document:sample(), notes:{itemsOmitted:1},
    usage:{allowance:mockStatus.allowance} }, 'r','purchase_document',2)).toThrow(/Incomplete/);
  const doc = sample();
  doc.items[0].name = field('Return address labels');
  expect(read(doc).items[0]).toMatchObject({ possibleReturn:true, refund:false });
  doc.items[0].lineTotal = field(null, 'low', '($6.00)');
  expect(read(doc).items[0]).toMatchObject({ possibleReturn:false, refund:true });
});
