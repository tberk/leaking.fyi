import { defineConfig } from 'vitest/config'

export default defineConfig({
  // Nitro writes package.json files that would trigger another watch run.
  server: { watch: { ignored: ['**/.nuxt/test/**'] } },
  test: {
    include: ['test/**/*.test.ts'],
    globalSetup: ['./test/global-setup.ts'],
    // End-to-end suites build the app first, which takes a while on a cold runner.
    hookTimeout: 180_000,
    // Sea-wide leak sweeps across all hosts can exceed Vitest's 5s default under parallel e2e load.
    testTimeout: 15_000,
  },
})
