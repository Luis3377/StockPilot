# StockPilot AI: read-only account check, handoff for Claude Cowork

_Written 2026-12-25 by Claude Code. For Claude Cowork, working in Luis's browser, and for Luis.
**Read-only:** look and report. Change nothing, create nothing, reveal no credential._

> **Done 2026-12-26** (Cowork, 12:07–12:35 PM Central, read-only, nothing revealed or changed).
> Findings, without secrets:
> - **Anthropic:** workspaces "Default" and "StockPilot Scanner Beta". **No active key**: the only
>   one (the live scanner's) expired on 2026-12-10. Spend limits: "StockPilot Scanner Beta" $10 a
>   month; the organization's far higher. No usage alerts. About $10 of prepaid credit,
>   auto-reload off. November's usage $0.02 (Sonnet 5.5), December's $0.00. Retention 30 days.
> - **Cloudflare:** only `stockpilot-scanner` and `stockpilot-beta`; no `stockpilot-ai-owner-test`.
>   The scanner's variables match `worker/wrangler.toml` (`SCANNER_ENABLED=true`); secret names
>   `ANTHROPIC_API_KEY`, `CODE_PEPPER`, `ADMIN_TOKEN` present; `workers.dev` address only; 2
>   requests and 0 errors in 30 days; `UsageLedger` present; Workers Free. Two-factor sign-in off.
>
> What changed because of it: `docs/AI_OWNER_TEST.md` §2–3 (key in "StockPilot Scanner Beta",
> ~90-day expiry recorded in `PROJECT_STATUS.md`, "ready" doesn't prove the key works, one test
> scan), a plain message when the AI account can't pay (`docs/AI_AUDIT.md` §3), and decision 7 in
> `PROJECT_STATUS.md`.

## Goal

Before Luis decides whether to set up the owner-only AI test (`docs/AI_OWNER_TEST.md`), find out
what already exists in his **Anthropic Console** and **Cloudflare** accounts: API keys (by name
and status only), spending limits, credit balance and usage, and the Workers that exist. The
answers go back to a Claude Code session, which turns them into the setup steps.

## Who does what

| Tag | Meaning |
| --- | --- |
| **[COWORK]** | You look in the browser, with Luis signed in |
| **[LUIS-AUTH]** | Luis signs in or completes a verification himself |
| **[STOP]** | Stop and report to Luis; don't work around it |

## Hard rules (never cross these)

- **Never reveal a credential.** Don't open "show", "reveal", "copy" or "roll" on any API key,
  token or secret. Don't take a screenshot or copy text that contains a key, a token, an account
  ID, a card number or an email address. In the report, name keys by their label and the last 4
  characters at most, if the Console shows them that way already.
- **Change nothing.** Don't create, edit, disable, delete or rotate keys, workspaces, limits,
  Workers, variables, secrets, routes or billing settings. Don't buy credit or turn on auto-reload.
  Don't accept new terms. If a page needs a change to show something, **[STOP]**.
- **Don't run anything** that calls the AI (no Workbench or console "try it" requests: they bill).
- **The live scanner Worker `stockpilot-scanner` stays exactly as it is.** Look only.
- **Don't open** the private beta's Access or Pages settings: they're done and not part of this.
- If something looks wrong or unexpected (an unknown key in use, charges Luis doesn't recognise,
  a public Worker with AI on), **[STOP]** and tell Luis. Don't fix it.

## Part A: Anthropic Console (console.anthropic.com or platform.claude.com)

1. **[LUIS-AUTH]** Luis signs in. Note which organization is selected (by its name as shown;
   don't copy an ID).
2. **[COWORK] Workspaces:** list each workspace by name. Is there one meant for StockPilot?
3. **[COWORK] API keys** (Settings → API keys): for each key, its **name**, **workspace**,
   **status** (active or disabled), **created** date and **last used** date, if shown. Is there a
   key that looks like the live scanner Worker's? Is any key unused for months, or used recently
   when nothing should be using it?
4. **[COWORK] Spending controls:** is there a monthly **spend limit** for the organization or for
   any workspace? Its amount. Any usage alerts or notification emails set up (say "yes, to Luis's
   address" without copying the address).
5. **[COWORK] Billing:** credit balance (rounded to the dollar), whether **auto-reload** is on or
   off (and its amount if on), and the usage tier if shown. Don't open payment methods.
6. **[COWORK] Usage and cost:** total cost for December 2026 and November 2026, and which
   models were used, if the page breaks it down. Any spike?
7. **[COWORK] Data retention:** if the organization settings show a data retention setting (for
   example zero data retention), what it says. Don't change it.

## Part B: Cloudflare (dash.cloudflare.com)

1. **[LUIS-AUTH]** Luis signs in. Use the account that holds `stockpilot-beta` and the scanner.
2. **[COWORK] Workers & Pages → overview:** list every Worker and Pages project by name. Expected:
   `stockpilot-scanner` (Worker) and `stockpilot-beta` (Pages). Is there already a
   `stockpilot-ai-owner-test`? (There shouldn't be.)
3. **[COWORK] `stockpilot-scanner` → Settings → Variables and Secrets:**
   - **Variables** (plain text, safe to read): the values of `SCANNER_ENABLED`, `SCAN_MODEL`,
     `SCAN_EFFORT`, `MONTHLY_BUDGET_USD`, `DAILY_SCANS_PER_CODE`, `DAILY_SCANS_GLOBAL`,
     `SCANS_PER_MINUTE_PER_CODE`, `ALLOWED_ORIGINS`.
   - **Secrets:** only **which names exist** (expected `ANTHROPIC_API_KEY`, `CODE_PEPPER`,
     `ADMIN_TOKEN`). Cloudflare never shows secret values; don't try.
4. **[COWORK] `stockpilot-scanner` → Domains & Routes:** its address(es). Is it on
   `workers.dev` only, or on a custom domain?
5. **[COWORK] `stockpilot-scanner` → Metrics** (last 30 days): requests, errors, and whether any
   "exceeded CPU" errors appear. **Logs/Observability:** is it on?
6. **[COWORK] Durable Objects:** does `UsageLedger` appear for `stockpilot-scanner`? Its storage
   size if shown.
7. **[COWORK] Plan:** Workers Free or Workers Paid ($5)? (Account → Billing → Subscriptions, or the
   Workers overview. Don't open payment methods.)
8. **[COWORK] Security:** is two-factor sign-in on for the Cloudflare account? (It was off on
   2026-12-24; recommended on.) Report only; Luis turns it on himself if he wants.

## Report back (copy this, fill it in, no secrets)

```
Anthropic Console
- Organization (name only):
- Workspaces:
- API keys (name · workspace · active/disabled · created · last used):
- Spend limit(s):              Usage alerts: yes/no
- Credit balance (≈ $):        Auto-reload: on/off (amount)       Tier:
- Cost Dec 2026 / Nov 2026:    Models used:
- Data retention setting:
- Anything unexpected:

Cloudflare
- Workers / Pages projects:
- stockpilot-ai-owner-test exists: yes/no
- stockpilot-scanner variables: SCANNER_ENABLED=  SCAN_MODEL=  SCAN_EFFORT=  MONTHLY_BUDGET_USD=
  DAILY_SCANS_PER_CODE=  DAILY_SCANS_GLOBAL=  SCANS_PER_MINUTE_PER_CODE=  ALLOWED_ORIGINS=
- stockpilot-scanner secret names present:
- Address(es):
- Last 30 days: requests=  errors=  exceeded-CPU errors: yes/no    Observability: on/off
- UsageLedger Durable Object present: yes/no (size)
- Plan: Free/Paid       Two-factor sign-in: on/off
- Anything unexpected:
```

## What happens next (not part of this handoff)

Claude Code uses the report to confirm the owner-test setup steps. Luis then decides, separately:
a new API key just for the owner test (created and stored by Luis himself, straight into the
Worker's secret), a spend limit, the deploy, and turning AI on. Each of those needs his explicit
"go". Whether to switch the live scanner off for the beta period (`SCANNER_ENABLED=false`) is also
his call (`PROJECT_STATUS.md`, decision 7).
