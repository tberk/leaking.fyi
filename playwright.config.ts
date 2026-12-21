import { defineConfig, devices } from '@playwright/test'

// PLAYWRIGHT_PORT moves the server off 3100 when another app holds it.
const port = Number(process.env.PLAYWRIGHT_PORT ?? 3100)

// The sea's secret of the test server, for tests that forge what only the
// server can sign, such as an expired docking ticket.
const seaSecret = 'test-secret-of-the-sea-for-the-browser-tests'

// Every day of the test server has the same event, so the tests do not depend
// on the day they run: a blockade of a port no other test sails to.
const seaEvent = 'blockade:foamwell'

// Every day draws its prices and rumours from this date, so a test that
// depends on them, such as which tavern tells of which port, passes on any
// date. Days still turn at midnight UTC.
const seaSeedDay = '2026-01-01'

export default defineConfig({
  testDir: 'e2e',
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    trace: 'on-first-retry',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
  ],
  // Runs the localhost build prepared by `pnpm test:e2e`. A server of its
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
      NUXT_JOBS_ENABLE_FILE: 'disabled',
      NUXT_LEAK_RUNS_DIR: ':memory:',
      NUXT_SEA_SECRET: seaSecret,
      NUXT_SEA_EVENT: seaEvent,
      NUXT_SEA_SEED_DAY: seaSeedDay,
    },
    reuseExistingServer: false,
  },
})

export { port, seaEvent, seaSecret, seaSeedDay }
