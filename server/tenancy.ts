/**
 * The lookup resolver: finds the ports founded at the harbour office. The
 * module runs it after the `subdomain` resolver, which answers for the seeded
 * ports in `tenants`, so it is asked only about other subdomains of a root
 * domain. Its answers are cached in memory per host; founding a port drops
 * the cached "no port here" of its host with `invalidateTenant()`.
 */
export default defineTenantResolver((_host, _event, { subdomain }) => {
  const row = subdomain ? findFoundedPort(useDatabase(), subdomain) : undefined
  return row ? toFoundedTenant(row) : null
})
