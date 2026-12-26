// Session-only context. Never commits a transaction, makes a network call or
// treats an affirmative answer as permission to write to the database.
import { saleUnitCost } from './actions';
import { computeSale, convertSalePrice } from './calc';
import { addDays, formatDate, todayISO } from './dates';
import { formatMoney, roundMoney } from './money';
import type { AppData, Item, Settings } from './types';
import { expenses, parseVoice, readAmount, voiceCount, type VoiceResult } from './voice';
import { salesEnabled } from '../lib/modes';
import { answerQuestion } from '../insights/assistant';

export type Draft = Extract<VoiceResult, { kind: 'purchase' | 'sale' }>;
type Basis = 'each' | 'total';
type Context = { data: AppData; settings: Settings; today?: string };
export type Session = {
  draft?: Draft;
  itemId?: string;
  question?: string;
  pending?: { kind: 'price' | 'basis'; command: string; day: string };
  basis?: Basis;
  reply: string;
  choices?: string[];
  correction?: number;
  comparing?: boolean;
};

export const welcome: Session = {
  reply: 'What would you like to do? Tell me what you bought, find an item, or ask about your inventory.',
};

const normalize = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
const singular = (s: string) => normalize(s).replace(/([^s])s$/, '$1');

// Prefer a unique exact match. Never silently pick between multiple SKUs.
function matchingItems(items: Item[], name: string) {
  const exact = items.filter(i => normalize(i.name) === normalize(name) || normalize(i.sku) === normalize(name));
  if (exact.length) return exact;
  return items.filter(i => singular(i.name) === singular(name));
}

export function reviewable(s: Session, ctx: Context): boolean {
  if (!s.draft || s.pending || s.correction !== undefined) return false;
  if (s.draft.kind === 'purchase') return true;
  const item = ctx.data.items.find(i => i.id === s.itemId);
  return salesEnabled(ctx.settings) && !!item && item.quantity >= s.draft.quantity;
}

function summary(s: Session, ctx: Context): Session {
  const d = s.draft;
  if (!d) return s;
  const money = (n: number) => formatMoney(n, ctx.settings.currency);
  if (d.kind === 'purchase') {
    const i = d.item;
    const each = i.quantity > 1 ? ' That’s ' + (roundMoney(i.unitCost) === i.unitCost ? '' : 'about ') + money(i.unitCost) + ' each.' : '';
    const details = [i.condition, i.name].filter(Boolean).join(' ');
    return { ...s, reply: 'I have ' + i.quantity + ' ' + details + ' for ' + money(d.total) + ' total.' + each + ' Anything to change?' };
  }
  const item = ctx.data.items.find(i => i.id === s.itemId);
  if (!item) {
    const matches = matchingItems(ctx.data.items.filter(i => i.quantity > 0), d.name);
    const choices = matches.slice(0, 4).map(i => i.sku);
    return { ...s, choices, reply: matches.length > 1
      ? 'I found several matches for ' + d.name + '. Which SKU did you sell?'
      : 'Which inventory item did you sell? Choose it below or say its SKU.' };
  }
  if (item.quantity < d.quantity) return { ...s, reply: 'Only ' + item.quantity + ' available. How many did you sell?' };
  return { ...s, reply: projection(d, saleUnitCost(item, d.quantity), ctx) + ' ' +
    (d.fees === undefined || d.shipping === undefined ? 'Any fees or shipping to add?' : 'Anything to change?') };
}

function projection(d: Extract<Draft, { kind: 'sale' }>, unitCost: number, ctx: Context) {
  const money = (n: number) => formatMoney(n, ctx.settings.currency);
  const figures = computeSale({
    quantity: d.quantity, salePrice: d.total, priceMode: 'total', unitCost,
    fees: d.fees ?? 0, shipping: d.shipping ?? 0, otherExpenses: d.otherExpenses ?? 0,
  });
  const result = money(Math.abs(figures.netProfit)) + (figures.netProfit < 0 ? ' loss' : ' profit');
  return 'Selling ' + d.quantity + ' for ' + money(d.total) + ' total would give you ' + result + '.';
}

// A what-if stays separate from the draft, even across follow-up comparisons.
function comparePrice(s: Session, text: string, ctx: Context): Session | null {
  if (s.draft?.kind !== 'purchase' || !salesEnabled(ctx.settings)) return null;
  const first = text.match(/^(?:what (?:if|would I make if)|how much (?:would|could) I make if) I (?:sell|sold) (?:it|them|those|these|all of them) for (.+)$/i);
  const follow = s.comparing && text.match(/^(?:what about|how about|and|try) (.+)$/i);
  const amount = first?.[1] || (follow && follow[1]);
  if (!amount) return null;
  const { quantity, unitCost } = s.draft.item;
  const sale = parseVoice('sold ' + quantity + ' units for ' + amount, ctx.settings.currency);
  if (sale.kind !== 'sale') return { ...s, comparing: true, reply: 'Try “what about 35 each?” or “what about 150 total?” Your purchase is unchanged.' };
  const costs = sale.fees === undefined && sale.shipping === undefined && sale.otherExpenses === undefined
    ? ' That’s before selling expenses.' : ' Only the expenses in this example are included.';
  return { ...s, comparing: true, reply: projection(sale, unitCost, ctx) + costs };
}

export function chooseItem(s: Session, id: string, ctx: Context): Session {
  if (s.draft?.kind !== 'sale' || !ctx.data.items.some(i => i.id === id && i.quantity > 0)) return s;
  return summary({ ...s, itemId: id, choices: undefined }, ctx);
}

function prepare(command: string, day: string, ctx: Context, basis?: Basis, previous?: Session): Session {
  const draft = parseVoice(command, ctx.settings.currency, day, basis);
  if (draft.kind === 'help' && draft.clarifyPrice) {
    return { ...previous, pending: { kind: 'basis', command, day }, reply: 'Was that the total or the price for each one?', choices: ['Total', 'Each'] };
  }
  if (draft.kind !== 'purchase' && draft.kind !== 'sale') {
    return { ...previous, reply: draft.kind === 'help' ? draft.message : 'Try a price like “45 total”.' };
  }
  const priceBasis = /\b(each|apiece|per item)\b/i.test(command.split(/ for /i)[1]) ? 'each' : basis ?? 'total';
  if (draft.kind === 'purchase') return summary({ reply: '', draft, basis: priceBasis }, ctx);
  if (!salesEnabled(ctx.settings)) return { reply: 'Sales are turned off in this mode.' };
  const matches = matchingItems(ctx.data.items.filter(i => i.quantity > 0), draft.name);
  return summary({ reply: '', draft, basis: priceBasis, itemId: matches.length === 1 ? matches[0].id : undefined }, ctx);
}

// Reuse entry validation and exact cost splitting when a user corrects a price
// or quantity. Preserve the original date, condition, source and sale expenses.
function revise(s: Session, quantity: number, price: string, ctx: Context): Session {
  const d = s.draft!;
  const next = parseVoice((d.kind === 'sale' ? 'sold ' : 'bought ') + quantity + ' units for ' + price, ctx.settings.currency);
  if (next.kind === 'help') return { ...s, reply: next.message };
  const basis = /\b(each|apiece|per item)\b/i.test(price) ? 'each' : 'total';
  if (d.kind === 'purchase' && next.kind === 'purchase' && !next.item.source) {
    return summary({ ...s, basis, draft: { ...d, total: next.total, item: { ...d.item, quantity, unitCost: next.item.unitCost } } }, ctx);
  }
  if (d.kind === 'sale' && next.kind === 'sale') {
    return summary({ ...s, basis, draft: { ...d, quantity, total: next.total } }, ctx);
  }
  return { ...s, reply: 'Please give just the new amount and say “each” or “total”.' };
}

function correction(s: Session, text: string, ctx: Context): Session | null {
  const d = s.draft!;
  const qty = d.kind === 'purchase' ? d.item.quantity : d.quantity;
  const change = text.replace(/^(?:no |actually |sorry |correction )+/i, '');
  const shortStock = d.kind === 'sale' && ctx.data.items.some(i => i.id === s.itemId && i.quantity < qty);
  const count = change.match(/^(?:change (?:the )?quantity to|quantity|make (?:that|it)|there were|I (?:sold|bought)) (.+?)(?: units?| items?)?$/i);
  if (count || shortStock) {
    const n = voiceCount(count?.[1] ?? change);
    if (n) {
      const each = s.basis === 'each';
      const amount = each ? convertSalePrice(d.total, qty, 'per_unit') : d.total;
      return revise(s, n, amount.toFixed(2) + (each ? ' each' : ' total'), ctx);
    }
  }
  if (shortStock && readAmount(change)?.tail === '') return { ...s, reply: 'Please say a positive whole quantity.' };
  const date = change.match(/^(?:(?:it was|that was|change (?:the )?date to) )?(today|yesterday)$/i);
  if (date) {
    const day = addDays(ctx.today ?? todayISO(), date[1].toLowerCase() === 'today' ? 0 : -1);
    const draft = d.kind === 'purchase' ? { ...d, item: { ...d.item, purchaseDate: day } } : { ...d, saleDate: day };
    return { ...s, draft, reply: 'I changed the date to ' + formatDate(day) + '. Anything else?' };
  }
  if (d.kind === 'sale') {
    const cost = change.replace(/^(?:add|I paid|there was) /i, '')
      .replace(/ (?:for|on) (shipping|fees?)$/i, ' $1')
      .replace(/^(shipping|fees?|other expenses?) (?:was |were |is |are |cost )?(.+)$/i, '$2 $1');
    const extra = expenses(cost);
    if (extra && Object.keys(extra).length) {
      const overlaps = Object.keys(extra).some(k => d[k as keyof typeof extra] !== undefined);
      if (overlaps && /^add /i.test(change)) return { ...s, reply: 'I already have a cost for that. Say the new total, like “shipping was 6”.' };
      return summary({ ...s, draft: { ...d, ...extra } }, ctx);
    }
  }
  if (d.kind === 'purchase' && /^(?:they(?:'re| are)|it(?:'s| is)|condition) (used|new|broken)$/i.test(change)) {
    const condition = change.split(' ').at(-1)!;
    return summary({ ...s, draft: { ...d, item: { ...d.item, condition } } }, ctx);
  }
  if (d.kind === 'purchase' && /^(?:from|at|I got (?:them|it) (?:from|at)) /i.test(change)) {
    const source = change.replace(/^I got (?:them|it) /i, '');
    const test = parseVoice('bought one item for 1 ' + source, ctx.settings.currency);
    if (test.kind === 'purchase' && test.item.source) {
      return { ...s, draft: { ...d, item: { ...d.item, source: test.item.source } }, reply: 'Got it, from ' + test.item.source + '. Anything else?' };
    }
  }
  const price = change.replace(/^(?:I paid|it was|the price was|the total was|it cost me|change (?:that|it|(?:the )?price) to|make (?:that|it)) /i, '');
  const amount = readAmount(price);
  if (amount && /^(?:each|apiece|per item|total|in total|altogether)?$/i.test(amount.tail)) {
    if (!amount.tail && qty > 1 && !/^the total was /i.test(change)) {
      return { ...s, reply: 'Do you mean ' + formatMoney(amount.value, ctx.settings.currency) + ' total or each?',
        correction: amount.value, choices: ['Total', 'Each'] };
    }
    const suffix = !amount.tail ? (/^the total was /i.test(change) ? ' total' : s.basis === 'each' ? ' each' : ' total') : '';
    return revise(s, qty, price + suffix, ctx);
  }
  return null;
}

export function finished(text: string) {
  return /^(no|nope|looks good|that.?s (it|right|correct)|correct|done|save( it)?|review( it)?|confirm)[.?!]?$/i.test(text.trim());
}

export function respond(s: Session, input: string, ctx: Context): Session {
  const today = ctx.today ?? todayISO();
  const text = input.trim().replace(/,(?=\s)/g, '').replace(/\s+/g, ' ').replace(/[.?!]$/, '')
    .replace(/^(?:hey stock ?pilot|stock ?pilot|okay|ok|please|hey) /i, '');
  if (!text || text.length > 400) return { ...s, reply: 'Try one short sentence at a time.' };
  if (/^(?:repeat|say that again|repeat that)$/i.test(text)) return s;
  if (/^(?:help|what can (?:I say|you do))$/i.test(text)) {
    return { ...s, reply: s.draft ? 'Try “change quantity to two”, “it was 40 total”, or “review”.' : 'Try “I bought two lamps”, “find lamps”, or “how much profit did I make this month?”' };
  }
  if (/^(yes|yeah|sure)$/i.test(text) && s.draft) {
    return { ...s, reply: s.draft.kind === 'sale' ? 'What should I change? Try “shipping was five”.' : 'What should I change? Try “make that four” or “90 total”.' };
  }
  if (finished(text) && s.draft) {
    return { ...s, reply: reviewable(s, ctx) ? 'Tap Review to check the details. Nothing has been saved.' : 'Check the missing details first. Nothing has been saved.' };
  }
  if (ctx.settings.currency !== 'USD' && /\$|\b(?:dollars?|bucks?)\b/i.test(text)) {
    return { ...s, reply: 'Use ' + ctx.settings.currency + ' amounts without a currency symbol.' };
  }
  if (s.pending?.kind === 'basis' || s.correction !== undefined) {
    const basis = text.match(/^(?:(?:it was|that was|that.s|in) )?(?:the )?(total|each|per item|apiece|altogether)$/i)?.[1];
    if (s.correction !== undefined && s.draft) {
      const clean = { ...s, correction: undefined, choices: undefined };
      const corrected = correction(clean, basis ? s.correction.toFixed(2) + ' ' + basis : text, ctx);
      return corrected ?? { ...s, reply: 'Say “each” or “total”, or try a new price.' };
    }
    if (basis && s.pending) return prepare(s.pending.command, s.pending.day, ctx, /^(each|per item|apiece)$/i.test(basis) ? 'each' : 'total', s);
  }
  if (s.draft) {
    if (s.draft.kind === 'sale' && !s.itemId) {
      const match = ctx.data.items.filter(i => i.quantity > 0 && normalize(i.sku) === normalize(text));
      if (match.length === 1) return chooseItem(s, match[0].id, ctx);
    }
    const estimate = comparePrice(s, text, ctx);
    if (estimate) return estimate;
    if (s.comparing && readAmount(text)) {
      return { ...s, reply: 'For another sale price, say “what about 30 each?” To change the purchase, say “I paid 30 each”.' };
    }
    const updated = correction({ ...s, comparing: false }, text, ctx);
    if (updated) return updated;
    if (/^(?:what|how much).*(?:each|per (?:unit|item))$/i.test(text) && s.draft.kind === 'purchase' && !/\b(?:sell|sold|profit|if)\b/i.test(text)) {
      return { ...s, reply: 'That works out to about ' + formatMoney(s.draft.item.unitCost, ctx.settings.currency) + ' each.' };
    }
    if (/^(?:what|how much|how many).*(?:profit|make|left|remain|lose)/i.test(text) && s.draft.kind === 'sale' && reviewable(s, ctx)) {
      const item = ctx.data.items.find(i => i.id === s.itemId)!;
      const count = item.quantity - s.draft.quantity;
      return { ...s, reply: projection(s.draft, saleUnitCost(item, s.draft.quantity), ctx) + ' You’d have ' + count + ' left.' };
    }
    return { ...s, reply: 'I kept the draft unchanged. Try a new quantity or price, or tap Start over to switch tasks.' };
  }

  // A short answer like “I got 50” can be sale proceeds instead of a new purchase.
  if (s.pending?.kind === 'price' && /^I got /i.test(text) && readAmount(text.slice(6))) {
    return respond(s, text.slice(6), ctx);
  }
  let command = text.replace(/^I (?:just )?paid (.+?) for (.+)$/i, 'I bought $2 for $1')
    .replace(/^I (?:just )?(?:picked up|got|purchased) /i, 'I bought ');
  const lookup = ctx.data.items.find(i => s.itemId === i.id);
  if (lookup && /^(?:I )?sold (?:it|(?:\w+ )?of (?:them|those))(?: for |$)/i.test(command)) {
    command = command.replace(/^((?:I )?sold )(it|(?:(\w+) )?of (?:them|those))(?= for |$)/i,
      (_, verb, _ref, n) => verb + (n ?? '1') + ' ' + lookup.name);
  }
  const trade = command.match(/^(?:I (?:just )?)?(sold|bought|purchased|add) (.+)$/i);
  if (trade) {
    if (trade[1].toLowerCase() === 'sold' && !salesEnabled(ctx.settings)) return { reply: 'Sales are turned off in this mode.' };
    if (trade[1].toLowerCase() !== 'sold') {
      command = command.replace(/ ((?:at|from) .+?) for (.+?)( (?:today|yesterday))?$/i, ' for $2 $1$3');
    }
    if (!/ for /i.test(command)) {
      return { pending: { kind: 'price', command, day: today }, reply: trade[1].toLowerCase() === 'sold' ? 'How much did it sell for?' : 'How much did you pay?' };
    }
    return prepare(command, today, ctx);
  }
  if (s.pending) {
    const price = text.replace(/^(?:I paid|I got|it was|for|it sold for|they were|they cost me|it cost me) /i, '');
    const amount = readAmount(price);
    if (amount && s.pending.kind === 'basis' && /^(?:each|total|altogether|per item|apiece)$/i.test(amount.tail)) {
      const [base, original] = s.pending.command.split(/ for /i);
      const tail = readAmount(original)?.tail;
      return prepare(base + ' for ' + price + (tail ? ' ' + tail : ''), s.pending.day, ctx, undefined, s);
    }
    if (s.pending.kind === 'price' && amount) {
      const base = s.pending.command.replace(/ for .+$/i, '');
      const full = base.replace(/ (?:at .+|from .+|today|yesterday)$/i, '');
      return prepare(full + ' for ' + price + base.slice(full.length), s.pending.day, ctx, undefined, s);
    }
    return { ...s, reply: s.pending.kind === 'basis' ? 'Please say “each” or “total”, or repeat the amount with one of those words.' : 'Try “45 total” or “15 each”.' };
  }
  if (lookup && /^(how many|where|how much).*(them|it|those|left|have|paid|cost|stored)/i.test(text)) {
    return { ...s, reply: lookup.name + ' has ' + lookup.quantity + ' on hand at ' + formatMoney(lookup.unitCost, ctx.settings.currency) +
      ' each.' + (lookup.location ? ' Location is ' + lookup.location + '.' : '') };
  }
  const period = text.match(/^(?:(?:and|how about|what about) )?(last month|this month|last year|this year|in total|today|yesterday)$/i);
  if (period && s.question) command = s.question.replace(/\b(last month|this month|last year|this year|in total|today|yesterday)\b/ig, '').trim() + ' ' + period[1];
  const parsed = parseVoice(command, ctx.settings.currency, today);
  if (parsed.kind === 'find') {
    const names = matchingItems(ctx.data.items, parsed.text);
    const found = names.length ? names : ctx.data.items.filter(i => normalize(i.name).includes(normalize(parsed.text)));
    if (!found.length) return { reply: 'I couldn’t find that. Try another name or SKU.' };
    if (found.length === 1) return { itemId: found[0].id, reply: found[0].name + ', ' + found[0].quantity + ' on hand. What would you like to know?' };
    return { reply: 'I found ' + found.length + ' items. Try a specific name or SKU.', choices: found.slice(0, 3).map(i => 'Find ' + i.sku) };
  }
  if (parsed.kind === 'question') {
    const answer = answerQuestion(parsed.text, { data: ctx.data, settings: ctx.settings, today });
    return { question: parsed.text, reply: answer.text, choices: answer.followUps.slice(0, 2) };
  }
  if (/^(hi|hello|hey|good morning|good afternoon)$/i.test(text)) return welcome;
  return { reply: 'Try “I bought three lamps” or ask me about your inventory.' };
}
