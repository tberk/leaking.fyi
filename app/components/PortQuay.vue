<script setup lang="ts">
import type { PublicTenant } from '#tenancy'

const props = defineProps<{ port: PublicTenant }>()

const { chartUrl } = useSeaLinks()

useSeoMeta({
  title: () => props.port.public.name,
  description: () => `The port of ${props.port.public.name} on leaking.fyi, a trading game in which every port is a tenant.`,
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
        The quay
      </p>
      <h1 class="mt-2 text-3xl font-bold text-highlighted sm:text-4xl">
        {{ port.public.name }}
      </h1>
      <p
        v-if="port.public.founded"
        class="mt-2 text-sm text-muted"
      >
        Founded at the harbour office.
      </p>

      <ClientOnly v-if="port.public.founded">
        <HarbourMasterNotice
          class="mt-6 max-w-2xl"
          :port="port"
        />
      </ClientOnly>

      <div class="mt-10 max-w-2xl">
        <ClientOnly>
          <CaptainPanel :port="port" />
          <template #fallback>
            <USkeleton class="h-56 w-full" />
          </template>
        </ClientOnly>
      </div>

      <section
        class="mt-10"
        aria-labelledby="quay-produces"
      >
        <h2
          id="quay-produces"
          class="font-semibold text-highlighted"
        >
          Produced here
        </h2>
        <ul class="mt-3 flex flex-wrap gap-2">
          <li
            v-for="good in port.public.produces"
            :key="good"
          >
            <UBadge
              :icon="GOODS[good].icon"
              :label="GOODS[good].name"
              color="neutral"
              variant="soft"
              size="lg"
            />
          </li>
        </ul>
      </section>

      <section
        class="mt-10 max-w-2xl"
        aria-labelledby="quay-market"
      >
        <h2
          id="quay-market"
          class="font-semibold text-highlighted"
        >
          The market
        </h2>
        <p class="mt-2 text-muted">
          Prices, stock and the harbour fee are told only to a ship docked here, at the market.
          A captain whose ship lies here finds the way in above.
        </p>
        <SeaToday class="mt-4" />
      </section>

      <p
        v-if="chartUrl"
        class="mt-10"
      >
        <UButton
          :to="chartUrl"
          external
          icon="i-lucide-map"
          label="Back to the sea chart"
          color="neutral"
          variant="outline"
        />
      </p>
    </UContainer>
  </div>
</template>
