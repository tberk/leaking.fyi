import { defineEventHandler, getRouterParam } from 'h3'
import { runTask } from '#imports'

/**
 * Runs a Nitro task on request, for suites that must not wait for its
 * schedule. Only Vitest e2e builds carry this route (see `setupApp` in
 * `test/e2e/setup.ts`); the app's own builds never do.
 */
export default defineEventHandler(event => runTask(getRouterParam(event, 'name')!))
