import { addItem, recordSale, saleUnitCost } from '../domain/actions';
import { computeSale } from '../domain/calc';
import { todayISO } from '../domain/dates';
import { exactPerUnit, fromCents, multiplyMoney, roundMoney, sumMoney, toCents } from '../domain/money';
import { emptyData, type AppData } from '../domain/types';
import { parseArguments, validArguments } from './contract';

export type Preview = {
  kind: 'purchase' | 'sale' | 'what_if' | 'target';
  name: string; quantity: number; total: number; fees?: number; shipping?: number;
  cost?: number; profit?: number; targetEach?: number;
};

function stock(data: AppData) {
  return data.items.map(({ name, sku, quantity, unitCost }) => ({ name, sku, quantity, unitCost }));
}

// Each instance owns a fresh, in-memory ledger. No store, backups or browser database.
export class Demo {
  private data = addItem(addItem(emptyData(), { name: 'Desk lamp', quantity: 6, unitCost: 10 }).data,
    { name: 'Game controller', quantity: 4, unitCost: 15 }).data;
  private pending?: { preview: Preview; next: AppData; identity: string; purchaseId?: string };
  comparison?: Preview;
  blocked = false;
  get items() { return stock(this.data); }
  get draft() { return this.pending?.preview; }
  discard() { this.pending = undefined; this.comparison = undefined; this.blocked = false; }

  // Only the separate, explicit on-screen confirmation calls this method.
  confirm() {
    if (!this.pending || this.blocked) return false;
    this.data = this.pending.next;
    this.discard();
    return true;
  }

  run(name: string, raw: string) {
    const edit = name === 'purchase' || name === 'sale';
    const args = parseArguments(raw);
    const target = name === 'purchase' ? args?.name : args?.sku;
    const identity = typeof target !== 'string' ? '' : name === 'purchase' ? target.trim().toLowerCase() : target;
    // A malformed attempt at a different transaction must leave the original
    // draft reviewable. Only a known matching edit can invalidate it.
    if (edit && this.pending && (this.pending.preview.kind !== name || !identity || this.pending.identity !== identity)) {
      return { error: 'I kept the current draft. End the call and confirm or discard it before starting another transaction.' };
    }
    if (edit && this.pending) this.blocked = true;
    if (!args || !validArguments(name, args)) {
      return { error: 'Unsupported request or invalid values. Clarify the details.' };
    }
    if (name === 'inventory') return { items: this.items, draft: this.draft, correctionNeeded: this.blocked };
    if (name === 'rename_purchase') {
      const pending = this.pending;
      if (!pending?.purchaseId || this.blocked || pending.identity !== String(args.currentName).trim().toLowerCase()) {
        return { error: 'Check the current purchase name and resolve any outstanding correction first.' };
      }
      const corrected = String(args.newName).trim();
      // Keep the original ID, date, exact unit cost and every existing stock item.
      const items = pending.next.items.map(i => i.id === pending.purchaseId ? { ...i, name: corrected } : i);
      this.pending = { ...pending, identity: corrected.toLowerCase(), next: { ...pending.next, items },
        preview: { ...pending.preview, name: corrected } };
      this.comparison = undefined;
      return { unsaved: this.draft };
    }
    this.comparison = undefined;
    // The shared tool schema has checked the primitive type of every field used below.
    const { quantity, amount, feePercent, fees, shipping, desiredProfit } = args as Record<string, number>;
    const total = name === 'target' ? 0 : args.basis === 'each' ? multiplyMoney(amount, quantity) : amount;
    if (total > 1000000) return { error: 'Amount exceeds the demo limit.' };
    try {
      if (name === 'purchase') {
        const item = { name: String(args.name).trim(), quantity, unitCost: exactPerUnit(total, quantity), purchaseDate: todayISO() };
        const result = addItem(this.data, item);
        if (multiplyMoney(result.item.unitCost, quantity) !== total) return { error: 'Cannot split that total exactly.' };
        this.pending = { identity, purchaseId: result.item.id, next: result.data, preview: { kind: name, name: item.name, quantity, total } };
        this.blocked = false;
        return { unsaved: this.draft };
      }
      const lot = (name === 'target' || name === 'what_if') && args.sku === 'DRAFT';
      const item = this.data.items.find(i => i.sku === args.sku);
      const source = lot ? this.draft : item;
      if (!source || (lot && (this.blocked || this.draft?.kind !== 'purchase'))) return { error: 'Check the stock SKU or prepare a purchase first.' };
      if (quantity > source.quantity) return { error: 'Only ' + source.quantity + ' available. How many units?' };
      const unitCost = lot ? exactPerUnit(this.draft!.total, quantity) : saleUnitCost(item!, quantity);
      const figures = (revenue: number) => computeSale({ unitCost, quantity, salePrice: revenue, priceMode: 'total',
        fees: sumMoney([fees, roundMoney(revenue * feePercent / 100)]), shipping, otherExpenses: 0 });
      let revenue = total;
      if (name === 'target') {
        // Search whole cents using the same fee rounding as the actual projection.
        let low = 0, high = Math.floor(100000000 / quantity);
        if (figures(fromCents(high * quantity)).netProfit < desiredProfit) return { error: 'Target unreachable within the demo limit.' };
        while (low < high) {
          const mid = Math.floor((low + high) / 2);
          if (figures(fromCents(mid * quantity)).netProfit >= desiredProfit) high = mid;
          else low = mid + 1;
        }
        revenue = fromCents(low * quantity);
      }
      const f = figures(revenue);
      const preview: Preview = { kind: name === 'target' ? 'target' : name === 'sale' ? 'sale' : 'what_if',
        name: source.name, quantity, total: revenue, fees: f.fees, shipping, profit: f.netProfit, cost: f.costOfGoods };
      if (name === 'sale') {
        const next = recordSale(this.data, { itemId: item!.id, quantity, salePrice: revenue, priceMode: 'total',
          fees: f.fees, shipping, saleDate: todayISO() }).data;
        this.pending = { identity, next, preview };
        this.blocked = false;
        return { unsaved: preview };
      }
      if (name === 'target') preview.targetEach = fromCents(toCents(revenue) / quantity);
      this.comparison = preview;
      return { hypothetical: preview, fullPurchaseCostIncluded: lot };
    } catch {
      return { error: 'StockPilot could not validate those details. Please clarify.' };
    }
  }
}
