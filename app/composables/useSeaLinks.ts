import type { PublicTenant } from '#tenancy'

export function useSeaLinks() {
  const requestUrl = useRequestURL()
  const tenancy = useTenancy()
  const rootDomain = computed(() => rootDomainOf(tenancy.value))
  const homeUrl = computed(() => rootDomain.value ? `${originFor(requestUrl, rootDomain.value)}/` : null)
  return {
    homeUrl,
    chartUrl: computed(() => homeUrl.value ? `${homeUrl.value}#chart` : null),
    // A preview of a proposed name. The office supplies the actual destination.
    proposedHost: (slug: string) => rootDomain.value ? `${slug}.${rootDomain.value}${requestUrl.port ? `:${requestUrl.port}` : ''}` : slug,
  }
}

/** A voyage can outlive a port. Never construct an address from a missing ID. */
export function usePortDirectory(ports: Ref<(PublicTenant & { url: string })[]>) {
  const byId = computed(() => new Map(ports.value.map(port => [port.id, port])))
  return {
    portName: (id: string) => byId.value.get(id)?.public.name ?? '—',
    quayUrl: (id: string) => byId.value.get(id)?.url ?? null,
  }
}
