import { defineConfig, devices } from '@playwright/test'

// PLAYWRIGHT_PORT moves the server off 3100 when another app holds it.
const port = Number(process.env.PLAYWRIGHT_PORT ?? 3100)

// The sea's secret of the test server, for tests that forge what only the
// server can sign, such as an expired docking ticket.
const seaSecret = 'test-secret-of-the-sea-for-the-browser-tests'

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
  // Runs the production build, so `pnpm build` comes first. A server of its
  // own every time: one left running, or started from an older build, is
  // never tested by mistake, and the port must be free.
  webServer: {
    command: 'node .output/server/index.mjs',
    url: `http://localhost:${port}/healthz`,
    env: {
      PORT: String(port),
      // A database and leak runs that live as long as the server, so nothing
      // kept in `data/` by an earlier server is read, and a secret for tests only.
      NUXT_DATABASE_PATH: ':memory:',
      NUXT_LEAK_RUNS_DIR: ':memory:',
      NUXT_SEA_SECRET: seaSecret,
    },
    reuseExistingServer: false,
  },
})

export { port, seaSecret }
