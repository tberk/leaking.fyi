import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    // End-to-end suites build the app first, which takes a while on a cold runner.
    hookTimeout: 180_000,
  },
})
