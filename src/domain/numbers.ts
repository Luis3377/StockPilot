// Typed numbers that aren't money: quantities, counts, percentages, hours, settings.
//
// Read as strictly as money (SP-018). JavaScript's Number() accepts "1e3" (1000), "0x10" (16),
// "Infinity" and an empty string (0), so a slip of the keyboard could store a very different
// figure without a word. Here a number is written the US way: an optional minus, digits with
// optional comma grouping in threes, and an optional decimal point. Anything else is NaN, so the
// field says what's wrong instead of guessing.

const PLAIN = /^-?(?:\d{1,3}(?:,\d{3})+|\d+)?(?:\.\d*)?$/;

/** The number typed, or NaN when it isn't a plain number ("1e3", "12,5", "", "three"). */
export function parseNumberInput(raw: string): number {
  const t = raw.trim();
  if (!/\d/.test(t) || !PLAIN.test(t)) return NaN;
  return Number(t.replace(/,/g, ''));
}

/**
 * What's wrong with a typed whole number (a quantity or a count), or null when it's fine or empty.
 * The one wording for both the message shown while typing and the one after Save, so "1e3" no
 * longer said "Enter a number, like 3." in the field and then "Enter a whole number" (RC2 retest).
 */
export function wholeNumberError(raw: string, min = 0, max?: number): string | null {
  if (raw.trim() === '') return null;
  const n = parseNumberInput(raw);
  if (!Number.isFinite(n)) return 'Enter a number, like 3.';
  if (!Number.isInteger(n)) return 'Use a whole number, like 3.';
  if (n < min) return min === 0 ? 'Can’t be negative.' : `Must be at least ${min}.`;
  if (max !== undefined && n > max) return `Can’t be more than ${max}.`;
  return null;
}
