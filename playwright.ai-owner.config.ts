// Browser checks of the owner-only AI test build (npm run build:ai-owner): the same build, served
// the way its Worker serves it (app and API on one address). Every /v1/* request is answered by a
// mock in the test: nothing reaches a real AI service or costs anything.
//
//   npx playwright test -c playwright.ai-owner.config.ts --trace off

import { defineConfig, devices } from '@playwright/test';

export const AI_OWNER_PORT = 4177;

export default defineConfig({
  testDir: './e2e-ai-owner',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
  use: { baseURL: `http://localhost:${AI_OWNER_PORT}/`, trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1366, height: 900 } } },
    { name: 'mobile', use: { ...devices['iPhone 13'], browserName: 'chromium' } },
  ],
  webServer: {
    // The real owner build (refused unless it talks only to its own address), in its own folder.
    command: `npx vite build --mode aiowner --outDir dist-ai-owner-test && npx vite preview --outDir dist-ai-owner-test --port ${AI_OWNER_PORT} --strictPort --bypass-lock`,
    port: AI_OWNER_PORT,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
