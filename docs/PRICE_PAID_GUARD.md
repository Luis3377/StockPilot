# Keeping older builds away from lots split by price paid (proposal)

_Proposal by Claude Code, 2026-12-27, for Luis's decision, reviewed by Cowork and ChatGPT. Branch
`claude/price-paid`. **Not built.** The backup guard (part 1) is built. The database guard (part 2)
needs Luis's approval before it is built, and it must be in place before price paid reaches the
beta. It changes no records and adds no migration._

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

## Part 1, built: backups

`backupVersionFor(data)` writes **backup version 2** only when the data holds price-paid information:
- a lot split by price paid, now or in its history;
- a line's price paid;
- a cost set by hand.

Every older build refuses `version > 1`: *"This backup was made by a newer version of StockPilot.
Update the app and try again."* Every other backup stays version 1, gains no fields, and opens in
every build. Tests: `src/data/backupPricePaid.test.ts`.

## Part 2, proposed: the browser database goes to version 3 on the first price-paid save

The version guard (`docs/VERSION_GUARD.md`, database version 2, in every beta build since RC1
`d91e75b`) already makes every guarded build react to a **version 3** correctly:

| Situation | What an older beta build does (already built) |
| --- | --- |
| It is open when another tab raises the database to 3 | Lets go of the database at once and shows **"StockPilot was updated in another tab"** with Reload. It can't write again |
| It is loaded after the database is at 3 | Refuses to open it: *"Your records were saved by a newer version of StockPilot than this one. Reload to get the latest version."* Never an empty session |

So the price-paid build only has to raise the version at the right moment.

### When: the first save that holds price-paid data (recommended)

The database stays at **version 2** until a save would store price-paid data, using the same test
as the backup (`backupVersionFor(data) === 2`). That save raises it to **version 3** and writes
the records in **one step**. The records go in the upgrade transaction itself, so either the
database is version 3 and holds the save, or it is still version 2 and holds neither.

Saves that can do it, all through `putData`, so none can be missed:
- a new lot split by price paid, or with a cost set by hand;
- an edit that switches a lot to price paid or corrects its prices;
- restoring a backup that holds price-paid lots.

**One rule enforced at the lowest level:** `putData` refuses to write price-paid data on a version-2
connection. Whatever path a save takes, a version-2 database never holds price-paid data, which is
exactly what keeps it safe for older builds.

What the person sees:
- **Usually nothing.** Their save works as usual.
- **Another tab of an older build** shows "StockPilot was updated in another tab" (built).
- **Another tab of this build** lets go, reopens at version 3, and reloads the records, as when
  another tab saves.
- **A tab that doesn't let go.** Only the pre-guard release, which never ran on the beta address,
  can do that. The save waits and says *"Close your other StockPilot tabs to save this lot."* Nothing
  is written until they're closed.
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
- **Size:** about 60 lines in `src/data/storage.ts` and its tests. No store, key or record changes.

### Alternative: version 3 for everyone in the build that ships price paid

Change `DB_VERSION` to 3 and nothing else. It is simpler: one line, and the existing guard tests
cover it. But it locks **every** tester's browser to price-paid builds, whether or not they ever use
price paid, and every open older tab says "updated in another tab" on deploy day. A fix-forward
rebuild of an older commit would then lock everyone out until it is replaced.
**Claude recommends the first-save version.** It locks exactly the browsers that need it.

### Tests before it ships (disposable data only)

Unit tests (`fake-indexeddb`, in `src/data/versionGuard.test.ts`):
1. A save without price paid leaves the database at 2.
2. The first price-paid save raises it to 3 and holds the save. An upgrade aborted part-way leaves
   version 2 with the earlier records unchanged, and the save is reported as failed.
3. `putData` refuses price-paid data on a version-2 connection.
4. A version-3 database opens; a version-4 one is refused as too new.
5. A second connection of this build lets go, reopens at 3 and sees the new lot.
6. A connection that opened at version 2 (as an older build does) is told to let go, and opening at 2
   afterwards fails.
7. Restoring a version-2 backup raises the database; restoring a version-1 backup doesn't.

Real browsers (`scripts/version-guard-check/run.sh` with the old build set to `12e628e`: two tabs in
one Chromium profile):

8. With the old build open, saving a price-paid lot in the new build makes the old tab say
   "updated in another tab", and the new tab has the lot.
9. Loading the old build afterwards shows "saved by a newer version", not an empty session.
10. A profile where the new build was used **without** price paid still opens in the old build with
   every record.
11. Two tabs of the new build: one saves a price-paid lot, and the other keeps working with it.

These must keep passing: `scripts/upgrade-check/run.sh` (records saved by the live beta open
unchanged) and the existing version guard tests.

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

**Approve the database guard as proposed:** version 3 on a browser's first price-paid save,
irreversible for that browser. The alternative is version 3 for everyone in the build that ships price
paid. Only once approved does Claude build it, with the tests above, on this branch.
