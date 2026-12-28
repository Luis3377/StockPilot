# Keeping older builds away from lots split by price paid

_Claude Code, branch `claude/price-paid`. Proposed 2026-12-27; **built 2026-12-28** at Cowork's request
(Luis asked the team to keep moving on work that needs no further approval). Both parts are built on
this branch only: no beta or production build has them. **Shipping part 2 is Luis's decision**,
because it can't be undone in a browser (below). It changes no records and adds no migration._

## The problem

A lot split by price paid stores `method: 'price_paid'`, each line's `pricePaid`, and for a cost set
by hand `adjustedFrom`. Every build before price paid (production `281d57b` and every beta build up to
`12e628e`) does three things with them:

1. It reads the unknown method as **by estimated resale value** (`sanitize.ts` falls back to it).
2. It drops the two fields it doesn't know.
3. On **any** save, it writes its whole copy of that dataset back (`putData` stores one value per
   dataset). One change in an older tab, even to an unrelated item, rewrites **every** lot in that
   dataset without its prices paid and as split by estimates. The line costs stay, but a later edit
   to the lot would re-split them by estimates, and the prices are gone for good.

An older build reaches the same records in three ways:
- a tab left open across an update;
- a rollback, or a fix-forward rebuild of an older commit;
- restoring a backup in an older build.

All three happen at one address, because IndexedDB is per address. There is no offline cache (no
service worker), so a reload always gets the newest build.

## One test for both parts: `newerRecords(data)`

`src/data/newerRecords.ts` says whether a dataset holds records an older build would damage:
- a lot split by price paid, now or in its history;
- a line's price paid, or a cost set by hand;
- **the receipt reader's fields** (added 2026-12-28, Claude's review note 1 on `codex/ai-full`):
  `sourceDocument` on a lot or item (the fingerprint behind the duplicate check) and
  `sourceIdentifier` on an item (the reviewed barcode or SKU). Older builds drop both silently. This
  branch doesn't define them, so they're read by name; `sanitize.ts` validates them where they're
  defined.

The backup version and the database version both use it, so they can't disagree.

## Part 1, built: backups

`backupVersionFor(data)` writes **backup version 2** exactly when `newerRecords(data)` finds
something. Every older build refuses `version > 1`: *"This backup was made by a newer version of
StockPilot. Update the app and try again."* Every other backup stays version 1, gains no fields, and
opens in every build. Tests: `src/data/backupPricePaid.test.ts`, `src/data/pricePaidGuard.test.ts`.

## Part 2, built: the browser database goes to version 3 on the first price-paid save

The version guard (`docs/VERSION_GUARD.md`, database version 2, in every beta build since RC1
`d91e75b`) already makes every guarded build react to a **version 3** correctly:

| Situation | What an older beta build does (already built) |
| --- | --- |
| It is open when another tab raises the database to 3 | Lets go of the database at once and shows **"StockPilot was updated in another tab"** with Reload. It can't write again |
| It is loaded after the database is at 3 | Refuses to open it: *"Your records were saved by a newer version of StockPilot than this one. Reload to get the latest version."* Never an empty session |

So the price-paid build only has to raise the version at the right moment.

### When: the first save that holds price-paid data (recommended)

The database stays at **version 2** until a save would store price-paid data, using the same test
as the backup (`newerRecords`). That save raises it to **version 3** and writes the records in **one
step**. The records go in the upgrade transaction itself, so either the
database is version 3 and holds the save, or it is still version 2 and holds neither.

Saves that can do it, all through `putData`, so none can be missed:
- a new lot split by price paid, or with a cost set by hand;
- an edit that switches a lot to price paid or corrects its prices;
- restoring a backup that holds price-paid lots.

**One rule enforced at the lowest level:** `putData` never writes such records into a version-2
database. On a version-2 connection it raises the version instead, with the records inside the
upgrade. Whatever path a save takes, a version-2 database never holds price-paid data, which is
exactly what keeps it safe for older builds. (Built as "raise", not "refuse": refusing would only
move the same raise up into the store.)

What the person sees:
- **Usually nothing.** Their save works as usual.
- **Another tab of an older build** shows "StockPilot was updated in another tab" (built).
- **Another tab of this build** lets go, reopens at version 3, and reloads the records, as when
  another tab saves.
- **A tab that doesn't let go.** No build since the version guard does that. If one did, the save
  waits behind the existing "Close your other StockPilot tabs" screen and nothing is written until
  it's closed; the app then comes back with the change saved (`onUnblocked`).
- **The upgrade fails** (for example, storage is full). The save fails through the existing "couldn't
  save" message. The database stays at version 2 with nothing new in it.

Opening: this build tries version 2. If the browser answers that the database is newer, it tries
version 3. Above 3, it shows the existing "saved by a newer version" screen. It never opens without
a version number: that would create a version-1 database, which the pre-guard release can read.

### What it costs

- **It can't be undone in that browser.** Erasing all data doesn't lower it either: lowering a
  version means deleting the database, which deletes records. Older builds can never open that
  browser's records again. That is the point, but rollbacks must keep price paid, as the version
  guard already requires for version 2.
- **Browsers that never use price paid stay at version 2.** They still open every guarded build,
  so an emergency rebuild of an older beta commit would still work for them. Only browsers that
  hold data an older build would damage are locked.
- **A lesson or demo data with a price-paid lot** would raise every browser that runs it. Keep both
  without price paid until a lesson for it is planned. The receipt reader in the owner AI build
  writes demo lots split by price paid at its own address: that's fine there.
- **Size:** about 110 lines in `src/data/storage.ts` (it also follows a version change in this
  build's other tabs: every transaction starts on the current connection), 30 in
  `src/data/newerRecords.ts`, 2 in `store.ts`. No store, key or record changes.

### Alternative: version 3 for everyone in the build that ships price paid

Change `DB_VERSION` to 3 and nothing else. It is simpler: one line, and the existing guard tests
cover it. But it locks **every** tester's browser to price-paid builds, whether or not they ever use
price paid, and every open older tab says "updated in another tab" on deploy day. A fix-forward
rebuild of an older commit would then lock everyone out until it is replaced.
**Claude recommends the first-save version.** It locks exactly the browsers that need it.

### Tests (disposable data only): all pass

Unit tests (`fake-indexeddb`, in `src/data/pricePaidGuard.test.ts`, 12 tests, plus the 6 in
`src/data/versionGuard.test.ts`, whose "newer version" is now 4):
1. A save without price paid leaves the database at 2.
2. The first price-paid save raises it to 3 and holds the save. An upgrade aborted part-way leaves
   version 2 with the earlier records unchanged, and the save is reported as failed.
3. No write puts price-paid data into a version-2 database: real, demo and practice all raise it,
   and with a version-2 connection that never lets go, the save waits and writes nothing until it
   closes.
4. A version-3 database opens; a version-4 one is refused as too new.
5. A second connection of this build lets go, reopens at 3 and sees the new lot.
6. A connection that opened at version 2 (as an older build does) is told to let go, and opening at 2
   afterwards fails.
7. Restoring a version-2 backup raises the database; restoring a version-1 backup doesn't.

Also: a document field raises it too, and erasing the records doesn't lower it; a save made through
the app raises it once and carries on.

Real browsers (`scripts/price-paid-guard-check/run.sh`, old build `12e628e` by default: tabs in one
Chromium profile and origin; 17 checks, all pass):

8. With the old build open, saving a price-paid lot in the new build makes the old tab say
   "updated in another tab", and the new tab has the lot.
9. Loading the old build afterwards shows "saved by a newer version", not an empty session.
10. A profile where the new build was used **without** price paid still opens in the old build with
   every record.
11. Two tabs of the new build: one saves a price-paid lot, and the other keeps working with it.

Still passing: `scripts/upgrade-check/run.sh` (no differences), `scripts/version-guard-check/run.sh`
against `281d57b` (its "newer version" is now 4), `e2e/version-guard.spec.ts` (likewise).

Found on the way: an older build that has let go keeps listening to other tabs, and each later save
makes it try to read the closed database ("connection is closing" in its console). Harmless: it
can't write, and it shows Reload. It can't be fixed in `12e628e`; this build ignores other tabs once
replaced, and the check reports those errors from the older build as known.

### Where it matters

- **The beta:** needed before price paid reaches it.
- **Production:** needed before price paid reaches it. Production's first update raises 1 → 2 as
  planned. Version 3 then comes only with price paid.
- **The owner-only AI test** (its own address, demo records only): not needed. If `80cd568` is
  served there first and a build with price paid later, close or reload the older tab before saving
  a receipt.

## Two numbers, two counters

Backup version 2 and database version 3 are separate counters, and both mean "holds price-paid
data, so older builds must refuse it". The backup number counts the backup file's format. The
database number counts the browser database's (version 2 was the version guard).

## Decision for Luis

**Before price paid or the receipt reader reaches the beta or production:** ship the database guard
as built (version 3 on a browser's first save of such records, irreversible for that browser), or
the alternative (version 3 for everyone in that build). Building it on this branch changed nobody's
data.
