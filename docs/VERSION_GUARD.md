# Version guard: protecting records during the one-time update

_Status: **built and tested on the isolated branch `claude/version-guard`. Not merged, not
deployed.** The owner asked for this protection before the production release (2026-12-20). It
goes live only as part of the release you authorize (`docs/RELEASE_CHECKLIST.md`, D3)._

## The problem it solves

The StockPilot live today (Oct 2026, commit `281d57b`) understands six kinds of records. When it
saves, it writes back only those six, so it would **permanently drop** everything newer: lots, bid
plans, sources, trips, time, payouts, monthly closes, year-ends, planning, the inventory ledger,
and the newer item and sale fields.

That can happen in two ways once the new version is live:
1. **A tab left open across the update.** Someone has StockPilot open, the update goes live, they
   open it in a second tab (new version) and add records, then go back to the old tab and change
   anything. The old tab's save overwrites the new records.
2. **A rollback.** If the old code were ever deployed again, its first save would do the same.

The old code can't be changed or warned: it's already in people's browsers.

## How it works

The browser database (`stockpilot` in IndexedDB) gets **version number 2**. Nothing else changes:
the same stores, the same keys, and no record is read, rewritten or moved during the upgrade.
Browsers enforce version numbers themselves, which gives three protections:

| Situation | What happens |
| --- | --- |
| An old tab is open when the new version starts | The new tab can't upgrade the database while the old one holds it. It shows **"Close your other StockPilot tabs"**, and opens by itself, with everything, as soon as the old tab is closed or reloaded. The old tab keeps working meanwhile, and its last changes are kept. |
| The new version has opened the database | The old code can't open it at all (the browser refuses a lower version). Old tabs, cached copies or a rollback can neither read nor overwrite the records. The old release then shows its own first-run screen in an unsaved session, and **nothing it does is stored**. |
| A future version (3) opens while this one is open | This tab lets go immediately and shows **"StockPilot was updated in another tab"** with a Reload button. If this older build is loaded again, it says the records were saved by a newer version and asks for a reload. It never starts an empty session that would look as if everything was gone. |

Reloading the old tab also works: a reload gets the new code (there is no offline cache), so
both tabs end up on the new version.

## What it can't do, and what it costs

- **It can't be undone.** A browser that has opened version 2 can never be opened by the old
  release again. That is the point, but it means: **never roll back past this version.** Fix
  forward instead. If an emergency rollback is unavoidable, deploy an older build *of this
  branch*, never `281d57b`. (Rolling back to `281d57b` would show users an empty first-run
  screen. Their records would be safe but out of reach until a newer version is deployed again.)
- **The first open after the update can wait** for the user to close an old tab. The screen
  says what to do, and nothing is lost while it waits.
- **It doesn't protect a tab that never reloads and is never closed** from being out of date. It
  only stops that tab from writing over newer records.
- **It's needed once.** Future releases keep version 2 unless they add new stores. The in-app
  "a new version is available" notice (already on the beta branch) handles ordinary updates.

## Where it applies

- **Production (GitHub Pages):** this is the protection that matters. Users there have data
  saved by the Oct 2026 release.
- **The private beta site:** a separate address with its own empty storage, so the old release
  has never run there. The guard does no harm there and can ship with the beta, so testers run
  exactly what production will.

## Code

- `src/data/storage.ts`: `DB_VERSION = 2`; opening waits instead of failing when blocked
  (`onBlocked`); `onversionchange` closes the database and tells the app (`onVersionChange`); a
  `VersionError` becomes `StorageTooNewError`, which is never covered up by the in-memory fallback.
- `src/data/store.ts`: app status `waiting` and `replaced`.
- `src/App.tsx`: the two screens (`waiting-for-old-tab`, `replaced-by-newer-tab`).

## Tests (all with disposable data, nothing touches a real user's browser)

| Test | What it proves |
| --- | --- |
| `src/data/versionGuard.test.ts` (6 unit tests, `fake-indexeddb`) | Upgrade from v1 keeps every key and record unchanged; a v1 connection blocks the upgrade and the open waits instead of failing; `onversionchange` closes and reports; a v3 database gives `StorageTooNewError`, with no in-memory fallback |
| `e2e/version-guard.spec.ts` (desktop + iPhone 13) | The waiting screen appears while a v1 connection is held, passes axe (WCAG 2.2 AA), and the app opens with the old records once it closes; a v3 open shows the "updated in another tab" screen (axe-clean); reloading the older build shows the "newer version" message, never an empty first-run screen |
| `scripts/version-guard-check/run.sh` | **The real Oct 2026 build** (`281d57b`) and this build on one origin in one throwaway browser profile, like two tabs during the update. 14 checks, listed in the script: the old release saves at v1; the new tab waits; the old tab can still save; closing it lets the new tab open with both records; a new save gives v2 plus the ledger; the old release opened again can't read or write the records; two new tabs work together; a v3 open makes both show the "replaced" screen |
| `scripts/upgrade-check/run.sh` | Records saved by the Oct 2026 release open unchanged in the new version (now at v2), field for field, and an old backup restores identically |

Results are in `QA_RESULTS.md`.

## To release it

1. Owner authorizes the release (it's part of D3/D4 in `docs/RELEASE_CHECKLIST.md`).
2. Merge `claude/version-guard` into the release branch above #16 (as a PR, so CI runs).
3. Before going live: rerun the full browser suite, `scripts/upgrade-check/run.sh` and
   `scripts/version-guard-check/run.sh` on the exact commit.
4. Tell users in the release note: "If StockPilot asks you to close other tabs, close them (or
   reload them). Your records are safe."
