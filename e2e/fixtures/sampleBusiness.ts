// A realistic "sample business" built with the app's own domain actions, dated relative to today,
// for QA sweeps (and as a starting point for beta testers who want to see every feature with data).
// It exercises every record type: items in several categories, sales on several platforms, a
// bulk lot split by value, a Max Bid draft, a plan that was bought as a lot (Predicted vs. actual),
// sources, a sourcing trip with expenses, logged time, eBay reports (with payouts), a count,
// a closed month, reserves with a deposit, and an upcoming obligation.
//
// Not used by the app itself. Output: a StockPilot backup (restore it from Settings → Restore).

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { addItem, adjustQuantity, completeCount, recordSale, restockItem, setCount, startCount } from '../../src/domain/actions';
import { createBidPlan, defaultAssumptions, lotPrefillFromPlan, recordBidPurchase } from '../../src/domain/bids';
import { decideStep, closeMonth } from '../../src/domain/close';
import { addDays, todayISO } from '../../src/domain/dates';
import { startLedger, trackChanges } from '../../src/domain/ledger';
import { createLot } from '../../src/domain/lots';
import { addCategory, addEntry, addObligation, setTaxPercent } from '../../src/domain/planning';
import { addTimeEntry, assignSource, createSession, resolveSource } from '../../src/domain/sourcing';
import { defaultSettings, emptyData, type AppData, type Settings, type UserMode } from '../../src/domain/types';
import { closeChecklist } from '../../src/insights/closeChecklist';
import { applyImport, previewImport } from '../../src/marketplace/reports';
import { createBackup, type BackupFile } from '../../src/data/backup';

const clockAt = (date: string) => ({ now: new Date(`${date}T15:00:00`) });

/** Applies an action the way the app's store does: the inventory ledger records what changed. */
function tracked<R extends { data: AppData }>(data: AppData, date: string, fn: (d: AppData) => R): R {
  const r = fn(data);
  return { ...r, data: trackChanges(data, r.data, clockAt(date)) };
}

function sell(data: AppData, itemId: string, qty: number, price: number, date: string, platform: string, fees = 0, shipping = 0) {
  return tracked(data, date, (d) =>
    recordSale(d, { itemId, quantity: qty, salePrice: price, priceMode: 'per_unit', fees, shipping, saleDate: date, platform }, clockAt(date)),
  ).data;
}

function monthOf(date: string) {
  return date.slice(0, 7);
}

/** Decides every checklist step of a finished month (acknowledging issues, with reasons) and closes it. */
export function closeWholeMonth(data: AppData, settings: Settings, month: string, today: string): AppData {
  let d = data;
  for (const s of closeChecklist(d, settings, month, today).steps) {
    const attention = s.issues.some((i) => i.severity === 'attention');
    const na = s.canNA && !s.canReview;
    d = decideStep(
      d,
      settings,
      month,
      s.step,
      na ? 'na' : attention ? 'acknowledged' : s.canReview ? 'reviewed' : 'na',
      na ? 'Not done this month.' : attention ? 'Known; noted for the accountant.' : '',
      today,
      clockAt(today),
    );
  }
  return closeMonth(d, settings, month, { acknowledged: true, note: 'Sample close.' }, today, clockAt(today)).data;
}

export function buildSampleBusiness(today: string = todayISO(), mode: UserMode = 'reseller'): { data: AppData; settings: Settings } {
  const day = (n: number) => addDays(today, -n);
  const settings: Settings = { ...defaultSettings(), onboarded: true, mode, collectorSalesEnabled: true };
  settings.tutorial = { ...settings.tutorial, welcome: 'skipped' };
  // The ledger runs from four months back, before any record, so roll-forwards can be verified.
  let data = startLedger(emptyData(), clockAt(day(125)));

  // --- Items and sales ------------------------------------------------------------------------
  const add = (n: number, input: Parameters<typeof addItem>[1]) => {
    const r = tracked(data, day(n), (d) => addItem(d, { purchaseDate: day(n), ...input }, clockAt(day(n))));
    data = r.data;
    return r.item;
  };
  const jacket = add(118, { name: 'Vintage Levi’s denim jacket', category: 'Apparel', quantity: 3, unitCost: 18, askingPrice: 65, estimatedValue: 70, condition: 'Used — excellent', location: 'Rack A', sku: 'APP-001', lowStockThreshold: 1 });
  const switchConsole = add(112, { name: 'Nintendo Switch OLED console', category: 'Electronics', quantity: 2, unitCost: 160, askingPrice: 265, estimatedValue: 270, condition: 'Used — good', location: 'Shelf 2' });
  const cards = add(105, { name: 'Pokémon booster pack (sealed)', category: 'Trading cards', quantity: 24, unitCost: 4.25, askingPrice: 7.5, estimatedValue: 8, condition: 'Sealed', location: 'Bin 4', lowStockThreshold: 6 });
  const lamp = add(96, { name: 'Mid-century brass table lamp', category: 'Home', quantity: 1, unitCost: 22, askingPrice: 95, estimatedValue: 110, condition: 'Used — good', location: 'Shelf 1' });
  const sneakers = add(80, { name: 'Nike Dunk Low “Panda” size 10', category: 'Sneakers', quantity: 2, unitCost: 95, askingPrice: 150, estimatedValue: 140, condition: 'New with box' });
  const candles = add(70, { name: 'Soy candle — Lavender 8oz', category: 'Candles', quantity: 40, unitCost: 3.4, askingPrice: 18, lowStockThreshold: 10, location: 'Workshop' });
  add(40, { name: 'Sega Genesis cartridge lot', category: 'Video games', quantity: 6, unitCost: 5, askingPrice: 20 });
  add(12, { name: 'Leather messenger bag', category: 'Apparel', quantity: 1, unitCost: 0, askingPrice: 85, notes: 'Found at a curb; cost $0.' });

  data = sell(data, jacket.id, 1, 62, day(100), 'eBay', 8.18, 9.5);
  data = sell(data, switchConsole.id, 1, 255, day(90), 'Facebook Marketplace');
  data = sell(data, cards.id, 6, 7.25, day(75), 'TCGplayer', 4.79, 1.2);
  data = sell(data, jacket.id, 1, 58, day(60), 'Poshmark', 11.6);
  data = sell(data, candles.id, 12, 18, day(45), 'Etsy', 23.76);
  data = sell(data, sneakers.id, 1, 142, day(33), 'eBay', 18.6, 14.2);
  // Recorded in date order: a sale captures the item's cost at the time it's recorded.
  data = tracked(data, day(30), (d) => restockItem(d, candles.id, 20, 3.1, clockAt(day(30)))).data;
  data = tracked(data, day(25), (d) => adjustQuantity(d, cards.id, cards.quantity - 6 - 1, 'Damaged in shipping', clockAt(day(25)))).data;
  data = sell(data, cards.id, 8, 7.5, day(20), 'In person');
  data = sell(data, candles.id, 10, 16, day(9), 'Craft fair');
  data = sell(data, lamp.id, 1, 89, day(4), 'eBay', 11.75, 18.4);

  // --- A bulk lot split by estimated value, partly sold ---------------------------------------
  const lot = tracked(data, day(65), (d) =>
    createLot(
      d,
      {
        name: 'Estate sale box — kitchenware',
        purchasePrice: 120,
        extraCosts: [{ label: 'Buyer’s premium', amount: 12 }, { label: 'Gas', amount: 8 }],
        purchaseDate: day(65),
        source: '',
        notes: 'Sample bulk lot.',
        method: 'relative_value',
        lines: [
          { name: 'Le Creuset dutch oven', quantity: 1, estimatedUnitValue: 180, category: 'Kitchen' },
          { name: 'Pyrex bowl set', quantity: 2, estimatedUnitValue: 45, category: 'Kitchen' },
          { name: 'Cast iron skillet', quantity: 3, estimatedUnitValue: 30, category: 'Kitchen' },
        ],
      },
      clockAt(day(65)),
    ),
  );
  data = lot.data;
  data = sell(data, lot.items[0].id, 1, 165, day(50), 'eBay', 21.6, 24);
  data = sell(data, lot.items[2].id, 2, 32, day(28), 'Facebook Marketplace');

  // --- Max Bid: a draft plan, and a plan that was bought (Predicted vs. actual) -----------------
  data = createBidPlan(
    data,
    { name: 'Storage unit #214 — Tuesday auction', description: 'Furniture and boxes, photos only.', kind: 'storage_unit', assumptions: { ...defaultAssumptions(), totalResaleValue: 1500, targetRoiPct: 80, buyerPremiumPct: 10, salesTaxPct: 7, budget: 600, plannedBid: 450 } },
    clockAt(day(2)),
  ).data;
  const planned = createBidPlan(
    data,
    {
      name: 'Electronics pallet',
      description: 'Returns pallet, manifested.',
      kind: 'pallet',
      assumptions: {
        ...defaultAssumptions(),
        valueMode: 'items',
        targetRoiPct: 60,
        items: [
          { id: 'p-speaker', name: 'Bluetooth speaker', quantity: 4, unitValue: 45, category: 'Electronics', condition: 'Open box', notes: '', aiFields: [] },
          { id: 'p-headphones', name: 'Noise-cancelling headphones', quantity: 2, unitValue: 120, category: 'Electronics', condition: 'Open box', notes: '', aiFields: [] },
        ],
      },
    },
    clockAt(day(58)),
  );
  data = planned.data;
  const prefill = lotPrefillFromPlan(planned.plan, 175, day(55));
  const bought = tracked(data, day(55), (d) => recordBidPurchase(d, planned.plan.id, prefill.input, prefill.lineBidItemIds, clockAt(day(55))));
  data = bought.data;
  data = sell(data, bought.items[0].id, 2, 42, day(40), 'eBay', 10.92, 16);
  data = sell(data, bought.items[1].id, 1, 135, day(18), 'eBay', 17.55, 9.8);

  // --- Sources, a trip with expenses, and logged time ---------------------------------------------
  const thrift = resolveSource(data, 'Goodwill — Main St', 'thrift', clockAt(day(118)));
  data = assignSource(thrift.data, 'item', jacket.id, thrift.sourceId, clockAt(day(118)), { newRecord: true });
  const estate = resolveSource(data, 'Maple Ave estate sale', 'estate_sale', clockAt(day(65)));
  data = assignSource(estate.data, 'lot', lot.lot.id, estate.sourceId, clockAt(day(65)), { newRecord: true });
  const trip = createSession(
    data,
    { name: 'Saturday thrift run', date: day(118), sourceIds: [thrift.sourceId!], notes: '', expenses: [{ label: 'Gas', amount: 14.5, kind: 'operating' }], split: null },
    clockAt(day(118)),
  );
  data = trip.data;
  data = addTimeEntry(data, { date: day(118), minutes: 150, activity: 'sourcing', links: [{ kind: 'session', id: trip.session.id, sharePct: null }], split: 'equal' }, clockAt(day(118))).data;
  data = addTimeEntry(data, { date: day(65), minutes: 90, activity: 'sourcing', links: [{ kind: 'source', id: estate.sourceId!, sharePct: null }], split: 'equal' }, clockAt(day(65))).data;
  data = addTimeEntry(data, { date: day(20), minutes: 45, activity: 'listing', links: [], split: 'equal' }, clockAt(day(20))).data;

  // --- eBay reports (the sanitized fixtures shipped with the tests) -------------------------------
  const fixtures = fileURLToPath(new URL('../../src/marketplace/fixtures/', import.meta.url));
  for (const f of ['ebay-transactions-2026-02.csv', 'ebay-payouts-2026-02.csv']) {
    const text = readFileSync(fixtures + f, 'utf8');
    data = applyImport(data, previewImport(text, f, data), clockAt(day(1))).data;
  }

  // --- A count with an approved shortage --------------------------------------------------------
  let counted = startCount(data, { category: 'Apparel', location: null }, clockAt(day(15)));
  for (const i of counted.items.filter((x) => x.category === 'Apparel')) counted = setCount(counted, i.id, i.quantity);
  data = tracked(data, day(15), () => completeCount(counted, [], clockAt(day(15)))).data;

  // --- Close the oldest finished month that has records -------------------------------------------
  const firstMonth = monthOf(day(118));
  if (firstMonth < monthOf(today)) data = closeWholeMonth(data, settings, firstMonth, today);

  // --- Planning: a 25% tax reserve with a deposit, an equipment goal, an upcoming obligation -----
  data = setTaxPercent(data, 25, clockAt(day(3)));
  const tax = data.planning.categories.find((c) => c.kind === 'tax');
  if (tax) data = addEntry(data, { categoryId: tax.id, date: day(3), kind: 'deposit', amount: 150, note: 'Moved to savings.' }, {}, clockAt(day(3))).data;
  data = addCategory(data, { name: 'New camera', kind: 'equipment', mode: 'goal', goal: 600 }, clockAt(day(3))).data;
  data = addObligation(data, { description: 'Quarterly estimated tax', category: 'tax_payment', dueDate: addDays(today, 25), amount: 400, recurrence: 'none' }, clockAt(day(3))).data;

  return { data, settings };
}

export function sampleBusinessBackup(today?: string, mode?: UserMode): BackupFile {
  const { data, settings } = buildSampleBusiness(today, mode);
  return createBackup('real', settings, data, []);
}
