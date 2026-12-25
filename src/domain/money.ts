// Money is stored as plain numbers in currency units (e.g. dollars) exactly as the user
// typed them. Every calculation result is rounded to whole cents so totals never drift
// (0.1 + 0.2 style errors) and what the user sees always adds up.

/** Converts an amount to integer cents, tolerating binary floating-point noise (1.005 -> 101). */
export function toCents(amount: number): number {
  if (!Number.isFinite(amount)) return 0;
  return Math.round(Number((amount * 100).toPrecision(12)));
}

export function fromCents(cents: number): number {
  return cents / 100;
}

export function roundMoney(amount: number): number {
  return fromCents(toCents(amount));
}

/** Sums money values at cent precision. */
export function sumMoney(values: Iterable<number>): number {
  let cents = 0;
  for (const v of values) cents += toCents(v);
  return fromCents(cents);
}

/** a × qty rounded to cents. */
export function multiplyMoney(amount: number, quantity: number): number {
  return roundMoney(amount * quantity);
}

/**
 * A per-unit amount for `total` spread over `quantity` units, chosen so that
 * multiplyMoney(perUnit, quantity) gives back `total` exactly. Uses the fewest decimals that
 * do (2, then 4, 6, 8): $10 over 2 → 5, $10 over 3 → 3.3333 (3 × 3.3333 rounds to 10.00).
 */
export function exactPerUnit(total: number, quantity: number): number {
  if (!(quantity >= 1) || !Number.isInteger(quantity)) throw new Error('quantity must be a whole number ≥ 1');
  const cents = toCents(total);
  if (cents % quantity === 0) return fromCents(cents / quantity);
  for (const decimals of [4, 6, 8]) {
    const scale = 10 ** decimals;
    const candidate = Math.round((cents / quantity / 100) * scale) / scale;
    if (toCents(multiplyMoney(candidate, quantity)) === cents) return candidate;
  }
  return cents / quantity / 100;
}

/**
 * How a total in cents divides into whole-cent unit costs: `highUnits` units at
 * `low + 0.01` and the rest at `low`. $10.00 over 3 → 1 unit at $3.34, 2 at $3.33.
 */
export function unitCentSplit(total: number, quantity: number): { low: number; high: number; highUnits: number; lowUnits: number } {
  const cents = toCents(total);
  const lowCents = Math.floor(cents / quantity);
  const highUnits = cents - lowCents * quantity;
  return { low: fromCents(lowCents), high: fromCents(lowCents + 1), highUnits, lowUnits: quantity - highUnits };
}

/** Percentage (e.g. 25.0 for 25%) or null when the denominator is not positive. */
export function percent(numerator: number, denominator: number): number | null {
  if (!(denominator > 0)) return null;
  return (numerator / denominator) * 100;
}

const formatterCache = new Map<string, Intl.NumberFormat>();

function moneyFormatter(currency: string, compact: boolean): Intl.NumberFormat {
  const key = `${currency}:${compact}`;
  let f = formatterCache.get(key);
  if (!f) {
    try {
      f = new Intl.NumberFormat(undefined, {
        style: 'currency',
        currency,
        ...(compact ? { notation: 'compact', minimumFractionDigits: 0, maximumFractionDigits: 1 } : {}),
      });
    } catch {
      f = new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD' });
    }
    formatterCache.set(key, f);
  }
  return f;
}

/** One minus sign everywhere: the true minus (−), as in "−$10.20", matching amounts written "−$x" elsewhere. */
const trueMinus = (text: string) => text.replace(/-/g, '−');

export function formatMoney(amount: number, currency = 'USD'): string {
  const text = moneyFormatter(currency, false).format(roundMoney(amount));
  return roundMoney(amount) < 0 ? trueMinus(text) : text;
}

/** $1,284 → $1.3K style, for axis ticks and tight spaces. */
export function formatMoneyCompact(amount: number, currency = 'USD'): string {
  if (Math.abs(amount) < 1000 && !Number.isInteger(amount)) return formatMoney(amount, currency);
  const text = moneyFormatter(currency, true).format(amount);
  return amount < 0 ? trueMinus(text) : text;
}

export function formatPercent(value: number | null, digits = 1): string {
  if (value === null || !Number.isFinite(value)) return '—';
  return `${value.toFixed(digits)}%`;
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat().format(value);
}

/** A plain amount: digits with an optional decimal point ("12", "12.5", "12.", ".99"). */
const PLAIN_AMOUNT = /^(?:\d+\.?\d*|\.\d+)$/;
/** A US-style grouped amount: commas every three digits, then an optional decimal part ("1,234.50"). */
const GROUPED_AMOUNT = /^\d{1,3}(?:,\d{3})+(?:\.\d*)?$/;
const CURRENCY_SYMBOLS = '$€£¥';

/**
 * Parses user-typed money ("$1,234.50", " 12 ", "(3.50)", "-$3.50") into a number.
 * Returns null for blank input and NaN for anything unclear.
 *
 * A comma is accepted only as a thousands separator in valid US grouping ("1,250", "1,234.50").
 * Anything else with a comma ("12,50", "1.234,56", "1,23") is refused rather than guessed: the
 * old parser dropped every comma, which turned "12,50" into 1,250.00 (SP-018). Spaces between
 * digits, exponents and repeated signs are refused too.
 */
export function parseMoneyInput(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === '') return null;
  let rest = trimmed;
  let negative = false;
  const parens = /^\((.*)\)$/.exec(rest);
  if (parens) {
    negative = true;
    rest = parens[1].trim();
  }
  // At most one minus sign and one currency symbol before the number, in either order ("-$3", "$-3").
  let minus = 0;
  let symbols = 0;
  for (;;) {
    const ch = rest.charAt(0);
    if (ch === '-') minus += 1;
    else if (ch !== '' && CURRENCY_SYMBOLS.includes(ch)) symbols += 1;
    else break;
    rest = rest.slice(1).trimStart();
  }
  // Or one currency symbol after it ("12.50 €").
  const last = rest.charAt(rest.length - 1);
  if (symbols === 0 && last !== '' && CURRENCY_SYMBOLS.includes(last)) {
    symbols = 1;
    rest = rest.slice(0, -1).trimEnd();
  }
  if (minus > 1 || symbols > 1 || (parens && minus > 0)) return Number.NaN;
  if (!PLAIN_AMOUNT.test(rest) && !GROUPED_AMOUNT.test(rest)) return Number.NaN;
  const value = Number(rest.replace(/,/g, ''));
  if (!Number.isFinite(value)) return Number.NaN;
  return (negative || minus === 1) && value !== 0 ? -value : value;
}

/** Shown when an amount has a comma that isn't a thousands separator (SP-018). */
export const MONEY_COMMA_HELP = 'Use a period for cents, like 12.50. A comma can only separate thousands, like 1,250.00.';

/**
 * Why a typed amount can't be used, in plain words, or null if it's blank or fine.
 * Forms and imports show this instead of guessing what an unclear amount meant.
 */
export function moneyInputError(raw: string): string | null {
  const v = parseMoneyInput(raw);
  if (v === null || !Number.isNaN(v)) return null;
  return raw.includes(',') ? MONEY_COMMA_HELP : 'Enter an amount like 12.50';
}
