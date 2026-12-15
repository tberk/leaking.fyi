/**
 * Links between the hosts of the sea. Ports live on hosts of their own, so a
 * link to one is a plain link to another origin, not a route of this host.
 */
export function useSeaLinks() {
  const requestUrl = useRequestURL()
  const tenancy = useTenancy()
  const rootDomain = computed(() => rootDomainOf(tenancy.value))

  return {
    /** The sea chart on the apex, or `null` when the host is under no root domain. */
    chartUrl: computed(() => rootDomain.value ? `${originFor(requestUrl, rootDomain.value)}/` : null),
    /** The quay of a port, on the host `portHost` names. */
    portUrl: (id: string) => rootDomain.value ? `${portOrigin(requestUrl, id, rootDomain.value)}/` : null,
  }
}
