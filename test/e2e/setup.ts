import { fileURLToPath } from 'node:url'
import { setup } from '@nuxt/test-utils/e2e'
import type { NuxtConfig } from 'nuxt/schema'

/**
 * Builds and starts the app for a suite, with `nuxtConfig` merged over the
 * project's. Leak report runs are kept in memory, so a suite never reads the
 * runs of another, or of a local server, from `data/`.
 */
export function setupApp(nuxtConfig: Omit<NuxtConfig, 'nitro'> = {}) {
  return setup({
    rootDir: fileURLToPath(new URL('../..', import.meta.url)),
    nuxtConfig: {
      ...nuxtConfig,
      nitro: { storage: { leaks: { driver: 'memory' } } },
    },
  })
}
