import { fileURLToPath } from 'node:url'
import { setup } from '@nuxt/test-utils/e2e'
import type { NuxtConfig } from 'nuxt/schema'

/** The sea's secret in end-to-end tests. Builds have none of their own. */
export const TEST_SEA_SECRET = 'test-secret-of-the-sea-for-end-to-end-tests'

/**
 * Builds and starts the app for a suite, with `nuxtConfig` merged over the
 * project's. Leak report runs and the database are kept in memory, so a suite
 * never reads the data of another, or of a local server, from `data/`, and
 * days have no event unless the suite pins one.
 */
export function setupApp(nuxtConfig: NuxtConfig = {}) {
  return setup({
    rootDir: fileURLToPath(new URL('../..', import.meta.url)),
    nuxtConfig: {
      ...nuxtConfig,
      runtimeConfig: {
        database: { path: ':memory:' },
        leakRuns: { dir: ':memory:' },
        seaSecret: TEST_SEA_SECRET,
        // No event, so a blockade or a storm drawn for the day of the run
        // never moves a fee or turns a voyage away. Suites of events pin one.
        seaEvent: 'none',
        ...nuxtConfig.runtimeConfig,
      },
    },
  })
}
