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
    <ChapterIntro
      illustration="instruments"
      class="mb-6"
    >
      <p class="text-sm font-medium text-sky-700 dark:text-primary">
        Nuxt Tenancy · Code tour
      </p>
      <h1 class="mt-2 text-3xl font-bold text-highlighted sm:text-4xl">
        How it works
      </h1>
      <p class="mt-3 max-w-2xl text-lg text-muted">
        Follow a request from the hostname to the cache. Each example opens in a new tab.
        You can try all three without signing on.
      </p>
    </ChapterIntro>

    <UAlert
      v-if="error"
      class="mt-6"
      color="error"
      title="Port links are unavailable. Reload to try the directory again."
    />

    <TourExample
      title="1. Compare two tenants"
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
      Both links open <code>/</code>. Compare <strong>Tenant ID</strong> in each <strong>Ship’s log</strong>.
      Nuxt Tenancy matches the hostname to a port in <code>nuxt.config.ts</code>.
      Vue reads that port’s name and goods from <code>tenant.public</code> in the template.
    </TourExample>

    <TourExample
      title="2. Limit a route to tenants"
      :links="[
        { label: 'Saltwick tides', href: portPage('saltwick', '/tides') },
        { label: 'Root domain (404)', href: '/tides' },
      ]"
      file="app/pages/tides.vue"
      :code="`definePageMeta({ tenancy: 'tenant' })

const port = useRequiredTenant()`"
      guide="/guide/route-scoping"
      guide-title="Route scopes"
    >
      Try <code>/tides</code> on two hosts. Saltwick shows a Tide Report. On the root domain,
      expect <strong>404 Not Found</strong>. Nuxt Tenancy stops the request before Vue renders
      because this route requires a tenant.
    </TourExample>

    <TourExample
      title="3. Check the cache"
      :links="[{ label: 'Gullhaven tides', href: portPage('gullhaven', '/tides') }]"
      file="nuxt.config.ts"
      :code="`'/tides': { tenancy: 'tenant', swr: ${TIDE_SWR_SECONDS} },`"
      guide="/guide/caching"
      guide-title="Caching by tenant and host"
    >
      Keep Saltwick’s Tide Report open and load Gullhaven’s. Compare the <strong>Render ID</strong>
      in each <strong>Ship’s log</strong>. Different IDs show that the two hosts received separate renders.
      Reload within {{ TIDE_SWR_SECONDS }} seconds of the observation to see the same ID on a cache hit.
    </TourExample>

    <p class="mb-6 text-muted">
      Nuxt Tenancy resolves the host, scopes routes and separates cached responses.
      The game handles sign-on, permissions and database queries.
      <NuxtLink
        to="/leaks"
        class="text-highlighted underline underline-offset-4"
      >See the isolation checks</NuxtLink>
    </p>

    <section
      aria-labelledby="starter"
      class="mt-7 border-t border-default py-7"
    >
      <h2
        id="starter"
        class="text-xl font-semibold text-highlighted"
      >
        Serve two tenants from one page
      </h2>
      <p class="mt-2 text-muted">
        In a fresh Nuxt 4 starter, run <code>npm install nuxt-tenancy@0.7</code> and replace these two files.
        Nuxt Tenancy uses each name in <code>tenants</code> as both a subdomain and an ID.
        <code>useTenant()</code> returns the match for the current host.
        The root domain has no tenant, so the heading falls back to <code>apex</code>.
      </p>
      <div class="my-5 grid items-start gap-5 lg:grid-cols-2 lg:gap-10">
        <TourCode
          file="nuxt.config.ts"
          :code="`export default defineNuxtConfig({
  modules: ['nuxt-tenancy'],
  tenancy: {
    rootDomains: ['localhost'],
    tenants: ['saltwick', 'gullhaven'],
  },
})`"
        />
        <TourCode
          file="app/app.vue"
          :code="`<script setup lang=&quot;ts&quot;>
const tenant = useTenant()
</script>

<template>
  <h1>{{ tenant?.id ?? 'apex' }}</h1>
</template>`"
        />
      </div>
      <p class="text-muted">
        Run <code>npm run dev</code>. Use the port Nuxt prints if it differs from 3000.
      </p>
      <dl class="mt-3 space-y-2 font-mono text-sm">
        <div
          v-for="(result, url) in {
            'http://saltwick.localhost:3000/': 'saltwick',
            'http://gullhaven.localhost:3000/': 'gullhaven',
            'http://localhost:3000/': 'apex',
            'http://missing.localhost:3000/': '404',
          }"
          :key="url"
          class="flex flex-wrap gap-x-4 wrap-anywhere"
        >
          <dt>{{ url }}</dt>
          <dd class="font-semibold text-highlighted">
            → {{ result }}
          </dd>
        </div>
      </dl>
    </section>

    <details class="border-t border-default py-5">
      <summary class="cursor-pointer text-lg font-semibold text-highlighted">
        More examples
      </summary>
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
        Choose a language under <strong>Customize your port</strong> or keep the English default.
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
    </details>
  </UContainer>
</template>
