// Dictation is untrusted text. Only complete, single transactions can become
// drafts. No code in this module can read or write the store.
import { parseNumberInput } from './numbers';
import { roundUnitCost } from './actions';
import { addDays, todayISO } from './dates';
import { exactPerUnit, multiplyMoney, parseMoneyInput } from './money';

export type ItemDraft = {
  name: string;
  quantity: number;
  unitCost: number;
  purchaseDate: string;
  source: string;
  condition: string;
  category?: string;
};

export type VoiceResult =
  | { kind: 'help'; message: string; clarifyPrice?: boolean }
  | { kind: 'question'; text: string }
  | { kind: 'find'; text: string }
  | { kind: 'purchase'; item: ItemDraft; total: number }
  | { kind: 'sale'; name: string; quantity: number; total: number; platform: string; saleDate: string; fees?: number; shipping?: number; otherExpenses?: number };

const help = (message: string): VoiceResult => ({ kind: 'help', message });
const small = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const tens = 'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
const numberWord = [...small, ...tens, 'hundred'].join('|');
const numberPrefix = new RegExp('^(?:' + numberWord + ')(?:[ -](?:' + numberWord + '))*\\b', 'i');

// Reject ambiguous speech like "one twenty" rather than guessing $1.20 or $120.
function integer(words: string): number | null {
  const parts = words.toLowerCase().split(/[ -]/);
  let n = 0;
  if (parts[1] === 'hundred') {
    const hundreds = small.indexOf(parts[0]);
    if (hundreds < 1 || hundreds > 9) return null;
    n = hundreds * 100;
    parts.splice(0, 2);
    if (!parts.length) return n;
  }
  const digit = small.indexOf(parts[0]);
  if (digit >= 0 && parts.length === 1) return n + digit;
  const ten = tens.indexOf(parts[0]);
  if (ten < 0 || parts.length > 2) return null;
  const unit = parts.length === 1 ? 0 : small.indexOf(parts[1]);
  if (unit < 0 || unit > 9) return null;
  return n + (ten + 2) * 10 + unit;
}

export function readAmount(text: string) {
  const raw = text.match(/^\$?\s*(?:\d[\d,]*(?:\.\d{1,2})?|\.\d{1,2})(?=\s|$)/)?.[0];
  const words = !raw && text.match(numberPrefix)?.[0];
  const value = raw ? parseMoneyInput(raw) : words ? integer(words) : null;
  if (value === null || !Number.isFinite(value) || value > 99999999) return null;
  const remainder = text.slice((raw || words || '').length).trim();
  const tail = remainder.replace(/^(?:dollars?|bucks?)\b\s*/i, '');
  const cents = tail.match(/^(?:and )?([a-z -]+|\d{1,2}) cents?\b/i);
  if (cents && Number.isInteger(value) && tail !== remainder) {
    const fraction = /^\d+$/.test(cents[1]) ? parseNumberInput(cents[1]) : integer(cents[1]);
    if (fraction === null || fraction > 99) return null;
    return { value: (value * 100 + fraction) / 100, tail: tail.slice(cents[0].length).trim() };
  }
  return { value, tail };
}

const platforms = ['eBay', 'Facebook Marketplace', 'Marketplace', 'Mercari', 'Poshmark', 'Whatnot', 'Etsy', 'Depop', 'Amazon'];
const platformPattern = new RegExp(' on (' + platforms.join('|') + ')(?= |$)', 'i');

export function expenses(text: string) {
  const values: { fees?: number; shipping?: number; otherExpenses?: number } = {};
  while (text) {
    const amount = readAmount(text.replace(/^(?:with|and|plus)\s+/i, ''));
    if (!amount) return null;
    const label = amount.tail.match(/^(?:in )?(fees?|shipping|other expenses?)\b/i);
    if (!label) return null;
    const key = /^fee/i.test(label[1]) ? 'fees' : /^shipping/i.test(label[1]) ? 'shipping' : 'otherExpenses';
    if (values[key] !== undefined) return null;
    values[key] = amount.value;
    text = amount.tail.slice(label[0].length).trim();
  }
  return values;
}

export function voiceCount(raw: string): number | null {
  if (/^(?:a|one) dozen$/i.test(raw)) return 12;
  const count = /^\d+$/.test(raw) ? parseNumberInput(raw) : integer(raw);
  return count && count >= 1 && count <= 999999 ? count : null;
}

// Only treat "at" as a price separator when an amount follows it.
// "at a garage sale" and "at Goodwill" stay purchase sources.
export function normalizeVoicePrice(command: string): string {
  if (/ for /i.test(command)) return command;
  return command.replace(/ at (.+)$/i, (original, tail) => readAmount(tail) ? ' for ' + tail : original);
}

export function voiceCountPrefix(what: string): string {
  return what.match(/^(?:(?:a|one) dozen|\d+|an?|the)\b/i)?.[0] ?? what.match(numberPrefix)?.[0] ?? '';
}

export function parseVoice(raw: string, currency: string, today = todayISO(), priceBasis?: 'each' | 'total'): VoiceResult {
  const text = raw.trim().replace(/[,](?=\s)/g, '').replace(/\s+/g, ' ').replace(/[.?!]$/, '');
  if (!text || text.length > 400) return help('Try one short purchase, sale or question at a time.');
  const search = text.match(/^(?:find|look up|search for) (.+)$/i);
  if (search) return { kind: 'find', text: search[1] };
  const action = text.match(/^(?:I |I just )?(bought|purchased|sold|add) (.+)$/i);
  if (!action) {
    if (/^(?:how|what|which|who|when|where|why|is|are|do|show|tell|profit|revenue|sales|expenses)\b/i.test(text)) {
      return { kind: 'question', text };
    }
    return help('Start with “I bought”, “I sold” or “Find”, or ask about your inventory.');
  }

  const sale = action[1].toLowerCase() === 'sold';
  let body = normalizeVoicePrice(action[2]);
  if (currency !== 'USD' && /\$|\b(?:dollars?|bucks?)\b/i.test(body)) {
    return help('Your currency is ' + currency + '. Use amounts without a currency symbol in that currency.');
  }
  const dateWord = body.match(/ (today|yesterday)$/i);
  const date = dateWord?.[1].toLowerCase() === 'yesterday' ? addDays(today, -1) : today;
  if (dateWord) body = body.slice(0, dateWord.index);
  let platform = '';
  if (sale) {
    body = body.replace(platformPattern, (_, name: string) => {
      platform = platforms.find(p => p.toLowerCase() === name.toLowerCase())!;
      return '';
    });
  }
  const parts = body.split(/ for /i);
  if (parts.length !== 2) return help('Say one price after “for”, for example “I bought two lamps for 30 total”.');
  const [what, price] = parts;
  const count = voiceCountPrefix(what);
  const quantity = !count || /^(?:an?|the)$/i.test(count) ? 1 : voiceCount(count);
  let name = what.slice(count.length).trim();
  if (sale) name = name.replace(/^(?:my|our|the) /i, '');
  if (!quantity || quantity > 999999 || (count && !what.startsWith(count + ' ')) ||
      !name || /^[-+.$\d,]|^(?:minus|negative|half|point|a dozen|dozen|thousand|million|couple|several)\b/i.test(name) ||
      /\b(?:and|plus|yesterday|tomorrow|today|bought|sold|for|from|at|on)\b|[$€£¥]/i.test(name)) {
    return help('Use one item name and a positive whole quantity, like “3 Xbox controllers”. Put the date last.');
  }
  if (/^[€£¥]|\b(?:euros?|pounds?|yen|EUR|GBP|JPY)\b/i.test(price.split(/ (?:from|at) /i)[0])) {
    return help('Your currency is ' + currency + '. Give the amount without a currency name or symbol.');
  }
  const amount = readAmount(price);
  if ((!amount || /\bcents?\b/i.test(amount.tail.split(/ (?:from|at) /i)[0])) && /\bcents?\b/i.test(price)) {
    return help('Use 0 to 99 cents, or say the amount with a decimal point, like 5.25.');
  }
  if (!amount) return help('Check the price. Use digits with a period for cents, like 12.50.');
  const mode = amount.tail.match(/^(each|apiece|per item|total|in total|altogether)\b/i);
  if (quantity > 1 && !mode && !priceBasis) {
    return { kind: 'help', clarifyPrice: true, message: 'Was that the total or the price per item?' };
  }
  const each = mode ? /^(each|apiece|per item)$/i.test(mode[1]) : priceBasis === 'each';
  const total = each ? multiplyMoney(amount.value, quantity) : amount.value;
  const tail = amount.tail.slice(mode?.[0].length ?? 0).trim();
  if (total > 1_000_000_000) return help('Check the price and quantity. That total is too large.');
  if (sale) {
    const extras = expenses(tail);
    if (!extras) return help('Check the sale details. Try “on eBay for 35 with 5 shipping and 4 fees”.');
    return { kind: 'sale', name, quantity, total, platform, saleDate: date, ...extras };
  }
  const source = tail.match(/^(?:at|from) (?:a |the )?([\p{L}][\p{L} '&’-]{0,59})$/iu)?.[1] ?? '';
  if (tail && (!source || /\b(?:plus|and|for|fees?|shipping|total|each|today|tomorrow|yesterday)\b/i.test(source))) {
    return help('Try “for 45 total at a garage sale yesterday”. Add any other details in the item form.');
  }
  const condition = name.match(/^(used|broken) (.+)$/i);
  if (condition) name = condition[2];
  const unitCost = roundUnitCost(exactPerUnit(total, quantity));
  if (multiplyMoney(unitCost, quantity) !== total) return help('Check the quantity and total in the manual form.');
  return { kind: 'purchase', total, item: { name, quantity, unitCost, purchaseDate: date, source, condition: condition?.[1] ?? '' } };
}
