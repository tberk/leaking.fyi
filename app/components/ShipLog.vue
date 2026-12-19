<script setup lang="ts">
import type { Tenancy } from '#tenancy'

const tenant = useTenant()
const tenancy = useTenancy()
const route = useRoute()
const site = useSiteConfig()
const { locale } = useI18n()

const { data: tide } = useNuxtData<TideObservation>('tide')
const open = ref(false)

// An unknown host is answered with a 404 before any route runs, the leak
// report's included, so there is nothing to check there.
const checksLeaks = computed(() => tenancy.value?.state !== 'unknown')

const { data: report, status, execute } = useFetch('/api/leaks', {
  server: false,
  immediate: false,
})

const liveRender = computed(() => report.value?.checks.find(check => check.id === 'cache')?.tideRenderId)

watch(open, (isOpen) => {
  if (isOpen && checksLeaks.value)
    execute()
})

function matchedBy(value: Tenancy): string {
  if (value.state === 'tenant')
    return value.source === 'lookup' ? 'The lookup resolver' : 'The static directory'
  if (value.state === 'reserved')
    return `The root domain ${value.rootDomain}, with ${value.subdomain} as a reserved subdomain`
  if (value.state === 'apex')
    return value.subdomain ? `The root domain ${value.rootDomain}, with ${value.subdomain} as an apex subdomain` : `The root domain ${value.rootDomain}`
  return value.rootDomain
    ? `Nothing (${value.reason}) under the root domain ${value.rootDomain}`
    : `Nothing (${value.reason})`
}

/**
 * Whether the lookup resolver, which finds founded ports, was asked. The
 * module does not tell whether its answer came from the cache.
 */
function describeLookup(value: Tenancy): string {
  if (value.state === 'tenant' && value.source === 'lookup')
    return 'Used: a founded port, read from the database and kept in memory for a minute'
  if (value.state === 'tenant')
    return 'Not asked: a static address matched'
  if (value.state === 'reserved')
    return 'Not asked: a reserved subdomain never reaches a resolver'
  if (value.state === 'apex')
    return 'Not asked: this is an apex address'
  return 'No port has this host'
}

const rows = computed(() => {
  const value = tenancy.value
  if (!value)
    return []
  return [
    { label: 'Host', value: value.host ?? 'None', guide: '/guide/resolving-tenants#host-normalisation' },
    { label: 'State', value: value.state, guide: '/guide/resolving-tenants#outcomes' },
    { label: 'Matched by', value: matchedBy(value), guide: '/guide/resolving-tenants#known-tenants' },
    {
      label: 'Port',
      value: tenant.value
        ? `${tenant.value.public.name} (${tenant.value.id})`
        : isOperatorHost(value) ? 'None: the operator host is no port' : 'None',
      guide: '/guide/tenant-data',
    },
    ...(value.state === 'tenant'
      ? [{
          label: 'Address',
          value: value.isPrimary ? 'Primary' : 'Alias',
          guide: '/guide/resolving-tenants#primary-hosts' as const,
        }]
      : []),
    ...(value.state === 'unknown'
      ? []
      : [
          { label: 'Canonical site', value: site.url, guide: '/guide/site-config' as const },
          { label: 'Page language', value: PORT_LANGUAGES[locale.value], guide: '/recipes/i18n#one-locale-per-tenant' as const },
        ]),
    { label: 'Lookup resolver', value: describeLookup(value), guide: '/guide/lookup-resolver#caching' },
    { label: 'Route scope', value: route.meta.tenancy ? `"${route.meta.tenancy}" from definePageMeta` : 'No page scope', guide: '/guide/route-scoping' },
  ] satisfies { label: string, value: string, guide: `/${string}` }[]
})
</script>

<template>
  <USlideover
    v-model:open="open"
    title="Ship's log"
    description="How this page reached you, and what keeps the ports apart."
    :ui="{ content: 'max-w-xl', body: 'space-y-8' }"
  >
    <UButton
      icon="i-lucide-book-open"
      label="Ship's log"
      color="neutral"
      variant="outline"
      size="sm"
    />

    <template #body>
      <section
        v-if="route.name === 'tides' && tide"
        aria-labelledby="ship-log-tide"
        class="space-y-3 text-sm"
      >
        <h3
          id="ship-log-tide"
          class="text-base font-semibold text-highlighted"
        >
          Tide Report cache
        </h3>
        <dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 rounded-md border border-default p-3">
          <dt class="text-muted">
            Tenant ID
          </dt>
          <dd class="font-mono wrap-anywhere">
            {{ tide.port }}
          </dd>
          <dt class="text-muted">
            Requested host
          </dt>
          <dd class="font-mono wrap-anywhere">
            {{ tide.host }}
          </dd>
          <dt class="text-muted">
            Rendered at
          </dt>
          <dd>{{ tide.at.slice(0, 10) }} {{ tide.at.slice(11, 19) }} UTC</dd>
          <dt class="text-muted">
            Render ID
          </dt>
          <dd
            class="font-mono wrap-anywhere"
            data-testid="tide-render"
          >
            {{ tide.id }}
          </dd>
        </dl>
        <p
          v-if="liveRender"
          class="flex items-center gap-2 font-medium text-primary"
          role="status"
        >
          <UIcon name="i-lucide-refresh-cw" />
          {{ liveRender === tide.id ? 'The live check hit this render.' : 'The live check found a different render. Reload for the latest report.' }}
        </p>
        <p>
          Reload within {{ TIDE_SWR_SECONDS }} seconds and look for the same ID.
          After expiry, the first reader may still see this copy while Nitro draws the next one.
          That’s stale-while-revalidate (SWR).
        </p>
        <p class="text-muted">
          Each address gets its own copy, even on Farisle’s two hosts. A new owner at the same address
          gets a new tenant ID and a separate cache. The page and its JSON payload refresh independently.
        </p>
      </section>

      <section aria-labelledby="ship-log-resolution">
        <h3
          id="ship-log-resolution"
          class="mb-3 font-semibold text-highlighted"
        >
          How this request was resolved
        </h3>
        <dl class="divide-y divide-default rounded-md border border-default text-sm">
          <div
            v-for="row in rows"
            :key="row.label"
            class="grid grid-cols-[8rem_1fr] gap-3 px-3 py-2"
          >
            <dt class="text-muted">
              <a
                :href="docsUrl(row.guide)"
                class="hover:text-highlighted hover:underline"
                target="_blank"
                rel="noopener"
              >{{ row.label }}</a>
            </dt>
            <dd
              class="wrap-anywhere text-default"
              :data-testid="`resolution-${row.label.toLowerCase().replaceAll(' ', '-')}`"
            >
              {{ row.value }}
            </dd>
          </div>
        </dl>
        <template v-if="tenant">
          <p class="mt-4 mb-2 text-sm text-muted">
            The port's public data, as the page payload carries it:
          </p>
          <pre class="overflow-x-auto rounded-md bg-elevated p-3 text-xs">{{ tenant.public }}</pre>
        </template>
      </section>

      <section aria-labelledby="ship-log-leaks">
        <div class="mb-3 flex items-center justify-between gap-4">
          <h3
            id="ship-log-leaks"
            class="font-semibold text-highlighted"
          >
            Leak report
          </h3>
          <UButton
            v-if="checksLeaks"
            icon="i-lucide-refresh-cw"
            label="Check again"
            color="neutral"
            variant="ghost"
            size="xs"
            :loading="status === 'pending'"
            @click="execute()"
          />
        </div>
        <p
          v-if="!checksLeaks"
          class="text-sm text-muted"
        >
          This host is no port and not the apex, so it is turned away before any page or API route runs. There is nothing here to leak.
        </p>
        <p
          v-else-if="status === 'error'"
          class="text-sm text-error"
        >
          The leak report could not run.
        </p>
        <ul
          v-else-if="report"
          class="space-y-3"
          data-testid="leak-report"
        >
          <li
            v-for="check in report.checks"
            :key="check.id"
            class="flex gap-3 text-sm"
            :data-check="check.id"
            :data-status="check.status"
          >
            <UIcon
              :name="LEAK_STATUS[check.status].icon"
              :class="['mt-0.5 size-5 shrink-0', LEAK_STATUS[check.status].color]"
              :aria-label="LEAK_STATUS[check.status].label"
            />
            <div>
              <a
                :href="docsUrl(LEAK_CHECKS[check.id].guide)"
                class="font-medium text-highlighted hover:underline"
                target="_blank"
                rel="noopener"
              >{{ LEAK_CHECKS[check.id].title }}</a>
              <p class="wrap-anywhere text-muted">
                {{ check.detail }}
              </p>
            </div>
          </li>
        </ul>
        <p
          v-else
          class="text-sm text-muted"
        >
          Checking…
        </p>
      </section>
    </template>
  </USlideover>
</template>
