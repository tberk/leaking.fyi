/**
 * What each app in examples/shared-cache serves when these hosts request `/`
 * in this order. test/e2e/shared-cache.test.ts builds both apps and checks it.
 */
export const CACHE_LEAK = [
  { name: 'Coral', host: 'coral.localhost', own: 'coral', without: 'coral' },
  { name: 'Gull', host: 'gull.localhost', own: 'gull', without: 'coral' },
  { name: 'Root domain', host: 'localhost', own: 'apex', without: 'coral' },
]
