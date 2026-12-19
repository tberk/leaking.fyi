// Only single labels beneath this build's root can name a founded port.
// The static directory, apex and reserved hosts never reach this resolver.
export default defineTenantResolver({
  cache: {},
  resolve({ rootDomain, subdomain }) {
    if (!rootDomain || rootDomain !== useAppConfig().seaRoot || !subdomain)
      return null
    const row = findFoundedPortBySlug(useDatabase(), subdomain)
    return row ? foundedTenantAt(row, rootDomain) : null
  },
})
