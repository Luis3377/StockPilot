// After a save that was refused, bring the first problem into view and put focus on its field, so
// the reason is never out of sight (SP-034). Used by every dialog (src/ui/Dialog.tsx) and by page
// forms with their own Save button (Max Bid).

export const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

const PROBLEM = '[aria-invalid="true"], [role="alert"]';

/** The text of each problem message showing in `root` now, to tell later which ones are new. */
export function problemSnapshot(root: ParentNode | null): Map<Element, string> {
  return new Map([...(root?.querySelectorAll('[role="alert"]') ?? [])].map((el) => [el, el.textContent ?? '']));
}

/**
 * After a save that was refused: brings the first problem in `root` into view and puts focus on its
 * field, so the reason is never out of sight (SP-034). A field marked aria-invalid counts always
 * (tapping Save again shows it again); a message with no field (role="alert") counts when it
 * appeared or changed since `before`, so a warning that was already showing isn't jumped to. A
 * field is centred with its label and message, and focused. Returns whether there was a problem.
 */
export function revealFirstProblem(root: ParentNode | null, before: Map<Element, string> = new Map()): boolean {
  if (!root) return false;
  const first = [...root.querySelectorAll<HTMLElement>(PROBLEM)].find((el) => {
    if (!el.getClientRects().length) return false;
    if (el.matches('[aria-invalid="true"]')) return true;
    const text = el.textContent?.trim() ?? '';
    return text !== '' && before.get(el)?.trim() !== text;
  });
  if (!first) return false;
  (first.closest<HTMLElement>('[data-field]') ?? first).scrollIntoView({ block: 'center' });
  if (first.matches('[aria-invalid="true"]')) (first.matches(FOCUSABLE) ? first : first.querySelector<HTMLElement>(FOCUSABLE))?.focus({ preventScroll: true });
  return true;
}

/** revealFirstProblem once React has drawn the messages a save just set. */
export function revealAfterRender(getRoot: () => ParentNode | null, before: Map<Element, string> = new Map()) {
  requestAnimationFrame(() => requestAnimationFrame(() => revealFirstProblem(getRoot(), before)));
}
