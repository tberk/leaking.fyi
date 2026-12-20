// Only single labels beneath this build's root can name a founded port.
// The static directory, apex and reserved hosts never reach this resolver.
export default defineTenantResolver({
  cache: {},
  resolve({ rootDomain, subdomain }) {
    if (!rootDomain || rootDomain !== useAppConfig().seaRoot || !subdomain)
      return null
    const row = findFoundedPortBySlug(useDatabase(), subdomain)
    if (!row)
      return null

    // Nuxt Tenancy serializes all public fields on every page, including /tides.
    // The uncached directory still publishes the full record.
    const port = foundedTenantAt(row, rootDomain)
    const { flag, ...stable } = port.public
    return { ...port, public: stable, private: { ...port.private, editableFlag: flag } }
  },
})
