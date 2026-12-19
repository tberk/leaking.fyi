import type { H3Event } from 'h3'
import type { Tenant } from '#tenancy'
import { findFoundedPort, foundedTenantAt, listFoundedPortRows } from './founded-ports'
import type { Canary } from './leaks'

/**
 * The seeded ports, with their server-only fields: the tenants of the
 * module's `tenants` option. Events and rumours are drawn among these alone.
 */
export function listSeededPorts(): readonly Readonly<Tenant>[] {
  return getTenants() ?? []
}

/** Resolve one current destination from a voyage ID without scanning the whole chart. */
export function voyageDestination(id: string, rootDomain: string) {
  const seed = listSeededPorts().find(port => port.id === id)
  if (seed)
    return seed
  const row = findFoundedPort(useDatabase(), id)
  return row ? foundedTenantAt(row, rootDomain) : null
}

/**
 * Every port, with its server-only fields: the seeded ports, then the ports
 * founded at the harbour office, which the module does not list, as only its
 * lookup resolver knows them.
 */
export function seaPorts(): readonly Readonly<Tenant>[] {
  const { seaRoot } = useAppConfig()
  const founded = listFoundedPortRows(useDatabase()).map(row => foundedTenantAt(row, seaRoot))
  return [...listSeededPorts(), ...founded]
}

/** The public part of every port, for the sea chart and anything else a visitor may see. */
export function listPorts(event: H3Event) {
  return seaPorts().flatMap((port) => {
    const url = getTenantUrl(port, { event })
    return url ? [{ id: port.id, public: port.public, url }] : []
  })
}

/** The canary of every port, which the leak report searches responses for. */
export function listCanaries(): Canary[] {
  return seaPorts().map(port => ({ port: port.id, value: port.private.canary }))
}
