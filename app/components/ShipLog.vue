<script setup lang="ts">
import type { ButtonProps, SlideoverProps } from '@nuxt/ui'
import type { HTMLAttributes } from 'vue'
import type { Tenancy } from '#tenancy'

const tenant = useTenant()
const tenancy = useTenancy()
const route = useRoute()
const site = useSiteConfig()
const { locale } = useI18n()

const { data: tide } = useNuxtData<TideObservation>('tide')
const open = ref(false)

// Nuxt UI forwards these attributes to the portalled dialog and its button.
const logContent: SlideoverProps['content'] & HTMLAttributes = { lang: 'en' }
const closeButton: ButtonProps & HTMLAttributes = { 'aria-label': 'Close' }

const apex = originFor(useRequestURL(), useAppConfig().seaRoot)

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
    return 'Used: a founded port, read from the database and kept in memory'
  if (value.state === 'tenant')
    return 'Not asked: a static address matched'
  if (value.state === 'reserved')
    return 'Not asked: a reserved subdomain never reaches a resolver'
  if (value.state === 'apex')
    return 'Not asked: this is an apex address'
  return 'No port has this host'
}

const description = computed(() => {
  if (tenant.value && route.name === 'tides')
    return 'Compare the Render ID below with another port’s Tide Report. Each host has a separate cache entry.'
  if (tenant.value)
    return `Nuxt Tenancy matched this host to ${tenant.value.public.name}. Open Public tenant data below to see the fields available to Vue.`
  if (tenancy.value?.state === 'apex')
    return 'This is the root site. useTenant().value is null here. Open a port to see its tenant ID.'
  return 'How Nuxt Tenancy resolved this host and which routes it can serve.'
})

const rows = computed(() => {
  const value = tenancy.value
  if (!value)
    return []
  return [
    { label: 'Host', value: value.host ?? 'None', guide: '/guide/resolving-tenants#host-normalisation' },
    { label: 'Tenant ID', value: value.tenantId ?? 'None', guide: '/guide/tenant-data' },
    { label: 'Matched by', value: value.state === 'tenant' ? matchedBy(value) : value.state, guide: '/guide/resolving-tenants#outcomes' },
    { label: 'Language', value: PORT_LANGUAGES[locale.value], guide: '/recipes/i18n#one-locale-per-tenant' },
    { label: 'Route scope', value: route.meta.tenancy ?? 'No page scope', guide: '/guide/route-scoping' },
  ] satisfies { label: string, value: string, guide: `/${string}` }[]
})
</script>

<template>
  <USlideover
    v-model:open="open"
    title="Ship's log"
    :description="description"
    :content="logContent"
    :close="closeButton"
    :ui="{ content: 'max-w-xl', body: 'space-y-5' }"
  >
    <UButton
      lang="en"
      class="log-button"
      icon="i-lucide-book-open"
      label="Ship's log"
      color="neutral"
      variant="outline"
      size="sm"
    />

    <template #body>
      <dl class="divide-y divide-default text-sm">
        <div
          v-for="row in rows"
          :key="row.label"
          class="grid grid-cols-[6rem_1fr] gap-3 py-1.5"
        >
          <dt class="text-muted">
            {{ row.label }}
          </dt>
          <dd
            class="wrap-anywhere"
            :data-testid="`resolution-${row.label.toLowerCase().replaceAll(' ', '-')}`"
          >
            {{ row.value }}
          </dd>
        </div>
      </dl>

      <template v-if="open && tenancy && tenancy.state !== 'unknown'">
        <ShipLogTide
          v-if="route.name === 'tides' && tide"
          :tide="tide"
        />
        <ShipLogChecks />
      </template>
      <p
        v-else-if="tenancy?.state === 'unknown'"
        class="text-sm text-muted"
      >
        This host returns 404 before the check routes run.
      </p>

      <details
        v-if="rows.length"
        class="text-sm"
      >
        <summary class="cursor-pointer font-medium text-highlighted">
          Guides to these fields
        </summary>
        <div class="mt-2 flex flex-wrap gap-x-4 gap-y-2">
          <a
            v-for="row in rows"
            :key="row.label"
            :href="docsUrl(row.guide)"
            class="text-primary underline underline-offset-4"
            target="_blank"
            rel="noopener"
          >{{ row.label }}</a>
        </div>
      </details>
      <details
        v-if="tenancy"
        class="text-sm"
      >
        <summary class="cursor-pointer font-medium text-highlighted">
          Resolver and canonical site
        </summary>
        <dl class="mt-2 space-y-2 wrap-anywhere">
          <div>
            <dt class="text-muted">
              State
            </dt>
            <dd>{{ tenancy.state }} · {{ matchedBy(tenancy) }}</dd>
          </div>
          <div v-if="tenancy.state === 'tenant'">
            <dt class="text-muted">
              Address
            </dt>
            <dd>{{ tenancy.isPrimary ? 'Primary' : 'Alias' }}</dd>
          </div>
          <div>
            <dt>
              <a
                :href="docsUrl('/guide/lookup-resolver#caching')"
                class="text-muted underline underline-offset-4"
                target="_blank"
                rel="noopener"
              >Lookup resolver</a>
            </dt>
            <dd>{{ describeLookup(tenancy) }}</dd>
          </div>
          <div v-if="tenancy.state !== 'unknown'">
            <dt>
              <a
                :href="docsUrl('/guide/site-config')"
                class="text-muted underline underline-offset-4"
                target="_blank"
                rel="noopener"
              >Canonical site</a>
            </dt>
            <dd>{{ site.url }}</dd>
          </div>
        </dl>
      </details>
      <details
        v-if="tenant"
        class="text-sm"
      >
        <summary class="cursor-pointer font-medium text-highlighted">
          Public tenant data
        </summary>
        <pre class="mt-2 overflow-x-auto rounded-md bg-elevated p-3 text-xs">{{ tenant.public }}</pre>
      </details>
      <div class="flex flex-wrap gap-x-5 gap-y-2 border-t border-default pt-4 text-sm">
        <a
          :href="`${apex}/how-it-works`"
          class="underline underline-offset-4"
        >How it works</a>
        <a
          :href="docsUrl('/guide/resolving-tenants')"
          class="underline underline-offset-4"
          target="_blank"
          rel="noopener"
        >Nuxt Tenancy guides</a>
        <!-- The dialog wraps Shift+Tab here with preventScroll. -->
        <a
          :href="`${apex}/leaks`"
          class="underline underline-offset-4"
          @focus="($event.target as HTMLElement).scrollIntoView({ block: 'nearest' })"
        >Full leak report</a>
      </div>
    </template>
  </USlideover>
</template>
