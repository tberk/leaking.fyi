import type { OperatorResponse } from '../../shared/types/operator'
import { FOUNDED_PORTS_LIMIT } from '../../shared/utils/harbour-office'
import { isOperatorHost } from '../../shared/utils/hosts'

/**
 * The operator host's numbers: every port by its public data, and how the
 * lookup resolver's cache is doing on this server, as the module counts it.
 * Public and read-only: the numbers hold no host and no port.
 *
 * The route has no scope, as the operator host is neither the apex nor a
 * port, and a route with no scope is served on every host. The module has no
 * scope for a reserved subdomain, so the route turns other hosts away itself.
 */
export default defineEventHandler((event): OperatorResponse => {
  if (!isOperatorHost(getTenancy(event)))
    throw createError({ status: 404 })
  const stats = getTenantLookupCacheStats()
  if (!stats)
    throw createError({ status: 500, statusText: 'The sea has no lookup resolver' })
  return {
    ports: listPorts(event),
    foundedLimit: FOUNDED_PORTS_LIMIT,
    lookup: toLookupStats(stats),
  }
})
