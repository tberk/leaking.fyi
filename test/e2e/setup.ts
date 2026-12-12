import { fileURLToPath } from 'node:url'
import { setup } from '@nuxt/test-utils/e2e'
import type { NuxtConfig } from 'nuxt/schema'

/**
 * Builds and starts the app for a suite, with `nuxtConfig` merged over the
 * project's.
 */
export function setupApp(nuxtConfig: NuxtConfig = {}) {
  return setup({
    rootDir: fileURLToPath(new URL('../..', import.meta.url)),
    nuxtConfig,
  })
}
