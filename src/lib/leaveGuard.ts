// Leaving a form page with unsaved typing (SP-041). Dialogs ask "Discard what you’ve typed?"
// before closing (SP-023); a page that is itself a form (the Max Bid calculator) asks the same
// before the app shows another screen, whichever way the person leaves:
//   - a link: the menu, the bottom tabs, or a link on the page;
//   - the browser's Back or Forward (or a phone's back gesture);
//   - closing or reloading the tab (the browser's own question; browsers don't allow wording).
// The page's own buttons that move on after saving navigate in code and are never stopped.
//
// HashRouter can't hold back navigation itself (that needs a data router), so links are caught
// before React Router sees the click, and Back/Forward are undone at once and redone on "Discard".

/** Where the person was going: an in-app path, or a step through the browser's history. */
export type LeaveTarget = { to: string } | { delta: number };

let ask: ((target: LeaveTarget) => void) | null = null;
/** React Router's index of the history entry the guarded page is on (hash history keeps it in `history.state.idx`). */
let guardedIdx: number | null = null;
/** The next popstate is the guard putting the address back: React Router never saw the first one, so it mustn't see this. */
let restoring = false;
let installed = false;

const historyIndex = (state: unknown): number | null => {
  const idx = state && typeof state === 'object' ? (state as { idx?: unknown }).idx : undefined;
  return typeof idx === 'number' ? idx : null;
};

/** Turns the question on (with what to do when someone tries to leave) or off (`null`). */
export function setLeaveGuard(onLeave: ((target: LeaveTarget) => void) | null) {
  ask = onLeave;
  guardedIdx = onLeave ? historyIndex(window.history.state) : null;
}

function onClick(e: MouseEvent) {
  if (!ask || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const link = e.target instanceof Element ? e.target.closest('a[href]') : null;
  if (!(link instanceof HTMLAnchorElement) || (link.target && link.target !== '_self') || link.hasAttribute('download')) return;
  const href = link.getAttribute('href') ?? '';
  // Only the app's own screens; a link to this same screen changes nothing.
  if (!href.startsWith('#/') || href === window.location.hash) return;
  // Before React Router's own handler (on the app's root, below the document) can navigate.
  e.preventDefault();
  e.stopPropagation();
  ask({ to: href.slice(1) });
}

function onPopState(e: PopStateEvent) {
  if (restoring) {
    restoring = false;
    e.stopImmediatePropagation();
    return;
  }
  if (!ask) return;
  const to = historyIndex(e.state);
  // Without both positions the step can't be undone exactly: let it go rather than guess.
  if (to === null || guardedIdx === null || to === guardedIdx) return;
  e.stopImmediatePropagation();
  const delta = to - guardedIdx;
  restoring = true;
  window.history.go(-delta);
  ask({ delta });
}

function onBeforeUnload(e: BeforeUnloadEvent) {
  if (!ask) return;
  e.preventDefault();
  // Older browsers need returnValue set to show their question.
  e.returnValue = '';
}

/**
 * Called once at startup, before the router: listening in the capture phase puts the guard ahead
 * of React Router's own listeners (on the window for Back/Forward, on the app's root for clicks).
 */
export function installLeaveGuard() {
  if (installed) return;
  installed = true;
  document.addEventListener('click', onClick, true);
  window.addEventListener('popstate', onPopState, true);
  window.addEventListener('beforeunload', onBeforeUnload);
}
