import { defineConfig, devices } from '@playwright/test'

// PLAYWRIGHT_PORT moves the server off 3100 when another app holds it.
const port = Number(process.env.PLAYWRIGHT_PORT ?? 3100)

export default defineConfig({
  testDir: 'e2e',
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    trace: 'on-first-retry',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
  ],
  // Runs the production build, so `pnpm build` comes first.
  webServer: {
    command: 'node .output/server/index.mjs',
    url: `http://localhost:${port}/healthz`,
    env: {
      PORT: String(port),
      // A database that lives as long as the server, and a secret for tests only.
      NUXT_DATABASE_PATH: ':memory:',
      NUXT_SEA_SECRET: 'test-secret-of-the-sea-for-the-browser-tests',
    },
    reuseExistingServer: !process.env.CI,
  },
})

export { port }
