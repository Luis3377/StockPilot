# Ask results: tables and cards in the chat, for voice and text (draft, not deployed)

_Claude Code, 2026-12-28, branch `claude/ask-results` (from `claude/ai-next` @ `a8e79f0`). For ChatGPT
(who builds the screen: `src/ownerVoice/live.ts`, `src/pages/ask`, the CSS) and Cowork (tests, Luis's
mockup). Free development and simulated tests only: no paid call, no upload._

Luis, after his first live call (Dec 27, 9:25 PM CT): voice inside the normal chat, whole turns, results
as tables and cards while it speaks a short summary, actions on each card, one conversation for voice
and text including "the second one", a compact voice bar.

## 1. What this branch gives the screen

| Commit | What |
| --- | --- |
| `9872895` | `src/ai/assistant/results.ts`: results v1. `stock_list`, `profit_summary` and `pick_from_list`. The session keeps the lists on screen. |
| `85e4dc4` | Instructions (main point, no tables read aloud, screen only with `on_screen`), the call's lookup budget, this document. |

**Checks on `85e4dc4`:**
- app 971 and Worker 308 unit tests pass;
- the Ask, voice, continuity and attachments browser specs pass on desktop and iPhone 13: 187
  passed, 1 skipped;
- the owner rehearsal passes every stage, continuity included, on the real Worker bundle with a
  fake OpenAI.

**Results v1** (`RESULTS_VERSION = 1`). Every local lookup returns, next to what the model is sent, a
typed `Result` the page draws:
- **What it's built from:** in the same step, from the same values, so the screen and the assistant
  have the same figures to the cent.
- **What it's never built from:** model text. The model's only input is the tool's checked arguments
  (which lookup, period and number of rows).
- **Cost:** drawing a result needs no API call.

| `kind` | From | Holds |
| --- | --- | --- |
| `profit_summary` | `profit_summary` | `current` and `previous` totals: sales, units, revenue, cost of goods, gross profit, fees, shipping, other expenses, total selling expenses, realized profit, margin. Also `period`, `prior` and `change` (current minus previous: revenue, profit). |
| `comparison` | `compare_periods` | Two `Figure`s and `difference` (a minus b) |
| `figure` | `get_figures` | One `Figure`: its headline value and lines, as Insights shows them |
| `ranking` | `rank_items` | Rows with units, sales, revenue, profit and margin. A deleted item keeps its row, with `exists: false` and no actions. |
| `stock_list` | `stock_list`, `find_items` | Rows with stock, status, alert level, unit cost and on-hand cost. `filter.query` holds a search's words as the model typed them: show them as plain text. |
| `slow_stock` | `slow_movers` | Rows with days without a sale and cost, plus the total cost |
| `restock` | `restock_candidates` | Rows in priority order: out of stock first, then the furthest below its alert level |
| `item` | `get_item` | The item's details and its last 5 sales |

**Fields on every result:**
- `version`, `id`, `kind`, `asOf` and `currency`;
- `title`: StockPilot's own label;
- `warnings`: the calculations' own warnings, all of them. The model gets four;
- `actions`.

**Lists also have:**
- `total`: every match;
- `rows`: at most `SCREEN_ROWS` (50), in the tool's order;
- `truncated`.

The model still gets its `limit` (10 by default), so the screen can show more than is spoken.

**Money** is `{ cents, formatted }`. **Percentages** are `{ value, formatted }` to one decimal place,
or `null` without revenue.

**Actions** are local only. Map each to what already exists; every save still goes through the
form.

| `type` | Opens | Offered when |
| --- | --- | --- |
| `open_item` | `/inventory/:id` | The item exists |
| `edit_item` | `dialogs.editItem(itemId)` | The item exists |
| `record_sale` | `dialogs.recordSale(itemId)` | Selling is on and some are left |
| `restock` | `dialogs.stock(itemId, 'restock')` | Low or out of stock |
| `open_sale` | `dialogs.editSale(saleId)` | A sale in an item card. A closed month still refuses the save. |
| `open_page` | `/inventory`, `/sales` or `/insights` | Every result except an item card |

## 2. Wiring it in (ChatGPT)

- **Text:**
  - Pass `gateway.chat({ …, shown, screen: true })`.
  - The turn returns `results` (draw them with the reply, in order) and `shown`. Keep `shown` for the
    next turn and for the next call.
- **Voice:**
  - Create the session with `new ToolSession(ctx, cards, { shown, screen: true })`.
  - Draw `tools.results` as they grow, on `changed()`.
  - When the call ends, hand `tools.shown` back to the chat with the cards.
  - `events.ts` already calls `tools.endTurn()` after each spoken answer.
- **`screen: true` only once the page draws every result.** Until then, tool outputs carry no
  `on_screen`, and the instructions forbid mentioning the screen.
- **Results are never sent to the gateway and never saved.** Saved chats keep text only. After a
  reload, "the second one" has no list and the assistant asks.

## 3. The two lookups that were missing (Cowork, Dec 27)

- **`stock_list`** `{ status: out | low | in_stock | all, limit }`: every item with that status, with
  exact counts and alert levels.
  - The demo has 6 out of stock. `restock_candidates` lists only the one of them with an alert level,
    and it should stay that way. For a reseller, an item at 0 with no alert level is often a one-off
    that sold, not something to buy again. The tool's description says so.
  - Sorting:
    - `out` by name;
    - `low` by how far below its alert level, as on the dashboard;
    - the others by name.
- **`profit_summary`** `{ period }`: one round instead of three. It uses the same `profitCalculation`
  as `get_figures`, so the profit and warnings match it exactly.
  - **The prior period is the dashboard's** (`previousPeriodRange`):
    - this month against the same days last month;
    - this year against the same days last year;
    - the last 30 days against the 30 before;
    - a range against the same number of days just before it.

    Last month is compared with the same days the month before. I relabelled it: the dashboard's
    label says "last month" there.
  - **Decision for Cowork or Luis.** On the demo for Dec 27:
    - against the same days last month, this month is up $348.60;
    - against all of last month, it's up $303.69, the answer Luis heard on Dec 27 through
      `compare_periods`.

    Both are right and labelled. I chose the dashboard's, so the same question gets the same number
    on both screens. `compare_periods` still compares with all of last month when asked.

## 4. "The second one"

- **`pick_from_list`** `{ position: 1–50 | "last", list: null | kind }` returns the record ID at that
  position in the last list on screen, and the item as it is now.
- **Positions are frozen when the list is drawn.** "The second one" is the row the person saw, even
  after a sale changes the order.
- **Shared by voice and text.** The session remembers the last 6 lists and hands them on, so the
  lists cross from a call to the chat and back.
- **It never guesses. It asks when:**
  - no list has been shown;
  - the position is past the end;
  - the position is past what the screen shows (51st of 70);
  - the item was deleted since;
  - two different lists were shown for the same question. The answer lists both, and the assistant
    asks which list, then passes `list`.
- **After an answer,** the newest list is the one meant.
- **Cost:** one extra round, which is local. I kept a separate tool rather than letting every
  `item_id` take "position 2": one place to check, one rule to test. Revisit if the round's delay
  shows in calls.

## 5. Instructions

- **In the chat** (both the typed chat and the call's delegated model):
  - "Lead with the main point in a sentence or two, then only the detail that matters."
  - "A tool result with on_screen is shown to them as a table or card. Never repeat it row by row:
    give the main point, how many there are and at most the top three. Mention the screen only when a
    tool result in this turn has on_screen."
  - "When they name an item by its place in a list (…), call pick_from_list. Never work it out from
    memory. If it fails, ask which item they mean."
- **In a call:**
  - "Say the main point first, in one or two short sentences. Never read out a whole list or table:
    say how many there are and at most the top three."
  - "Say something is on their screen only when the tool result says on_screen."
  - The delegated model ends with "This is a spoken call: the main point in one or two short
    sentences, never a whole list or table."
- **Removed:**
  - "Mention that the figures are on their screen", which made the call claim the screen whatever was
    on it;
  - "after the call", because drafts will show during the call.

These are Worker changes. They reach the owner test only with a new upload, so they need Luis's go.

## 6. A call's lookup limit (`src/ownerVoice/events.ts`)

**Before:** 12 lookup rounds in a call, whatever its length. A normal 5-minute conversation of about
a question every 20 seconds can reach that, and the call then ends.

**Now:**
- **The budget:**
  - 6 rounds to start, then 1 more every 20 seconds of the call;
  - that makes 21 in 5 minutes, and at most 3 a minute after the start.
- **Past the budget:**
  - the lookup is answered "too many lookups in a short time, try again in a few seconds or type it";
  - the call goes on, and the third refusal ends it.
- **Unchanged:** 4 rounds in a row without a spoken answer end the call (a loop).
- **Why it still caps cost:**
  - A call is charged $0.06 a minute, of which $0.05 is voice. That leaves $0.01 a minute for the
    delegated `gpt-6-luna` rounds.
  - A round is about $0.0005 at a typical size and about $0.0015 at a large one: 20k tokens of
    context, mostly cached, and 1,000 tokens out.
  - So 3 a minute stays within the $0.01. The test checks the worst case over the longest call (15
    minutes): 51 rounds plus 2 refusals, 53 × $0.0015 = about $0.08, against $0.15.
- **To check on the next call:**
  - OpenAI's usage page lists `gpt-6-luna` separately from `gpt-live-1.2`. That `gpt-6-luna` line is
    the delegated rounds' real cost.
  - Luis's 147 s call came to $0.13, about $0.053 a minute with everything included, under the $0.06
    charged.

## 7. Typed text in a live call (question 6)

**Yes, over the existing data channel, with no Worker change.**
- The page sends `response.item.create` with a user message (`input_text`), then `response.create`.
- Both are in the call's allowed client events (§9). Continuity already sends its quote that way, as
  the first half alone.

**What it costs:**
- **The ledger:** nothing extra per message. A call is charged by wall-clock seconds, so typing costs
  the seconds the call stays open: $0.06 a minute, about $0.02 for a 20-second question.
- **OpenAI:**
  - the reply is spoken, at the same audio cost as a spoken question;
  - the typed words add text input tokens. Whether the live model bills those on top of its $0.05 a
    minute is still unconfirmed (contract §12.3).

**What to watch:**
- **No server checks.** The data channel bypasses the gateway, so the page must apply chat's checks
  itself: at most 4,000 characters, no control characters.
- **Text-only replies:** I haven't checked whether a typed question can get a reply in text instead
  of speech. Don't build on it until it's checked.
- **Cost:** a typed question in the chat costs about $0.0005 to $0.001. The same question typed
  during a call costs about $0.02 of call time.

**My recommendation:**
- Allow short typed inserts during a call, such as a SKU, a price or a name that's hard to say.
- Otherwise, typing goes to the chat (the shared conversation and the lists carry over).
- The voice bar can say "Typing? End the call to save your voice minutes."

## 8. Saving spoken turns (question 7): draft, off

**Today:**
- the consent says "StockPilot keeps captions in memory only";
- the contract says a call's captions and quotes are never saved (§9.5, §12.6).

**The change:** saving them in Chat history changes three things, so it needs a new consent version
and the person's agreement:
- what stays on the device;
- what a saved chat can later send to OpenAI;
- whose words are kept: the microphone hears everyone nearby.

**Version:** `2027-01-v4`, cumulative like v3. It covers everything in v3 plus saved calls, and is
required only while `features.savedCalls` is on. It's off and not built: no flag, no code.

**Wording (replaces "StockPilot keeps captions in memory only"):**

> Finished voice turns are saved in this browser with your typed chats, as text: what was heard and
> what StockPilot answered, never the audio. Captions include anything the microphone picked up,
> including other people nearby. Unfinished words and cut-off replies aren't saved. Anyone using this
> browser profile can read them. Delete them in Chat history. When you continue a saved chat, its
> voice turns can go to OpenAI with your next message, like typed ones.

**What would change when it's built:**
- `history.ts` takes turns marked `source: 'voice'`;
- only completed pairs are kept, the same rule as quotes;
- Chat history shows which turns were spoken;
- deleting a chat deletes them.

The Worker's only part: `features.savedCalls` and raising `consent.required` to v4.

## 9. Not changed

- **Every existing tool output is the same:**
  - **`on_screen`:** added only with `screen: true`;
  - **What the new tools add to each request:** 1.8 KB of tool definitions, about 450 tokens. That's
    under $0.0001 a request, and mostly cached.
- **No paid call, no upload, no change to `claude/ask-owner-deploy` or `claude/ask-owner-continuity`.**
