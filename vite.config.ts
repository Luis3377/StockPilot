/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import pkg from './package.json' with { type: 'json' };

// `base: './'` keeps the build portable: it works from any static host or sub-path
// (GitHub Pages, Netlify, Cloudflare Pages…) because routing is hash-based.
export default defineConfig({
  base: './',
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  plugins: [react(), tailwindcss()],
  // Screens are loaded on first visit (React.lazy in src/App.tsx). The entry chunk is the first load:
  // ~870 kB of JS, ~265 kB gzip (Dec 2026; it was 1.3 MB / 369 kB before splitting). The limit warns
  // if it grows past that.
  build: { chunkSizeWarningLimit: 900 },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
});
