import type { OperatorResponse } from '../../shared/types/operator'
import { FOUNDED_PORTS_LIMIT } from '../../shared/utils/harbour-office'
import { isOperatorHost } from '../../shared/utils/hosts'

/**
 * The operator host's numbers: every port by its public data, and how the
 * lookup resolver's cache is doing on this server. Public and read-only.
 *
 * The route has no scope, as the operator host is neither the apex nor a
 * port, and a route with no scope is served on every host. The module has no
 * scope for a reserved subdomain, so the route turns other hosts away itself.
 */
export default defineEventHandler((event): OperatorResponse => {
  if (!isOperatorHost(getTenancy(event)))
    throw createError({ status: 404 })
  return {
    ports: listPorts(),
    foundedLimit: FOUNDED_PORTS_LIMIT,
    lookup: lookupCounter.read(),
  }
})
