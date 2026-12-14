import { defineEventHandler, getRouterParam } from 'h3'
import { runTask } from '#imports'

/**
 * Runs a Nitro task on request, for suites that must not wait for its
 * schedule. Only builds of those suites carry this route (see `setupApp`'s
 * `nitro.handlers` in them); the app's own builds never do.
 */
export default defineEventHandler(event => runTask(getRouterParam(event, 'name')!))
