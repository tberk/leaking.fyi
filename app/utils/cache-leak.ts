/**
 * What each app in examples/shared-cache serves when these hosts request `/`
 * in this order. test/e2e/shared-cache.test.ts builds both apps and checks it.
 */
export const CACHE_LEAK = [
  { name: 'Saltwick', host: 'saltwick.localhost', own: 'saltwick', without: 'saltwick' },
  { name: 'Gullhaven', host: 'gullhaven.localhost', own: 'gullhaven', without: 'saltwick' },
  { name: 'Root domain', host: 'localhost', own: 'apex', without: 'saltwick' },
]
