// First-load timing on throttled phone profiles: how long until the first screen's heading shows,
// for a new visitor (nothing cached). Run after a build: npx vite build && node scripts/perf/first-load.mjs
// It serves dist/ on port 4190 and uses the preinstalled Chromium. Numbers go in QA_RESULTS.md.
import { chromium, devices } from '@playwright/test';
import { spawn } from 'node:child_process';
const srv = spawn('npx', ['vite', 'preview', '--port', '4190', '--strictPort', '--bypass-lock'], { cwd: process.cwd(), detached: true, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 2500));
const browser = await chromium.launch();
const profiles = {
  'fast 4G, 4x slower CPU': { down: 9e6 / 8, up: 1.5e6 / 8, latency: 60, cpu: 4 },
  'slow 3G, 6x slower CPU': { down: 400e3 / 8, up: 400e3 / 8, latency: 400, cpu: 6 },
};
for (const [name, p] of Object.entries(profiles)) {
  const results = [];
  for (let run = 0; run < 3; run++) {
    const { defaultBrowserType: _ignored, ...iphone } = devices['iPhone 13'];
    const ctx = await browser.newContext(iphone);
    const page = await ctx.newPage();
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', { offline: false, downloadThroughput: p.down, uploadThroughput: p.up, latency: p.latency });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: p.cpu });
    const t0 = Date.now();
    await page.goto('http://localhost:4190/');
    await page.getByRole('heading', { level: 1 }).first().waitFor();
    const firstScreen = Date.now() - t0;
    const transferred = await page.evaluate(() => performance.getEntriesByType('resource').concat(performance.getEntriesByType('navigation')).reduce((s, e) => s + (e.transferSize || 0), 0));
    results.push({ firstScreen, kB: Math.round(transferred / 1024) });
    await ctx.close();
  }
  const ms = results.map((r) => r.firstScreen).sort((a, b) => a - b);
  console.log(`${name}: first screen ${ms.join(' / ')} ms (median ${ms[1]}), transferred ~${results[0].kB} kB`);
}
await browser.close();
process.kill(-srv.pid);
