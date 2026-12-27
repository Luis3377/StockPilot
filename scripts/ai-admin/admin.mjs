// The owner's controls for the AI gateway (docs/ai/CONTRACT.md §10): see this month's usage, pause
// AI for everyone (which also ends every running voice call), and resume it.
//
// Sign-in is Luis's own Cloudflare Access sign-in, through Cloudflare's `cloudflared` tool: nothing
// secret is stored in the repository or by this script, and it never prints the sign-in token. The
// gateway answers these routes only for an email on its owner list (AI_OWNERS); for anyone else they
// don't exist (404).
//
// Usage (the address is the app's own, where the gateway serves /api/ai):
//   node scripts/ai-admin/admin.mjs usage  --url https://<app address>
//   node scripts/ai-admin/admin.mjs pause  "why"  --url https://<app address>
//   node scripts/ai-admin/admin.mjs resume --url https://<app address>     (asks first; --yes skips)
// Or set STOCKPILOT_AI_URL instead of --url. Add --json to print the gateway's answer as it is.
//
// First use: install cloudflared (Mac: `brew install cloudflared`; Windows: the .msi from
// https://github.com/cloudflare/cloudflared/releases/latest). The script runs
// `cloudflared access login <address>` when it needs a sign-in, which opens the browser.

import { execFile, spawn } from 'node:child_process';
import { createInterface } from 'node:readline/promises';
import { pathToFileURL } from 'node:url';

export class AdminError extends Error {}

const HELP = `Usage:
  node scripts/ai-admin/admin.mjs usage  --url https://<app address>
  node scripts/ai-admin/admin.mjs pause  "why"  --url https://<app address>
  node scripts/ai-admin/admin.mjs resume --url https://<app address> [--yes]
Options: --json prints the gateway's answer as it is. STOCKPILOT_AI_URL can replace --url.`;

const NO_CLOUDFLARED = `This needs Cloudflare's cloudflared tool for your sign-in.
  Mac: brew install cloudflared
  Windows: the .msi from https://github.com/cloudflare/cloudflared/releases/latest
Then run this again.`;

/** The gateway's address: https only, and only its origin (a path is dropped). */
export function gatewayOrigin(value) {
  try {
    const url = new URL(String(value ?? '').trim());
    if (url.protocol !== 'https:' || url.username || url.password) return null;
    return url.origin;
  } catch {
    return null;
  }
}

export function parseArgs(argv, env = {}) {
  const words = [];
  let url = env.STOCKPILOT_AI_URL ?? '';
  let yes = false;
  let json = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--url') url = argv[++i] ?? '';
    else if (a.startsWith('--url=')) url = a.slice(6);
    else if (a === '--yes' || a === '-y') yes = true;
    else if (a === '--json') json = true;
    else if (a === '--help' || a === '-h') return { help: true };
    else if (a.startsWith('-')) return { error: `Unknown option ${a}.` };
    else words.push(a);
  }
  const [command, ...rest] = words;
  if (!['usage', 'pause', 'resume'].includes(command)) return { error: command ? `Unknown command "${command}".` : 'Say usage, pause or resume.' };
  if (command !== 'pause' && rest.length) return { error: `${command} takes no other words.` };
  const origin = gatewayOrigin(url);
  if (!origin) return { error: url ? 'The address must start with https://.' : 'Give the app’s address with --url https://… (or STOCKPILOT_AI_URL).' };
  const reason = rest.join(' ').trim();
  if (reason.length > 200) return { error: 'Keep the reason under 200 characters.' };
  return { command, origin, reason, yes, json };
}

/** Money in micros as dollars: four places below $1, so a small spend isn't shown as $0.00. */
export function usd(micros) {
  const n = Number(micros) || 0;
  return '$' + (n / 1e6).toFixed(Math.abs(n) < 1_000_000 ? 4 : 2);
}

export function duration(seconds) {
  const s = Math.max(0, Math.round(Number(seconds) || 0));
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`;
}

const when = (ms) => (typeof ms === 'number' ? new Date(ms).toISOString().slice(0, 16).replace('T', ' ') + ' UTC' : 'unknown time');

export function formatReport(r) {
  const lines = [];
  lines.push(`StockPilot AI · ${r.month ?? '?'} (UTC)`);
  lines.push(`Setup: ${r.ready ? 'ready' : 'NOT READY'}${r.problems?.length ? ' (' + r.problems.join('; ') + ')' : ''}`);
  if (r.model) lines.push(`Model: ${r.model}`);
  lines.push(r.paused?.paused ? `AI: PAUSED since ${when(r.paused.since)}${r.paused.reason ? ' (' + r.paused.reason + ')' : ''}` : 'AI: on');
  lines.push(r.voiceOff ? 'Voice: OFF, a call’s close couldn’t be confirmed. Check OpenAI’s usage page, then resume.' : 'Voice: on (if voice minutes are set)');
  lines.push(`Voice calls running: ${r.calls ?? 0}`);
  const row = (name, t) => `${name}${usd(t?.spentMicros)} spent, ${usd(t?.reservedMicros)} held, limit ${usd(t?.limitMicros)}`;
  lines.push(row('This month: ', r.total));
  lines.push(row('Today:      ', r.today));
  if (r.overruns?.count) lines.push(`Calls that cost more than reserved this month: ${r.overruns.count} (${usd(r.overruns.excessMicros)} over)`);
  const people = r.people ?? [];
  lines.push(people.length ? 'People this month:' : 'People this month: none yet');
  for (const p of people) {
    lines.push(`  ${p.label}  ${usd(p.spentMicros)}${p.reservedMicros ? ' (+' + usd(p.reservedMicros) + ' held)' : ''}  ${p.requests} requests  ${duration(p.voiceSeconds)} voice`);
  }
  return lines.join('\n');
}

const JWT = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;

/** Cloudflare's cloudflared: the person's Access sign-in for this address. */
export function cloudflaredAccess({ exec = execFile, start = spawn } = {}) {
  return {
    token(origin) {
      return new Promise((resolve, reject) => {
        exec('cloudflared', ['access', 'token', `-app=${origin}`], { timeout: 30_000 }, (error, stdout) => {
          if (error?.code === 'ENOENT') return reject(new AdminError(NO_CLOUDFLARED));
          const token = String(stdout ?? '').trim();
          // Anything but a token (a message, an expired sign-in) means "sign in again".
          resolve(!error && JWT.test(token) ? token : null);
        });
      });
    },
    login(origin) {
      return new Promise((resolve, reject) => {
        const child = start('cloudflared', ['access', 'login', origin], { stdio: 'inherit' });
        child.on('error', (e) => (e.code === 'ENOENT' ? reject(new AdminError(NO_CLOUDFLARED)) : resolve(false)));
        child.on('exit', (code) => resolve(code === 0));
      });
    },
  };
}

async function signedIn(origin, access, fresh) {
  let token = fresh ? null : await access.token(origin);
  if (!token) {
    if (!(await access.login(origin))) throw new AdminError(`Sign-in didn’t finish. Try: cloudflared access login ${origin}`);
    token = await access.token(origin);
    if (!token) throw new AdminError(`No sign-in for ${origin}. Try: cloudflared access login ${origin}`);
  }
  return token;
}

async function gatewayMessage(response) {
  try {
    const body = await response.json();
    return body?.error?.message ? `${body.error.message} (${body.error.code})` : '';
  } catch {
    return '';
  }
}

/** One owner request; signs in again once if Access sends the request to its sign-in page. */
export async function callAdmin({ origin, method, route, body }, { fetch, access }) {
  for (const fresh of [false, true]) {
    const token = await signedIn(origin, access, fresh);
    const headers = { 'cf-access-token': token, Accept: 'application/json' };
    // The gateway refuses a change without the app's own Origin (contract §3).
    if (method !== 'GET') Object.assign(headers, { Origin: origin, 'Content-Type': 'application/json' });
    let response;
    try {
      response = await fetch(`${origin}/api/ai/admin/${route}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), redirect: 'manual' });
    } catch {
      throw new AdminError(`Couldn’t reach ${origin}. Check the address and your connection.`);
    }
    const toSignIn = (response.status >= 300 && response.status < 400) || response.status === 401;
    if (toSignIn && !fresh) continue;
    if (toSignIn) throw new AdminError(`Cloudflare Access didn’t accept the sign-in. Try: cloudflared access login ${origin}`);
    if (response.status === 403) throw new AdminError('Cloudflare Access refused this email for the app. Sign in with the owner’s email.');
    if (response.status === 404) throw new AdminError('Not found: either the gateway isn’t at this address, or the email you signed in with isn’t on its owner list (AI_OWNERS).');
    if (!response.ok) throw new AdminError(`The gateway answered ${response.status}. ${await gatewayMessage(response)}`.trim());
    const text = await response.text();
    try {
      return JSON.parse(text);
    } catch {
      throw new AdminError('The gateway’s answer wasn’t JSON: is this the right address?');
    }
  }
}

async function askOnStdin(question) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return await rl.question(question);
  } finally {
    rl.close();
  }
}

/** Runs one command; returns the exit code. Never prints the sign-in token. */
export async function run(argv, deps = {}) {
  const { env = process.env, fetch = globalThis.fetch, access = cloudflaredAccess(), ask = askOnStdin, out = console.log, err = console.error } = deps;
  const args = parseArgs(argv, env);
  if (args.help) {
    out(HELP);
    return 0;
  }
  if (args.error) {
    err(args.error + '\n' + HELP);
    return 2;
  }
  const { command, origin, reason, yes, json } = args;
  try {
    if (command === 'resume' && !yes) {
      const answer = await ask(`Resume turns paid AI back on for everyone on the AI list at ${origin}, within the caps. Type yes to resume: `);
      if (String(answer).trim().toLowerCase() !== 'yes') {
        out('Not resumed.');
        return 1;
      }
    }
    const call = { usage: { method: 'GET', route: 'usage' }, pause: { method: 'POST', route: 'pause', body: { reason } }, resume: { method: 'POST', route: 'resume' } }[command];
    const answer = await callAdmin({ origin, ...call }, { fetch, access });
    if (json) out(JSON.stringify(answer, null, 2));
    else if (command === 'usage') out(formatReport(answer));
    else if (command === 'pause') out(`AI paused for everyone${answer.reason ? ' (' + answer.reason + ')' : ''}. Voice calls ended: ${answer.callsClosed ?? 0}.`);
    else out(`AI resumed.${answer.voiceOff ? ' Voice is still off.' : ''} Check the usage with: node scripts/ai-admin/admin.mjs usage --url ${origin}`);
    return 0;
  } catch (e) {
    if (e instanceof AdminError) {
      err(e.message);
      return 1;
    }
    throw e;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await run(process.argv.slice(2));
}
