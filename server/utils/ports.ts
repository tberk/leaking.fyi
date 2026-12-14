import type { PublicTenant, Tenant } from '#tenancy'
import type { Canary } from './leaks'

/** Every port, with its server-only fields: the tenants of the module's `tenants` option. */
function seaPorts(): readonly Readonly<Tenant>[] {
  return getTenants() ?? []
}

/** The public part of every port, for the sea chart and anything else a visitor may see. */
export function listPorts(): PublicTenant[] {
  return seaPorts().map(port => ({ id: port.id, public: port.public }))
}

/** The canary of every port, which the leak report searches responses for. */
export function listCanaries(): Canary[] {
  return seaPorts().map(port => ({ port: port.id, value: port.canary }))
}
