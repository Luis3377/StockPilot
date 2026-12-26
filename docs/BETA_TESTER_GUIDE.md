# StockPilot private beta — tester guide

Thank you for testing StockPilot! This page explains what it is, how to start, what to try, and
how to tell us what you find. It takes about 5 minutes to read.

> **For the owner:** fill in the two placeholders before sending: the beta address
> (`https://stockpilot-beta.pages.dev` unless you choose a custom domain) and your reply email.
> The invitation text is in `docs/beta/INVITE_EMAIL.md`.

## What StockPilot is

An inventory and profit assistant for resellers, collectors and small businesses. It keeps track
of what you own, what you paid, what it may be worth, and what you've actually made after fees,
shipping and other costs.

**Your data stays in your browser.** There's no account and no server: everything you enter is
saved on this device, in this browser. That has two consequences:

- **Download a backup now and then** (Settings → Download backup). StockPilot reads each backup
  back before saying it's done, and tells you if anything in it couldn't be read. Clearing website data, switching
  browsers or changing devices means StockPilot starts empty, and a backup file is how you get your
  records back (Settings → Restore from backup).
- On iPhone, **add StockPilot to your Home Screen** (Share → Add to Home Screen) and use it from
  there: Safari can clear website data that hasn't been used for a while, and a Home Screen app
  lowers that risk. The Home Screen app keeps its data separate from Safari, so start there.

The AI scanner is **off** in this beta. StockPilot needs a connection to open; once it's open, it
saves everything on your device.

## Talk to StockPilot

On Overview or Inventory, tap **Talk to StockPilot**. In a supported browser, choose
**Start talking**. Otherwise, type or use your keyboard's microphone. Try one sentence
in English at a time. For example, say “I bought three lamps for 45 total”, “Find lamps”,
“I sold one lamp for 30 with 4 fees” or “How much profit did I make this month?”

Tap **Preview**. Check the transcript, quantity, currency, date and fees. For a sale,
confirm the inventory item. **Review item** or **Review sale** opens the editable form.
Only the final **Add item** or **Record sale** saves anything. Use manual entry for
multiple different products, split conditions and unsupported wording.

### Try a conversation

Choose **Voice conversation** and then **Start voice**. Say “I bought five controllers.”
When asked how much, say “100 total.” Try “Actually 90 total,” then “What if I sell
them for 35 each?” You should hear an estimate of 85 profit before selling expenses.
Try “What about 25 each with 5 shipping and 4 fees?” Each example uses only the
expenses you mention in that example. The purchase stays at 90. You can ask a
follow-up like “What about last month?” after a profit question, too.

If you say “make it 25,” choose **Quantity** or **Price**. To skip that question,
say “25 items” or “25 total.” Use **Keep original** to discard the correction.
On a sale, try “fees were 10 percent.” Check the proposed amount before accepting.
The percentage applies to the sale total. Only the resulting money amount goes
into the review form. If you edit the sale price in that form, check the fee again.

Tap **Interrupt** to take your turn. Say “pause” while listening or tap **Pause**.
The microphone pauses while StockPilot speaks, then listens again automatically.
If playback is unavailable, read the reply and continue by typing or tapping the
microphone. Typing pauses voice. Only the final button in the review form saves a
record. Closing the conversation clears its context.

StockPilot understands specific phrases and answers questions using its built-in rules.
The browser or keyboard may send your voice to its speech provider. Use made-up examples
for testing and avoid personal details. You can always type instead.

## The beta site

The beta has its own address: **[beta address]**. It's private:

- The first time, you'll see a **sign-in page**. Enter the email address we invited, then type the
  6-digit code you receive by email. You stay signed in on that browser for about a month.
- The sign-in only lets you open the site. StockPilot still has **no account**: your records are
  never sent anywhere, including to us.
- The beta site **keeps its own records**, separate from the main StockPilot site. If you already
  use StockPilot and want your records in the beta, download a backup on the main site and use
  **Restore from backup** here. Nothing is copied automatically, either way.
- The beta shows a **Beta** badge next to the logo, so you always know which one you're in.
- We'll update the beta during the test. When a new version is ready, a bar says **"A new version
  of StockPilot is available"**: press **Reload** when it suits you. Your records stay as they are.
  If you have StockPilot open in two tabs, keep them on the same version (reload both).

## Getting started (5 minutes)

1. Open the beta address and sign in. Choose how you use StockPilot: **Reseller**, **Collector** or
   **Small business**. You can switch later; switching never changes your data.
2. Choose **Explore with demo data** to look around with sample records first, or **Start with my
   own inventory**. The demo is kept completely separate from your records; leave it any time with
   **Exit demo**.
3. The **Learning Center** (graduation-cap icon) has short, hands-on lessons. Lessons that
   practise use their own sample records, so your data is never touched.

## What we'd like you to try

Use it for real if you can: your actual items and sales give the most useful feedback. If you
only have a few minutes, try these:

- **Everyone:** add three items you own, record a sale with its fees and shipping, and check that
  the profit on Sales & Profit matches what you'd work out yourself.
- **Resellers:** **Max bid** (Inventory → Max bid) before your next auction or pallet; **Add bulk
  lot** for something you bought as a box; **Smart Insights**; **Profit by source**.
- **Collectors:** add items with what you paid and your estimate of today's value; organise them
  by category and location; look at the value over time.
- **Small businesses:** low-stock alerts, **Count Check** (compare your shelves with the records),
  **Monthly Close**, **Financial Planning** (tax set-aside).
- **eBay sellers:** import your Transaction and Payout reports (Sales & Profit → Payouts).
- **Back up and restore** once: Settings → Download backup, then Settings → Restore from backup
  with that file. **Check a backup file** tells you what a file contains without changing anything.

## Reporting a problem or idea

Please tell us about anything that's wrong, confusing, slow or missing: small things too.

1. In StockPilot, open **Settings → Feedback & problems**.
2. Press **Copy diagnostics**. This copies your app version, device type and how many records you
   have: **never** names, notes, amounts or anything else you typed. Press **See what's included**
   to read it first.
3. Press **Send feedback**. A short private form opens (about 2 minutes). Paste the diagnostics
   into it.

The form asks what you were doing, what happened and what you expected. Screenshots help a lot:
email them in reply to your invitation. If StockPilot ever shows **"ran into a problem"**, that
screen has its own **Copy diagnostics** button too.

**If something you entered seems to be missing:** don't clear anything, reinstall or sign out.
Leave the tab open, download a backup from Settings if StockPilot still opens, and send the form
straight away (choose "I lost data"). Records are usually still in the browser and can be
recovered.

**Never send your backup file or screenshots of private records unless you're happy to share
them.** We don't need your data to fix most problems, and we'll ask if we do.

No form? Email: **[owner's reply email]**.

## Known limitations in this beta

- Data lives in one browser on one device. Moving it means backup → Restore; there's no sync.
- Amounts are in one currency; changing the currency symbol doesn't convert amounts.
- Payout reconciliation reads eBay reports only.
- Tax figures are planning aids, not tax advice. StockPilot doesn't know your tax situation.
- Opening StockPilot needs an internet connection (about 260 kB, compressed, the first time); it
  doesn't yet open offline.

## Your privacy

StockPilot has no accounts, no analytics and no tracking, and the AI scanner is off. StockPilot keeps your
inventory in this browser. It does not store a voice recording or send your transcript to an AI service.

The following features can use the internet.

- **Optional dictation** may send audio to the browser or keyboard's speech provider.
- the **sign-in** (your email address, handled by Cloudflare, the beta's host, to send your code);
- a small **version check**: about every 30 minutes, StockPilot asks the beta site whether a newer
  version exists. It sends nothing about you or your records;
- the **feedback form** (Google Forms), only when you open and send it. It doesn't ask for your
  email unless you want a reply.
