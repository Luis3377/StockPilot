import { defineConfig, devices } from '@playwright/test';

const PORT = 4174;
/** A second build with the AI scanner switched on (its API is mocked in the tests). */
export const SCAN_PORT = 4175;
/** The private beta build (`--mode beta`), with a placeholder feedback-form link. */
export const BETA_PORT = 4176;
export const ASK_TEST_PORT = 4177;
export const BETA_FEEDBACK_URL = 'https://forms.example.com/stockpilot-beta';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}/`,
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1366, height: 900 } } },
    // iPhone-sized viewport with touch, run in Chromium.
    { name: 'mobile', use: { ...devices['iPhone 13'], browserName: 'chromium' } },
  ],
  // --bypass-lock: Vite 8.4+ refuses a second `vite preview` of the same project and mode, and
  // both servers below preview this project in production mode (only their outDir differs).
  // --strictPort still stops a run if a port is genuinely taken.
  webServer: [
    {
      command: `VITE_CHANNEL=beta npx vite build --mode askai --outDir dist-ask-test && npx vite preview --outDir dist-ask-test --port ${ASK_TEST_PORT} --strictPort --bypass-lock`,
      port: ASK_TEST_PORT,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
    {
      command: `npx vite build && npx vite preview --port ${PORT} --strictPort --bypass-lock`,
      port: PORT,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
    {
      command: `npx vite build --mode scantest --outDir dist-scan-test && npx vite preview --outDir dist-scan-test --port ${SCAN_PORT} --strictPort --bypass-lock`,
      port: SCAN_PORT,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
    {
      command: `VITE_FEEDBACK_URL=${BETA_FEEDBACK_URL} npx vite build --mode beta --outDir dist-beta-test && npx vite preview --outDir dist-beta-test --port ${BETA_PORT} --strictPort --bypass-lock`,
      port: BETA_PORT,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
  ],
});
