<script setup lang="ts">
import type { MarketView } from '#shared/types/market'

definePageMeta({ tenancy: 'tenant' })

const port = useRequiredTenant()
const { chartUrl } = useSeaLinks()
const { t } = useI18n()

// Nitro pins the API read to this request's tenant (server/plugins/port-market.ts).
// A stale trade refreshes directly from the browser.
const event = useRequestEvent()
const { data: view, error, pending, refresh } = await useAsyncData<MarketView>('market', async () => {
  if (import.meta.server) {
    const load = event?.context.loadMarket
    if (!load)
      throw createError({ status: 404, statusText: 'There is no market here' })
    return load()
  }
  try {
    return { open: true, market: await $fetch('/api/market') }
  }
  catch (error) {
    const { statusCode, data } = (error ?? {}) as { statusCode?: number, data?: { data?: unknown } }
    const closed = closedMarketView(statusCode ?? 0, data?.data)
    if (closed)
      return closed
    throw error
  }
})
if (error.value)
  setResponseStatus(error.value.statusCode ?? 500)

const elsewhere = computed(() => view.value?.open === false && view.value.reason === 'elsewhere' ? view.value.port : undefined)
const { data: ports } = await useFetch('/api/ports', {
  enabled: () => !!elsewhere.value,
  watch: [elsewhere],
  default: () => [],
})

const { portName, quayUrl } = usePortDirectory(ports)

useSeoMeta({
  title: () => t('market.title', { port: port.public.name }),
  description: () => t('market.description'),
  robots: 'noindex',
})
</script>

<template>
  <div>
    <div
      class="h-2 bg-(--flag)"
      aria-hidden="true"
    />
    <UContainer class="py-12 sm:py-16">
      <p class="text-sm font-medium tracking-wide text-muted uppercase">
        {{ $t('market.kicker') }}
      </p>
      <h1 class="mt-2 text-3xl font-bold text-highlighted sm:text-4xl">
        {{ port.public.name }}
      </h1>

      <UAlert
        v-if="error"
        class="mt-10 max-w-2xl"
        role="alert"
        color="error"
        variant="subtle"
        :title="$t('error.failed.title')"
        :description="$t('error.failed.text')"
      />

      <MarketBoard
        v-else-if="view?.open"
        v-show="!pending"
        class="mt-10"
        :market="view.market"
        :port="port"
        @traded="(market) => view = { open: true, market }"
        @stale="refresh()"
      />

      <UCard
        v-else-if="view"
        class="mt-10 max-w-2xl"
        data-testid="market-closed"
        :data-reason="view.reason"
      >
        <template #header>
          <h2 class="text-lg font-semibold text-highlighted">
            {{ $t('market.closed.title') }}
          </h2>
        </template>
        <p
          v-if="view.reason === 'no-captain'"
          class="text-muted"
        >
          {{ $t('market.closed.noCaptain', { port: port.public.name }) }}
        </p>
        <p
          v-else-if="elsewhere"
          class="text-muted"
        >
          {{ $t('market.closed.elsewhere', { port: portName(elsewhere) }) }}
        </p>
        <p
          v-else
          class="text-muted"
        >
          {{ $t('market.closed.atSea') }}
        </p>
        <template #footer>
          <div class="flex flex-wrap gap-2">
            <UButton
              to="/"
              external
              icon="i-lucide-anchor"
              :label="view.reason === 'no-captain' ? $t('market.closed.signOn') : $t('common.toQuay')"
            />
            <UButton
              v-if="elsewhere && quayUrl(elsewhere)"
              :to="quayUrl(elsewhere)!"
              external
              icon="i-lucide-arrow-right"
              :label="$t('common.toPort', { port: portName(elsewhere) })"
              color="neutral"
              variant="outline"
            />
          </div>
        </template>
      </UCard>

      <p
        v-if="chartUrl"
        class="mt-10 flex flex-wrap gap-2"
      >
        <UButton
          v-if="!view"
          to="/"
          external
          icon="i-lucide-anchor"
          :label="$t('common.backToQuay')"
          color="neutral"
          variant="outline"
        />
        <UButton
          :to="chartUrl"
          external
          icon="i-lucide-map"
          :label="$t('common.seaChart')"
          color="neutral"
          variant="ghost"
        />
      </p>
    </UContainer>
  </div>
</template>
