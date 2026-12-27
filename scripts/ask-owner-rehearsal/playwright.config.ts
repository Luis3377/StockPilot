// The owner-test rehearsal (run.sh). One iPhone-sized Chromium page, real timers, no retries.
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  testMatch: 'rehearsal.spec.ts',
  timeout: 10 * 60_000,
  expect: { timeout: 15_000 },
  workers: 1,
  retries: 0,
  forbidOnly: true,
  reporter: [['line']],
  outputDir: '../../test-results/ask-owner-rehearsal',
  use: { trace: 'off', baseURL: 'https://ask-owner.test/', actionTimeout: 20_000 },
  projects: [{
    name: 'iphone',
    use: {
      ...devices['iPhone 13'],
      browserName: 'chromium',
      // A fake microphone, and host ICE candidates so the two pages can connect on this machine.
      launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--disable-features=WebRtcHideLocalIpsWithMdns'] },
    },
  }],
});
