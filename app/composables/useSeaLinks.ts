import type { PublicTenant } from '#tenancy'

/**
 * Links between the hosts of the sea. Ports live on hosts of their own, or
 * below a prefix of the root domain in the bay, so a link to one is a plain
 * link to another origin or below another prefix, not a route of this place:
 * `<NuxtLink>` would put this place's own prefix in front of it.
 */
export function useSeaLinks() {
  const requestUrl = useRequestURL()
  const tenancy = useTenancy()
  const router = useRouter()
  const rootDomain = computed(() => rootDomainOf(tenancy.value))

  return {
    /**
     * A page of this place, for a link that loads it from the server: an
     * `external` link takes `to` as it is, so in the bay it would leave the
     * prefix behind, and the router's own URL keeps it.
     */
    pageUrl: (path: string) => router.resolve(path).href,
    /** The sea chart on the apex, or `null` when the host is under no root domain. */
    chartUrl: computed(() => rootDomain.value ? `${originFor(requestUrl, rootDomain.value)}/` : null),
    /**
     * The quay of a port, at the place `portPlace` names: the root of its
     * host, or its prefix in the bay, without a trailing slash, as its
     * canonical URL and sitemap name it.
     */
    portUrl: (port: PublicTenant) => rootDomain.value ? canonicalUrl(`${portBase(requestUrl, port.public.slug, rootDomain.value)}/`) : null,
    /** Where a port is, as people read it: its host with the port the request was made on, and its prefix in the bay. */
    portAddress: (slug: string) => {
      if (!rootDomain.value)
        return slug
      const url = new URL(portBase(requestUrl, slug, rootDomain.value))
      return url.host + url.pathname.replace(/\/$/, '')
    },
  }
}

/** A voyage can outlive a port. Never construct an address from a missing ID. */
export function usePortDirectory(ports: Ref<PublicTenant[]>) {
  const { portUrl } = useSeaLinks()
  const byId = computed(() => new Map(ports.value.map(port => [port.id, port])))
  return {
    portName: (id: string) => byId.value.get(id)?.public.name ?? '—',
    quayUrl: (id: string) => {
      const port = byId.value.get(id)
      return port ? portUrl(port) : null
    },
  }
}
