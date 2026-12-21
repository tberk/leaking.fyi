import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createTest, setup } from '@nuxt/test-utils/e2e'
import { beforeAll, inject, vi } from 'vitest'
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
const SUITE_BUDGET_MS = 60 * 1000

const rootDir = fileURLToPath(new URL('../..', import.meta.url))
const sharedTestBuild: NuxtConfig = {
  // Server integration tests never execute client bundles; skip minification.
  vite: { build: { minify: false } },
  hooks: {
    // Disable cron timers in test servers while keeping manual runTask() active.
    'nitro:config'(config) {
      config.scheduledTasks = {}
    },
  },
}
const builds = {
  standard: {
    ...sharedTestBuild,
    // Simulate an otherwise valid founding whose host the directory reserves.
    tenancy: { reservedSubdomains: ['wrenworth'] },
    nitro: {
      handlers: [
        { route: '/__test/tasks/:name', handler: fileURLToPath(new URL('fixtures/run-task.ts', import.meta.url)) },
        { route: '/__test/lookup/:action', handler: fileURLToPath(new URL('fixtures/hold-lookup.ts', import.meta.url)) },
        { route: '/__test/probe/:action', handler: fileURLToPath(new URL('fixtures/hold-probe.ts', import.meta.url)) },
        { route: '/__test/expire-tides', handler: fileURLToPath(new URL('fixtures/expire-tides.ts', import.meta.url)) },
      ],
    },
  },
  local: sharedTestBuild,
} satisfies Record<string, NuxtConfig>

type AppOptions = {
  build?: keyof typeof builds
  runtimeConfig?: {
    database?: { path: string, requirePrepared?: boolean }
    jobsEnableFile?: string
    leakRuns?: { dir: string }
    seaSecret?: string
    seaEvent?: string
    seaSeedDay?: string
    harbourOfficeClosed?: boolean
  }
}

async function ensureBuild(buildDir: string, build: keyof typeof builds) {
  const ready = join(buildDir, 'ready')
  const failed = join(buildDir, 'failed')
  // Only the worker that creates the directory builds. Pre-creating it also
  // leaves cleanup to global teardown, after the last server has stopped.
  if (mkdirSync(buildDir, { recursive: true })) {
    vi.stubEnv('SEA_LOCAL', build === 'local' ? '1' : '0')
    const fixture = createTest({ rootDir, buildDir, nuxtConfig: builds[build], server: false, build: true })
    try {
      await fixture.setup()
      writeFileSync(ready, '')
    }
    catch (error) {
      writeFileSync(failed, '')
      throw error
    }
    finally {
      vi.unstubAllEnvs()
      await fixture.afterAll()
    }
  }
  else {
    await vi.waitUntil(() => {
      if (existsSync(failed))
        throw new Error(`Nuxt build failed in another worker: ${buildDir}`)
      return existsSync(ready)
    }, { timeout: 170_000, interval: 100 })
  }
}

/** Share compiled code only. Each suite gets its own process, port and storage. */
export async function setupApp({ build = 'standard', runtimeConfig = {} }: AppOptions = {}) {
  const buildDir = join(inject('nuxtBuilds'), build)
  beforeAll(() => ensureBuild(buildDir, build))
  await setup({
    rootDir,
    buildDir,
    build: false,
    env: {
      NUXT_DATABASE_PATH: runtimeConfig.database?.path ?? ':memory:',
      NUXT_DATABASE_REQUIRE_PREPARED: String(runtimeConfig.database?.requirePrepared ?? false),
      NUXT_JOBS_ENABLE_FILE: runtimeConfig.jobsEnableFile ?? '',
      NUXT_LEAK_RUNS_DIR: runtimeConfig.leakRuns?.dir ?? ':memory:',
      NUXT_SEA_SECRET: runtimeConfig.seaSecret ?? TEST_SEA_SECRET,
      NUXT_APP_SECRET: TEST_SEA_SECRET,
      NUXT_SEA_EVENT: runtimeConfig.seaEvent ?? 'none',
      NUXT_SEA_SEED_DAY: runtimeConfig.seaSeedDay ?? TEST_SEED_DAY,
      NUXT_HARBOUR_OFFICE_CLOSED: String(runtimeConfig.harbourOfficeClosed ?? false),
    },
  })
  beforeAll(() => clearOfMidnight(SUITE_BUDGET_MS), SUITE_BUDGET_MS + 10_000)
}
