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
  return checkHost({
    host: tenancy.host,
    port: getTenant(event)?.id ?? null,
    canaries: listCanaries(),
    fetch: (path, init) => tenantFetch(event, path, { ...init, forwardHeaders: false }),
    fetchAs: fetchAsHost,
    otherHosts: rootDomain
      ? listSeaHosts(rootDomain).map(other => other.host).filter(other => other !== tenancy.host)
      : [],
  })
})
