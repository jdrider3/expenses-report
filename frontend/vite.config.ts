import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// The end-to-end run points the preview server at its own backend (e2e/).
const api = process.env.API_URL ?? 'http://127.0.0.1:8080'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Never inline assets as data: URIs: the site's Content-Security-Policy (deploy/Caddyfile) only allows font files it serves.
  build: { assetsInlineLimit: 0 },
  // strictPort: the API only accepts this origin.
  server: { port: 5173, strictPort: true, proxy: { '/api': api } },
  // The production build served locally (task deploy): same port the API's origin check allows, same /api proxy.
  preview: { port: 4173, strictPort: true, proxy: { '/api': api } },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
    setupFiles: ['./src/test/setup.ts'],
    restoreMocks: true,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      // Entry point and type declarations have no logic of their own; test helpers are not product code.
      exclude: ['src/**/*.test.{ts,tsx}', 'src/test/**', 'src/main.tsx', 'src/vite-env.d.ts'],
      reporter: ['text-summary', 'text', 'lcov'],
      thresholds: { lines: 80, statements: 80, functions: 80, branches: 80 },
    },
  },
})
