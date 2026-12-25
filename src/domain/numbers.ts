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
