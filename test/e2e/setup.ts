import { fileURLToPath } from 'node:url'
import { setup } from '@nuxt/test-utils/e2e'
import { beforeAll } from 'vitest'
import type { NuxtConfig } from 'nuxt/schema'
import { clearOfMidnight } from '../midnight'

/** The sea's secret in end-to-end tests. Builds have none of their own. */
export const TEST_SEA_SECRET = 'test-secret-of-the-sea-for-end-to-end-tests'

/**
 * The date every day of an end-to-end server draws its prices, event and
 * rumours from, so a suite that depends on them passes on any date. It is in
 * the past, so it is never the day a suite runs on.
 */
export const TEST_SEED_DAY = '2026-01-01'

/** The longest a suite's tests take, the simulated day's included. */
const SUITE_BUDGET_MS = 3 * 60 * 1000

/**
 * Builds and starts the app for a suite, with `nuxtConfig` merged over the
 * project's. Leak report runs and the database are kept in memory, so a suite
 * never reads the data of another, or of a local server, from `data/`, days
 * have no event unless the suite pins one, and draw from `TEST_SEED_DAY`.
 * The suite's tests start when they can all finish before midnight UTC, or
 * once it has passed, as they share the day's captains and stock.
 */
export async function setupApp(nuxtConfig: NuxtConfig = {}) {
  await setup({
    rootDir: fileURLToPath(new URL('../..', import.meta.url)),
    nuxtConfig: {
      ...nuxtConfig,
      runtimeConfig: {
        database: { path: ':memory:' },
        leakRuns: { dir: ':memory:' },
        seaSecret: TEST_SEA_SECRET,
        // Production builds take Nuxt's secret from NUXT_SEA_SECRET when the
        // server starts, and test servers get theirs from the build instead.
        appSecret: TEST_SEA_SECRET,
        // No event, so a blockade or a storm drawn for the day of the run
        // never moves a fee or turns a voyage away. Suites of events pin one.
        seaEvent: 'none',
        seaSeedDay: TEST_SEED_DAY,
        ...nuxtConfig.runtimeConfig,
      },
    },
  })
  beforeAll(() => clearOfMidnight(SUITE_BUDGET_MS), SUITE_BUDGET_MS + 10_000)
}
