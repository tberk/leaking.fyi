/** Run the same isolated probes as the scheduled task, for this host alone. */
export default defineEventHandler((event) => {
  const tenancy = getTenancy(event)
  if (!tenancy?.host || tenancy.state === 'unknown')
    throw createError({ status: 404 })
  const { host, tenantId } = tenancy
  return runLiveChecks(event, () => {
    const root = useAppConfig().seaRoot
    const probe = createSeaProbe(listSeaHosts(root), root, getRequestURL(event, { xForwardedHost: false }))
    return probe(host, tenantId, listCanaries())
  })
})
