<script setup lang="ts">
import type { MarketView } from '#shared/types/market'

// Ports only: the apex has no market, and gets the 404.
definePageMeta({ tenancy: 'tenant' })

const port = useTenant()
const { chartUrl, pageUrl, portUrl } = useSeaLinks()
const { t } = useI18n()

// The market renders on the server, from this port's own `/api/market`, which
// the server fetches as this port with the captain's cookie (see
// `server/plugins/port-market.ts`). The page is never cached, so it is the
// captain's own. In the browser, after a trade, it is fetched again directly.
const event = useRequestEvent()
const { data: view, refresh } = await useAsyncData<MarketView>('market', async () => {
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

const { data: ports } = await useFetch('/api/ports', { key: 'ports', default: () => [] })

function portName(id: string): string {
  return ports.value.find(other => other.id === id)?.public.name ?? id
}

useSeoMeta({
  title: () => t('market.title', { port: port.value?.public.name ?? '' }),
  description: () => t('market.description'),
  robots: 'noindex',
})
</script>

<template>
  <div v-if="port">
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

      <MarketBoard
        v-if="view?.open"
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
          v-else-if="view.reason === 'elsewhere' && view.port"
          class="text-muted"
        >
          {{ $t('market.closed.elsewhere', { port: portName(view.port) }) }}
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
              :to="pageUrl('/')"
              external
              icon="i-lucide-anchor"
              :label="view.reason === 'no-captain' ? $t('market.closed.signOn') : $t('common.toQuay')"
            />
            <UButton
              v-if="view.reason === 'elsewhere' && view.port && portUrl(view.port)"
              :to="portUrl(view.port)!"
              external
              icon="i-lucide-arrow-right"
              :label="$t('common.toPort', { port: portName(view.port) })"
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
          :to="pageUrl('/')"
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
