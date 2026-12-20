<script setup lang="ts">
definePageMeta({ tenancy: 'apex' })

useSeoMeta({
  title: 'How it works',
  description: 'See how Nuxt Tenancy selects a port, scopes routes and separates cached Tide Reports in one Nuxt app.',
})

const { seaRoot } = useAppConfig()
const requestUrl = useRequestURL()
const subdomain = (label: string) => originFor(requestUrl, `${label}.${seaRoot}`)
const alias = seaRoot === SEA_ROOT_DOMAIN ? subdomain('farisle') : null

// Use the directory's primary addresses. Only the reserved host and alias bypass it.
const { data: ports, error } = await useFetch('/api/ports', {
  transform: ports => ports.filter(port => !port.public.founded),
  default: () => [],
})
const { quayUrl } = usePortDirectory(ports)
function portPage(id: string, path: '/tides' | '/market') {
  const quay = quayUrl(id)
  return quay ? new URL(path, quay).href : null
}
</script>

<template>
  <UContainer class="max-w-5xl py-8 sm:py-12">
    <p class="text-sm font-medium text-sky-700 dark:text-primary">
      Nuxt Tenancy · One-minute tour
    </p>
    <h1 class="mt-2 text-3xl font-bold text-highlighted sm:text-4xl">
      How it works
    </h1>
    <p class="mt-3 max-w-2xl text-lg text-muted">
      One Nuxt homepage serves every port. Open the examples in new tabs and compare the
      <strong class="text-highlighted">Ship’s log</strong> in each header. You can try both comparisons without signing on.
    </p>

    <UAlert
      v-if="error"
      class="mt-6"
      color="error"
      title="Port links are unavailable. Reload to try the directory again."
    />

    <TourExample
      class="mt-7"
      title="1. Open the same homepage twice"
      :links="[
        { label: 'Saltwick', href: quayUrl('saltwick') },
        { label: 'Gullhaven', href: quayUrl('gullhaven') },
      ]"
      file="app/pages/index.vue"
      :code="`const tenant = useTenant()
const tenancy = useTenancy()`"
      guide="/guide/app#different-pages-for-the-apex"
      guide-title="Using the tenant in Vue"
    >
      Both addresses serve <code>/</code>. The host selects the tenant.
      Saltwick has an orange flag and speaks English. Gullhaven has a teal flag and speaks Dutch.
      Find <code>saltwick</code> and <code>gullhaven</code> in the log’s Tenant ID row.
    </TourExample>

    <TourExample
      title="2. Compare cached Tide Reports"
      :links="[
        { label: 'Saltwick tides', href: portPage('saltwick', '/tides') },
        { label: 'Gullhaven tides', href: portPage('gullhaven', '/tides') },
        { label: 'Apex tides (404)', href: '/tides' },
      ]"
      file="nuxt.config.ts"
      code="'/tides': { tenancy: 'tenant', swr: TIDE_SWR_SECONDS },"
      guide="/guide/caching"
      guide-title="Caching by tenant and host"
    >
      Each log shows a different <strong>Render ID</strong>. Reload one report within
      {{ TIDE_SWR_SECONDS }} seconds of its observation and reopen the log. A fresh cache hit repeats the ID.
      The tenant-only route returns 404 on the apex.
    </TourExample>

    <div class="my-6 rounded-xl bg-elevated p-5 sm:p-6">
      <h2 class="text-xl font-semibold text-highlighted">
        Who handles what?
      </h2>
      <p class="mt-2">
        In a SaaS app, a port is a customer workspace, its harbour master is the administrator and a captain is a user.
      </p>
      <div class="mt-4 grid gap-4 text-muted sm:grid-cols-2 sm:gap-8">
        <p>
          <strong class="text-highlighted">Nuxt Tenancy</strong> resolves the host, supplies tenant context and enforces route scopes.
          It exposes public fields like language, keeps private fields on the server, separates storage and cache entries,
          and applies each tenant’s Site Config.
        </p>
        <p>
          <strong class="text-highlighted">leaking.fyi</strong> provisions ports, queries SQLite, authenticates captains
          and checks permissions. It chooses the language from the tenant data and sets SEO policies such as which
          pages appear in each sitemap.
        </p>
      </div>
    </div>

    <p class="mt-10 mb-3 text-sm font-medium tracking-wide text-muted uppercase">
      Optional stops
    </p>
    <TourExample
      title="Visit Farisle"
      :links="[
        { label: 'Farisle quay', href: quayUrl('farisle') },
        { label: alias ? 'Custom domain tides' : 'Farisle tides', href: portPage('farisle', '/tides') },
        { label: 'Alias tides', href: alias && `${alias}/tides` },
      ]"
      file="nuxt.config.ts"
      code="addresses: [{ domain: FARISLE_DOMAIN }, { subdomain: port.id }]"
      guide="/guide/resolving-tenants#primary-hosts"
      guide-title="Primary hosts and aliases"
    >
      <template v-if="alias">
        Farisle’s custom domain and subdomain alias share the tenant ID <code>farisle</code>.
        Compare the two Tide Reports. Each host has its own cache entry and render ID.
      </template>
      <template v-else>
        On localhost, the quay and report share one subdomain. Look for <code>farisle</code> in both logs.
        Production adds a custom domain with a separate cache entry for the same tenant.
      </template>
    </TourExample>

    <TourExample
      title="See the operator view"
      :links="[{ label: OPERATOR_SITE.name, href: `${subdomain(OPERATOR_SUBDOMAIN)}/` }]"
      file="nuxt.config.ts"
      code="reservedSubdomains: [OPERATOR_SUBDOMAIN],"
      guide="/guide/route-scoping#reserved-subdomains-and-unknown-hosts"
      guide-title="Reserved subdomains and route scopes"
    >
      The Harbour authority lists every port. Its log shows the <code>reserved</code> state.
      The app serves <code>/</code> without selecting a port or calling the lookup resolver.
    </TourExample>

    <TourExample
      title="Found a port"
      :links="[{ label: 'Open the harbour office', href: '/found' }]"
      file="server/tenancy.ts"
      code="const row = findFoundedPortBySlug(useDatabase(), subdomain)"
      guide="/guide/lookup-resolver"
      guide-title="Lookup resolver"
    >
      Keep the suggested settings and confirm to create a port in SQLite.
      On the new subdomain, <strong>Matched by</strong> in the log changes from the static directory to the lookup resolver.
    </TourExample>

    <TourExample
      title="Sign on and sail"
      :links="[
        { label: 'Start at Calmcove', href: quayUrl('calmcove') },
        { label: 'Calmcove market', href: portPage('calmcove', '/market') },
      ]"
      file="server/routes/dock.get.ts"
      code="startCaptainSession(event, claims.captain)"
      guide="/recipes/authentication"
      guide-title="Authentication across tenants"
    >
      Sign on at Calmcove and sail to another open port. The destination exchanges a ticket for its own session.
      Revisit Calmcove’s market. The game checks where your ship is docked, so you can only trade at the destination.
    </TourExample>
  </UContainer>
</template>
