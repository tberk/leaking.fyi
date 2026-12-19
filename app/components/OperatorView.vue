<script setup lang="ts">
import type { PublicTenant } from '#tenancy'
import type { OperatorResponse } from '#shared/types/operator'

/**
 * The operator host, `harbourmaster.leaking.fyi`: every port, and how the
 * lookup resolver's cache is doing. Public and read-only.
 *
 * `/` is cached per host for a minute, and the payload of a cached route is
 * fetched apart from its page, so numbers rendered on the server would not
 * match those the browser hydrates with. They are read in the browser only,
 * and again every ten seconds while the page is in view.
 */
const { data, error, refresh, status } = useFetch<OperatorResponse>('/api/operator', { key: 'operator', server: false })
const { portUrl, portAddress } = useSeaLinks()

// Until the page is mounted it shows what the server rendered, which has no
// numbers, so hydration matches whenever the numbers arrive.
const mounted = ref(false)
const REFRESH_EVERY_MS = 10_000
let timer: ReturnType<typeof setInterval> | undefined
onMounted(() => {
  mounted.value = true
  timer = setInterval(() => {
    if (document.visibilityState === 'visible')
      refresh()
  }, REFRESH_EVERY_MS)
})
onBeforeUnmount(() => clearInterval(timer))

// When the numbers on the page were read.
const readAt = ref<string | null>(null)
watch(data, (value) => {
  if (value)
    readAt.value = new Date().toISOString()
}, { immediate: true })

const seeded = computed(() => data.value?.ports.filter(port => !port.public.founded) ?? [])
const founded = computed(() => data.value?.ports.filter(port => port.public.founded) ?? [])

const count = new Intl.NumberFormat('en')
const percent = new Intl.NumberFormat('en', { style: 'percent', maximumFractionDigits: 1 })

const tiles = computed(() => {
  const lookup = data.value?.lookup
  if (!lookup)
    return []
  return [
    {
      id: 'hit-rate',
      label: 'Hit rate',
      value: lookup.hitRate === null ? '–' : percent.format(lookup.hitRate),
      note: `${count.format(lookup.hits)} of ${count.format(lookup.lookups)} answered from the cache`,
    },
    {
      id: 'lookups',
      label: 'Lookups',
      value: count.format(lookup.lookups),
      note: 'Times the cache was asked about a host',
    },
    {
      id: 'calls',
      label: 'Resolver calls',
      value: count.format(lookup.calls),
      note: 'Misses: the database was read',
    },
    {
      id: 'cached',
      label: 'Hosts in the cache',
      value: count.format(lookup.cached.ports + lookup.cached.empty),
      note: `${count.format(lookup.cached.ports)} with a port, ${count.format(lookup.cached.empty)} with none`,
    },
  ]
})

/** The resolver that finds a port on the host it is linked to. */
function resolverOf(port: PublicTenant): string {
  if (port.public.founded)
    return 'lookup'
  if (isBayPort(port.id))
    return 'path'
  return portAddress(port.public.slug) === portDomainOf(port.id) ? 'customDomain' : 'subdomain'
}

function formatTime(iso: string): string {
  return `${iso.slice(11, 19)} UTC`
}

useSeoMeta({
  title: 'Harbourmaster',
  description: 'The operator\'s view of leaking.fyi: every port, and how the lookup resolver\'s cache is doing.',
  robots: 'noindex',
})
defineOgImage('Sea')
</script>

<template>
  <UContainer class="py-12 sm:py-16">
    <h1 class="text-3xl font-bold text-highlighted sm:text-4xl">
      Harbourmaster
    </h1>
    <p class="mt-4 max-w-2xl text-lg text-muted">
      The operator's view of the sea: every port, seeded and founded, and how the lookup resolver's cache is doing.
      This host is a reserved subdomain, so it is no port, and no resolver is ever asked about it.
    </p>

    <UAlert
      v-if="error"
      class="mt-10"
      color="error"
      variant="subtle"
      icon="i-lucide-circle-x"
      title="The harbourmaster's numbers could not be read."
    />
    <p
      v-else-if="!data || !mounted"
      class="mt-10 text-sm text-muted"
    >
      Reading the harbourmaster's numbers…
    </p>

    <template v-else>
      <section
        class="mt-10"
        aria-labelledby="operator-cache"
        data-testid="operator-cache"
      >
        <div class="flex flex-wrap items-center justify-between gap-3">
          <h2
            id="operator-cache"
            class="text-lg font-semibold text-highlighted"
          >
            The lookup resolver's cache
          </h2>
          <div class="flex items-center gap-3 text-sm text-muted">
            <span v-if="readAt">
              Read at
              <time
                :datetime="readAt"
                data-testid="operator-read-at"
              >{{ formatTime(readAt) }}</time>
            </span>
            <UButton
              icon="i-lucide-refresh-cw"
              label="Refresh"
              color="neutral"
              variant="outline"
              size="sm"
              :loading="status === 'pending'"
              data-testid="operator-refresh"
              @click="refresh()"
            />
          </div>
        </div>

        <dl class="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div
            v-for="tile in tiles"
            :key="tile.id"
            class="rounded-lg border border-default p-4"
            :data-stat="tile.id"
          >
            <dt class="text-sm text-muted">
              {{ tile.label }}
            </dt>
            <dd
              class="mt-1 text-2xl font-semibold tabular-nums text-highlighted sm:text-3xl"
              data-testid="stat-value"
            >
              {{ tile.value }}
            </dd>
            <dd class="mt-1 text-xs text-muted">
              {{ tile.note }}
            </dd>
          </div>
        </dl>

        <p class="mt-4 max-w-3xl text-sm text-muted">
          Counted by Nuxt Tenancy on this server since it started, at
          <time :datetime="data.lookup.since">{{ data.lookup.since.slice(0, 10) }} {{ formatTime(data.lookup.since) }}</time>,
          and read with <span class="font-mono">getTenantCacheStats()</span>. The cache is asked about every host that is no seeded port,
          the apex included, but never about <span class="font-mono">www</span> or this host.
          Answers expire after {{ data.lookup.cache.maxAge }} seconds for hosts with a port and
          {{ data.lookup.cache.unknownMaxAge }} seconds for hosts without one.
          The cache holds up to {{ count.format(data.lookup.cache.maxEntries) }} of each.
          Expired entries still count until the next lookup for that host or until the cache removes them.
          <a
            :href="docsUrl('/guide/lookup-resolver#watching-the-cache')"
            class="text-default underline hover:text-highlighted"
            target="_blank"
            rel="noopener"
          >Watching the cache</a>
        </p>
      </section>

      <section
        class="mt-12"
        aria-labelledby="operator-ports"
      >
        <div class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2
            id="operator-ports"
            class="text-lg font-semibold text-highlighted"
          >
            Ports
          </h2>
          <p
            class="text-sm text-muted"
            data-testid="operator-port-counts"
          >
            {{ seeded.length }} seeded, {{ founded.length }} of {{ data.foundedLimit }} founded
          </p>
        </div>

        <table class="mt-3 w-full text-left text-sm">
          <thead class="border-b border-default text-muted">
            <tr>
              <th
                scope="col"
                class="py-2 pr-3 font-medium"
              >
                Port
              </th>
              <th
                scope="col"
                class="hidden py-2 pr-3 font-medium sm:table-cell"
              >
                Host
              </th>
              <th
                scope="col"
                class="py-2 pr-3 font-medium"
              >
                Resolver
              </th>
              <th
                scope="col"
                class="hidden py-2 font-medium md:table-cell"
              >
                Produces
              </th>
            </tr>
          </thead>
          <tbody class="divide-y divide-default">
            <tr
              v-for="port in data.ports"
              :key="port.id"
              data-testid="operator-port"
              :data-port="port.id"
              :data-founded="port.public.founded ? 'true' : 'false'"
            >
              <th
                scope="row"
                class="py-2.5 pr-3 font-normal"
              >
                <a
                  :href="portUrl(port) ?? undefined"
                  class="flex items-center gap-2 font-medium text-highlighted hover:underline"
                >
                  <span
                    class="size-3 shrink-0 rounded-sm"
                    :style="{ backgroundColor: port.public.flag }"
                    aria-hidden="true"
                  />
                  {{ port.public.name }}
                </a>
                <span class="mt-0.5 block font-mono text-xs text-dimmed sm:hidden">{{ portAddress(port.public.slug) }}</span>
              </th>
              <td class="hidden py-2.5 pr-3 font-mono text-xs text-muted sm:table-cell">
                {{ portAddress(port.public.slug) }}
              </td>
              <td class="py-2.5 pr-3">
                <UBadge
                  :label="resolverOf(port)"
                  :color="port.public.founded ? 'primary' : 'neutral'"
                  variant="soft"
                />
              </td>
              <td class="hidden py-2.5 md:table-cell">
                <span class="flex flex-wrap gap-1.5">
                  <UBadge
                    v-for="good in port.public.produces"
                    :key="good"
                    :icon="GOODS[good].icon"
                    :label="$t(`goods.${good}`)"
                    color="neutral"
                    variant="outline"
                    size="sm"
                  />
                </span>
              </td>
            </tr>
          </tbody>
        </table>
        <p class="mt-3 text-sm text-muted">
          Seeded ports come from the <span class="font-mono">tenants</span> option and are found by the
          <span class="font-mono">subdomain</span> resolver, apart from the far island, which the
          <span class="font-mono">customDomain</span> resolver finds on a domain of its own; ports founded at the
          harbour office are found by the lookup resolver, from the database.
        </p>
      </section>
    </template>
  </UContainer>
</template>
