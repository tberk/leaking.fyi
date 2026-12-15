import type { PublicTenant, Tenant } from '#tenancy'
import { listFoundedPortRows, toFoundedTenant } from './founded-ports'
import type { Canary } from './leaks'

/**
 * The seeded ports, with their server-only fields: the tenants of the
 * module's `tenants` option. Events and rumours are drawn among these alone.
 */
export function listSeededPorts(): readonly Readonly<Tenant>[] {
  return getTenants() ?? []
}

/**
 * Every port, with its server-only fields: the seeded ports, then the ports
 * founded at the harbour office, which the module does not list, as only its
 * lookup resolver knows them.
 */
export function seaPorts(): readonly Readonly<Tenant>[] {
  return [...listSeededPorts(), ...listFoundedPortRows(useDatabase()).map(toFoundedTenant)]
}

/** The public part of every port, for the sea chart and anything else a visitor may see. */
export function listPorts(): PublicTenant[] {
  return seaPorts().map(port => ({ id: port.id, public: port.public }))
}

/** The canary of every port, which the leak report searches responses for. */
export function listCanaries(): Canary[] {
  return seaPorts().map(port => ({ port: port.id, value: port.canary }))
}
