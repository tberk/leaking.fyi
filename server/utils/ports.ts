import type { PublicTenant } from '#tenancy'
import { seededPorts } from '../data/sea'
import type { Canary } from './leaks'

/**
 * The public part of every port, for the sea chart. The module resolves one
 * tenant per request and has no list of them, so this reads the seed that
 * `nuxt.config.ts` passes to the `tenants` option.
 */
export function listPorts(): PublicTenant[] {
  return seededPorts.map(port => ({ id: port.id, public: port.public }))
}

/** The canary of every port, which the leak report searches responses for. */
export function listCanaries(): Canary[] {
  return seededPorts.map(port => ({ port: port.id, value: port.canary }))
}
