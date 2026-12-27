// Session-only context. Never commits a transaction, makes a network call or
// treats an affirmative answer as permission to write to the database.
import { saleUnitCost } from './actions';
import { computeSale, convertSalePrice } from './calc';
import { addDays, formatDate, todayISO } from './dates';
import { formatMoney, roundMoney } from './money';
import type { AppData, Item, Settings } from './types';
import { expenses, normalizeVoicePrice, parseVoice, readAmount, voiceCount, voiceCountPrefix, type VoiceResult } from './voice';
import { salesEnabled } from '../lib/modes';
import { answerQuestion } from '../insights/assistant';

export type Draft = Extract<VoiceResult, { kind: 'purchase' | 'sale' }>;
type Basis = 'each' | 'total';
type SaleDraft = Extract<Draft, { kind: 'sale' }>;
type Context = { data: AppData; settings: Settings; today?: string };
export type Session = {
  draft?: Draft;
  itemId?: string;
  question?: string;
  countRequested?: boolean;
  pending?: { kind: 'quantity' | 'price' | 'basis'; command: string; day: string };
  basis?: Basis;
  reply: string;
  choices?: string[];
  clarification?: { kind: 'number' | 'basis'; value: number; priceBasis?: Basis }
    | { kind: 'pair'; value: number; price: string }
    | { kind: 'fee'; value: number; proposed: SaleDraft; basis?: Basis };
  feeRate?: number;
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
  if (!s.draft || s.pending || s.clarification) return false;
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
  if (item.quantity < d.quantity) return { ...s, countRequested: true, reply: 'I have ' + money(d.total) + ' total. Only ' + item.quantity + ' available. How many did you sell?' };
  return { ...s, countRequested: false, reply: projection(d, saleUnitCost(item, d.quantity), ctx) + ' ' +
    (d.fees === undefined || d.shipping === undefined ? 'Any fees or shipping to add?' : 'Anything to change?') };
}

function projection(d: SaleDraft, unitCost: number, ctx: Context) {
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
  if (s.clarification || s.draft?.kind !== 'sale' || !ctx.data.items.some(i => i.id === id && i.quantity > 0)) return s;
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
  const basis: Basis = /\b(each|apiece|per item)\b/i.test(price) ? 'each' : 'total';
  if (d.kind === 'purchase' && next.kind === 'purchase' && !next.item.source) {
    return summary({ ...s, basis, draft: { ...d, total: next.total, item: { ...d.item, quantity, unitCost: next.item.unitCost } } }, ctx);
  }
  if (d.kind === 'sale' && next.kind === 'sale') {
    const updated = { ...s, basis, draft: { ...d, quantity, total: next.total } };
    if (s.feeRate !== undefined && next.total !== d.total) {
      // Approve the revised sale and fee together, or keep both original values.
      return askFee(s, s.feeRate, ctx, updated.draft, basis);
    }
    return summary(updated, ctx);
  }
  return { ...s, reply: 'Please give just the new amount and say “each” or “total”.' };
}

function askFee(s: Session, rate: number, ctx: Context, sale: SaleDraft, basis = s.basis): Session {
  const money = (n: number) => formatMoney(n, ctx.settings.currency);
  const fees = roundMoney(sale.total * rate / 100);
  const revised = sale !== s.draft;
  return { ...s, clarification: { kind: 'fee', value: rate, proposed: { ...sale, fees }, basis },
    choices: [revised ? 'Use both' : 'Use fee', 'Cancel change'],
    reply: (revised ? 'For ' + sale.quantity + ' at the new price, ' : '') +
      rate + '% of the ' + money(sale.total) + ' sale total is ' + money(fees) +
      (revised ? '. Use both changes?' : '. Use that fee?') };
}

function changeQuantity(s: Session, n: number, ctx: Context): Session {
  if (s.pending) {
    // Replace only the leading count. Keep any model number, source and date.
    const command = s.pending.command.replace(/^((?:I (?:just )?)?(?:bought|sold|purchased|add) )(.+)$/i,
      (_, verb, what) => verb + n + ' ' + what.slice(voiceCountPrefix(what).length).trim());
    if (/ for /i.test(command)) return prepare(command, s.pending.day, ctx, undefined, s);
    return { ...s, pending: { ...s.pending, kind: 'price', command }, reply: 'Got it, ' + n + (n === 1 ? ' item. ' : ' items. ') +
      (/^(?:I (?:just )?)?sold /i.test(command) ? 'How much did they sell for?' : 'How much did you pay?') };
  }
  const d = s.draft!;
  const qty = d.kind === 'purchase' ? d.item.quantity : d.quantity;
  const each = s.basis === 'each';
  const amount = each ? convertSalePrice(d.total, qty, 'per_unit') : d.total;
  return revise(s, n, amount.toFixed(2) + (each ? ' each' : ' total'), ctx);
}

function quantityEdit(s: Session, change: string, ctx: Context): Session | null {
  const explicit = change.match(/^(?:change (?:the )?quantity to|quantity|there were) (.+?)(?: units?| items?)?$/i);
  const request = change.match(/^(?:make (?:that|it)|change (?:that|it) to|I (?:sold|bought)) (.+)$/i)?.[1];
  const units = (request ?? change).match(/^(.+?) (?:units?|items?)$/i)?.[1];
  const raw = explicit?.[1] ?? units ?? request ?? '';
  const count = voiceCount(/^\d{1,3}(?:,\d{3})+$/.test(raw) ? raw.replaceAll(',', '') : raw);
  if (!count) return null;
  if (explicit || units || /dozen$/i.test(change)) return changeQuantity(s, count, ctx);
  return clarifyNumber(s, count, ctx);
}

function clarifyNumber(s: Session, count: number, ctx: Context, priceBasis?: Basis): Session {
  return { ...s, clarification: { kind: 'number', value: count, priceBasis }, choices: ['Quantity', 'Price', 'Keep original'],
    reply: 'Do you mean ' + count + (count === 1 ? ' item' : ' items') + ' or ' + formatMoney(count, ctx.settings.currency) + (priceBasis ? ' ' + priceBasis : '') + '?' };
}

function correction(s: Session, text: string, ctx: Context): Session | null {
  const d = s.draft!;
  const qty = d.kind === 'purchase' ? d.item.quantity : d.quantity;
  const change = text.replace(/^(?:no |actually |sorry |correction )+/i, '');
  const edit = quantityEdit(s, change, ctx);
  if (edit) return edit;
  if (d.kind === 'sale' && ctx.data.items.some(i => i.id === s.itemId && i.quantity < qty)) {
    if (readAmount(change)?.tail === '') return { ...s, reply: 'Please say a positive whole quantity.' };
  }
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
    const rateText = cost.match(/^(.+?)\s*(?:%|percent) fees?$/i)?.[1];
    if (rateText) {
      const rate = readAmount(rateText);
      if (!rate || rate.tail || rate.value > 100 || /\$|\b(?:dollars?|bucks?|cents?)\b/i.test(rateText)) {
        return { ...s, reply: 'Use a fee between 0 and 100 percent, or say the exact fee amount.' };
      }
      return askFee(s, rate.value, ctx, d);
    }
    const extra = expenses(cost);
    if (extra && Object.keys(extra).length) {
      const overlaps = Object.keys(extra).some(k => d[k as keyof typeof extra] !== undefined);
      if (overlaps && /^add /i.test(change)) return { ...s, reply: 'I already have a cost for that. Say the new total, like “shipping was 6”.' };
      return summary({ ...s, feeRate: extra.fees === undefined ? s.feeRate : undefined, draft: { ...d, ...extra } }, ctx);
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
        clarification: { kind: 'basis', value: amount.value }, choices: ['Total', 'Each'] };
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
  // Stock may have changed in Inventory while this sale draft was open.
  const sale = s.draft;
  if (sale?.kind === 'sale' && !s.countRequested &&
      ctx.data.items.some(item => item.id === s.itemId && item.quantity < sale.quantity)) {
    s = { ...s, countRequested: true };
  }
  // Keep the count question open across invalid replies until summary() checks
  // the revised stock. A newer clarification (e.g. a fee) takes precedence.
  if (!s.clarification && (s.countRequested || s.pending?.kind === 'quantity')) {
    const answer = text.replace(/^(?:actually |no |sorry |correction )+/i, '');
    const count = voiceCount(answer
      .replace(/^(?:make (?:it|that)|there were|change (?:the )?quantity to|quantity|I (?:sold|bought)) /i, '')
      .replace(/ (?:items?|units?)$/i, ''));
    if (count) return changeQuantity(s, count, ctx);
    // SP-052: "two total" can mean two units in all, or a new sale price.
    // Retain the price basis in case the user chooses Price on the next turn.
    if (s.countRequested && !/\$|\b(?:dollars?|bucks?|cents?)\b/i.test(answer)) {
      const amount = readAmount(answer.replace(/^(?:make (?:it|that)|change (?:it|that) to) /i, ''));
      if (amount && Number.isInteger(amount.value) && amount.value > 0 &&
          /^(?:each|apiece|per item|total|in total|altogether)$/i.test(amount.tail)) {
        return clarifyNumber(s, amount.value, ctx, /^(?:each|apiece|per item)$/i.test(amount.tail) ? 'each' : 'total');
      }
    }
  }
  if (/^(?:help|what can (?:I say|you do))$/i.test(text)) {
    return { ...s, reply: s.draft ? 'Try “change quantity to two”, “it was 40 total”, or “review”.' : 'Try “I bought two lamps”, “find lamps”, or “how much profit did I make this month?”' };
  }
  if (ctx.settings.currency !== 'USD' && /\$|\b(?:dollars?|bucks?)\b/i.test(text)) {
    return { ...s, reply: 'Use ' + ctx.settings.currency + ' amounts without a currency symbol.' };
  }
  if (s.draft || s.pending) {
    if (/[€£¥]|\b(?:euros?|pounds?|yen|EUR|GBP|JPY)\b/i.test(text)) {
      return { ...s, reply: 'Your currency is ' + ctx.settings.currency + '. Give the amount without a currency name or symbol.' };
    }
    if (/\btomorrow\b/i.test(text)) {
      return { ...s, reply: 'I can’t use a future date. Try today or yesterday.' };
    }
  }
  const basis = text.match(/^(?:(?:it was|that was|that.s|in) )?(?:the )?(total|each|per item|apiece|altogether)$/i)?.[1];
  if (s.clarification) {
    const { kind, value } = s.clarification;
    const clean = { ...s, clarification: undefined, choices: undefined };
    if (/^(?:keep original|cancel change|no)$/i.test(text)) {
      return s.draft ? summary(clean, ctx) : { ...clean, reply: 'I kept the original. Please give the price and say “each” or “total”.' };
    }
    if (s.clarification.kind === 'pair') {
      if (!/^(?:use both|yes|yeah|sure|quantity)$/i.test(text)) return { ...s, reply: 'Say “use both” or “keep original”.' };
      return respond(changeQuantity(clean, value, ctx), s.clarification.price, ctx);
    }
    if (s.clarification.kind === 'fee') {
      const action = s.choices?.[0] ?? 'Use fee';
      if (!/^(?:yes|yeah|sure)$/i.test(text) && normalize(text) !== normalize(action)) {
        return { ...s, reply: 'Say “' + action + '” or “cancel change”.' };
      }
      return summary({ ...clean, feeRate: value, draft: s.clarification.proposed, basis: s.clarification.basis }, ctx);
    }
    if (kind === 'number' && /^(?:quantity|count|items?|units?)$/i.test(text)) return changeQuantity(clean, value, ctx);
    const amount = readAmount(text);
    if (kind === 'number' && amount?.value === value && /^(?:units?|items?)$/i.test(amount.tail)) {
      return changeQuantity(clean, value, ctx);
    }
    const explicitPrice = amount && /^(?:each|apiece|per item|total|in total|altogether)$/i.test(amount.tail);
    if (kind === 'number' && s.pending?.kind === 'price' && explicitPrice && amount && amount.value !== value) {
      return { ...s, clarification: { kind: 'pair', value, price: text }, choices: ['Use both', 'Keep original'],
        reply: 'Do you mean ' + value + (value === 1 ? ' item' : ' items') + ' for ' + formatMoney(amount.value, ctx.settings.currency) + ' ' + amount.tail + '?' };
    }
    const currency = amount && !amount.tail && /\$|\b(?:dollars?|bucks?)\b/i.test(text);
    if (basis || /^(?:price|money|dollars?)$/i.test(text) ||
        (amount && (kind === 'basis' || amount.value === value) && (explicitPrice || currency))) {
      const priceBasis = basis ?? (kind === 'number' ? s.clarification.priceBasis : undefined);
      const answer = amount ? text : value.toFixed(2) + (priceBasis ? ' ' + priceBasis : '');
      return respond(clean, 'it was ' + answer, ctx);
    }
    return { ...s, reply: kind === 'number' ? 'Please choose quantity or price, or say “keep original”.' : 'Please say “each”, “total” or “keep original”.' };
  }
  if (/^(yes|yeah|sure)$/i.test(text) && s.draft) {
    return { ...s, reply: s.draft.kind === 'sale' ? 'What should I change? Try “shipping was five”.' : 'What should I change? Try “make that four items” or “90 total”.' };
  }
  if (finished(text) && s.draft) {
    return { ...s, reply: reviewable(s, ctx) ? 'Tap Review to check the details. Nothing has been saved.' : 'Check the missing details first. Nothing has been saved.' };
  }
  if (s.pending?.kind === 'basis' && basis) {
    return prepare(s.pending.command, s.pending.day, ctx, /^(each|per item|apiece)$/i.test(basis) ? 'each' : 'total', s);
  }
  if (s.pending) {
    const edit = quantityEdit(s, text.replace(/^(?:no |actually |sorry |correction )+/i, ''), ctx);
    if (edit) return edit;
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
    command = normalizeVoicePrice(command);
    if (trade[1].toLowerCase() !== 'sold') {
      command = command.replace(/ ((?:at|from) .+?) for (.+?)( (?:today|yesterday))?$/i, ' for $2 $1$3');
    }
    // Ask about uncounted plurals, including when the price came first.
    // Never infer a count from a source, platform or date at the end.
    const what = trade[2].split(/ (?:for|at|from|on|today|yesterday)\b/i)[0];
    if (!voiceCountPrefix(what) && /s$/i.test(what) && !/(?:ss|us|is)$/i.test(what)) {
      return { pending: { kind: 'quantity', command, day: today },
        reply: trade[1].toLowerCase() === 'sold' ? 'How many did you sell?' : 'How many did you buy?' };
    }
    if (!/ for /i.test(command)) {
      return { pending: { kind: 'price', command, day: today }, reply: trade[1].toLowerCase() === 'sold' ? 'How much did it sell for?' : 'How much did you pay?' };
    }
    return prepare(command, today, ctx);
  }
  if (s.pending) {
    if (s.pending.kind === 'quantity') return { ...s, reply: 'How many items? Say a whole number, like “three”.' };
    const price = text.replace(/^(?:make (?:that|it)|I paid|I got|it was|for|it sold for|they were|they cost me|it cost me) /i, '');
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
  // Keep a lookup for short references. "it" in "profit" and "have" in
  // "how many items do I have?" must not override a new inventory question.
  if (lookup && (/^how many do I have$/i.test(text) ||
      (/^(how many|where|how much)\b.*\b(them|it|those|they|left|paid|cost|stored)\b/i.test(text)
        && !/\b(profit|sales|revenue|inventory|collection)\b/i.test(text)))) {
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
