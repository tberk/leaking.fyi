/**
 * The leak report of the requesting host, for the ship's log. It requests this
 * app's own pages with `tenantFetch`, which passes on the host the tenant was
 * resolved from, so every check runs as the same port, or as the apex.
 */
export default defineEventHandler((event) => {
  const tenancy = getTenancy(event)
  if (!tenancy?.host)
    throw createError({ status: 404 })

  return checkHost({
    host: tenancy.host,
    port: getTenant(event)?.id ?? null,
    canaries: listCanaries(),
    fetch: path => tenantFetch(event, path),
  })
})
