import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: '.', testMatch: 'owner.spec.ts',
  use: { baseURL: 'http://127.0.0.1:4187/' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['iPhone 13'], browserName: 'chromium' } },
  ],
  webServer: {
    command: 'npx vite preview --outDir ../dist-voice-owner --host 127.0.0.1 --port 4187 --strictPort',
    url: 'http://127.0.0.1:4187/',
  },
});
