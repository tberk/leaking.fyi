import type { PublicTenant } from '#tenancy'
import { seededPorts } from '../data/sea'

/**
 * The public part of every port, for the sea chart. The module resolves one
 * tenant per request and has no list of them, so this reads the seed that
 * `nuxt.config.ts` passes to the `tenants` option.
 */
export function listPorts(): PublicTenant[] {
  return seededPorts.map(port => ({ id: port.id, public: port.public }))
}
