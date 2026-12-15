import { ROOT_DOMAIN } from '../../data/sea'

/**
 * The leak report of the requesting host, for the ship's log. It requests this
 * app's own pages with `tenantFetch`, which passes on the host the tenant was
 * resolved from, so every check runs as the same port, or as the apex. The
 * visitor's cookies are not passed on: the checks sign on a captain of their
 * own, and must never act as the visitor's.
 */
export default defineEventHandler((event) => {
  const tenancy = getTenancy(event)
  if (!tenancy?.host)
    throw createError({ status: 404 })

  const rootDomain = rootDomainOf(tenancy)
  const port = getTenant(event)?.id ?? null
  return checkHost({
    host: tenancy.host,
    port,
    canaries: listCanaries(),
    fetch: (path, init) => tenantFetch(event, path, { ...init, forwardHeaders: false }),
    fetchAs: fetchAsHost,
    otherHosts: rootDomain ? otherSeaHosts(listSeaHosts(rootDomain), tenancy.host, cryptoRandomIndex, portAliasHosts(rootDomain)) : [],
    site: leakSiteOf({ host: tenancy.host, port }, rootDomain ?? ROOT_DOMAIN, listSeededPorts()[0]!.id),
  })
})
