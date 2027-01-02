import { existsSync } from 'node:fs'
import { defineConfig } from '@playwright/test'

// Claude Code's cloud machines come with a browser; everywhere else Playwright uses the one it installed
const PROVIDED = '/opt/pw-browsers/chromium'
const PORT = 5299

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 90_000,
  workers: 2, // each one runs a synth in real time
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 1280, height: 720 },
    trace: 'retain-on-failure',
    launchOptions: {
      args: ['--autoplay-policy=no-user-gesture-required'],
      ...(existsSync(PROVIDED) && { executablePath: PROVIDED }),
    },
  },
  // The same code and bundling as the real site, plus the hook the tests use to look inside
  webServer: {
    command: `npx vite build --mode e2e --outDir dist-e2e --logLevel warn && npx vite preview --outDir dist-e2e --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    timeout: 120_000,
  },
})
