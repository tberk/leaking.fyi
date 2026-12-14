<script setup lang="ts">
import type { MarketView } from '#shared/types/market'

// Ports only: the apex has no market, and gets the 404.
definePageMeta({ tenancy: 'tenant' })

const port = useTenant()
const { chartUrl, portUrl } = useSeaLinks()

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
  title: () => `The market of ${port.value?.public.name ?? 'this port'}`,
  description: 'Prices, stock and the harbour fee, told only to a ship docked here.',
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
        The market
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
            The market answers only a ship docked here
          </h2>
        </template>
        <p
          v-if="view.reason === 'no-captain'"
          class="text-muted"
        >
          No captain is signed on at this host. Prices, stock and the harbour fee of {{ port.public.name }} are told
          to a ship docked here, and to no one else.
        </p>
        <p
          v-else-if="view.reason === 'elsewhere' && view.port"
          class="text-muted"
        >
          Your ship lies at {{ portName(view.port) }}. Sail here, and the market opens to you.
        </p>
        <p
          v-else
          class="text-muted"
        >
          Your ship is at sea. Dock here, and the market opens to you.
        </p>
        <template #footer>
          <div class="flex flex-wrap gap-2">
            <UButton
              to="/"
              external
              icon="i-lucide-anchor"
              :label="view.reason === 'no-captain' ? 'Sign on at the quay' : 'To the quay'"
            />
            <UButton
              v-if="view.reason === 'elsewhere' && view.port && portUrl(view.port)"
              :to="portUrl(view.port)!"
              external
              icon="i-lucide-arrow-right"
              :label="`To ${portName(view.port)}`"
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
          to="/"
          external
          icon="i-lucide-anchor"
          label="Back to the quay"
          color="neutral"
          variant="outline"
        />
        <UButton
          :to="chartUrl"
          external
          icon="i-lucide-map"
          label="The sea chart"
          color="neutral"
          variant="ghost"
        />
      </p>
    </UContainer>
  </div>
</template>
