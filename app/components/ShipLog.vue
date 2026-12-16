<script setup lang="ts">
import type { Tenancy, TenancyScope } from '#tenancy'

const tenant = useTenant()
const tenancy = useTenancy()
// The scope of the current route: a route rule's and the page's own, apart.
const scopes = useTenancyScopes()

const open = ref(false)

// An unknown host is answered with a 404 before any route runs, the leak
// report's included, so there is nothing to check there.
const checksLeaks = computed(() => tenancy.value?.state !== 'unknown')

const { data: report, status, execute } = useFetch('/api/leaks', {
  server: false,
  immediate: false,
})

watch(open, (isOpen) => {
  if (isOpen && checksLeaks.value)
    execute()
})

function matchedBy(value: Tenancy): string {
  if (value.state === 'tenant')
    return `The ${value.resolver} resolver`
  if (value.state === 'apex') {
    if (!value.subdomain)
      return `The root domain ${value.rootDomain}`
    return value.reserved
      ? `The root domain ${value.rootDomain}, with ${value.subdomain} as a reserved subdomain`
      : `The root domain ${value.rootDomain}, with ${value.subdomain} as an apex subdomain`
  }
  return value.rootDomain
    ? `Nothing (${value.reason}) under the root domain ${value.rootDomain}`
    : `Nothing (${value.reason})`
}

/**
 * Whether the lookup resolver, which finds founded ports, was asked. The
 * module does not tell whether its answer came from the cache.
 */
function describeLookup(value: Tenancy): string {
  if (value.state === 'tenant' && value.resolver === 'lookup')
    return 'Used: a founded port, read from the database and kept in memory for a minute'
  if (value.state === 'tenant')
    return `Not asked: the ${value.resolver} resolver found a seeded port first`
  if (value.state === 'apex' && value.subdomain)
    return `Not asked: ${value.reserved ? 'a reserved' : 'an apex'} subdomain never reaches a resolver`
  if (value.state === 'apex')
    return 'Asked, as for every host that is no seeded port, and no port has the root domain'
  return 'No port, seeded or founded, has this host'
}

function describeScope({ page, rule }: { page?: TenancyScope, rule?: TenancyScope }): string {
  const parts = [
    page && `"${page}" from definePageMeta`,
    rule && `"${rule}" from a route rule`,
  ].filter(Boolean)
  return parts.length ? parts.join(', and ') : 'None: every host is served this page'
}

const rows = computed(() => {
  const value = tenancy.value
  if (!value)
    return []
  return [
    { label: 'Host', value: value.host ?? 'None', guide: '/guide/resolving-tenants#host-normalisation' },
    { label: 'State', value: value.state, guide: '/guide/resolving-tenants#outcomes' },
    { label: 'Matched by', value: matchedBy(value), guide: '/guide/resolving-tenants#resolvers' },
    {
      label: 'Port',
      value: tenant.value
        ? `${tenant.value.public.name} (${tenant.value.id})`
        : isOperatorHost(value) ? 'None: the operator host is no port' : 'None: the apex is no port',
      guide: '/guide/tenant-data',
    },
    {
      label: 'Path prefix',
      value: value.state === 'tenant' && value.pathPrefix ? value.pathPrefix : 'None: the host alone names the port',
      guide: '/guide/path-tenants',
    },
    { label: 'Lookup resolver', value: describeLookup(value), guide: '/guide/lookup-resolver#caching' },
    { label: 'Route scope', value: describeScope(scopes.value), guide: '/guide/route-scoping' },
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
              class="break-words text-default"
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
              <p class="text-muted">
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
