<script setup lang="ts">
const { data: ports, refresh } = await useFetch('/api/ports', { default: () => [] })
const { portUrl } = useSeaLinks()

// The chart is cached for a minute per host, so a port founded since it was
// rendered is fetched in the browser: a new port is on the chart at once.
// Not before hydration ends, when `useFetch` would answer from the payload.
onNuxtReady(() => refresh())

const seeded = computed(() => ports.value.filter(port => !port.public.founded))
const founded = computed(() => ports.value.filter(port => port.public.founded))

function portHost(id: string): string {
  const url = portUrl(id)
  return url ? new URL(url).host : id
}

useSeoMeta({
  title: 'leaking.fyi',
  description: 'A trading game in which every port is a tenant. Every ship leaks, and no port does.',
})
defineOgImage('Sea')
</script>

<template>
  <UContainer class="py-12 sm:py-16">
    <div class="max-w-2xl">
      <h1 class="text-3xl font-bold text-highlighted sm:text-4xl">
        Every ship leaks. No port does.
      </h1>
      <p class="mt-4 text-lg text-muted">
        A small trading game in which every port is a tenant, with a host, goods and prices of its own.
        Buy where a good is cheap, sell where it is dear.
      </p>
    </div>

    <div class="mt-6 flex flex-wrap items-center gap-3">
      <SeaToday class="flex-1" />
      <UButton
        to="/found"
        icon="i-lucide-flag"
        label="Found a port"
        color="neutral"
        variant="outline"
      />
    </div>

    <figure class="mt-6">
      <SeaMap
        :ports="ports"
        title="The sea chart"
        :port-url="portUrl"
      />
      <figcaption class="mt-3 text-sm text-muted">
        Each port lives on a host of its own. The chart shows what every port produces; prices are told only in port.
      </figcaption>
    </figure>

    <ul class="mt-10 grid gap-4 sm:grid-cols-3">
      <li
        v-for="port in seeded"
        :key="port.id"
      >
        <a
          :href="portUrl(port.id) ?? undefined"
          class="block rounded-lg border border-default p-4 transition-colors hover:bg-elevated"
        >
          <span class="flex items-center gap-2 font-semibold text-highlighted">
            <span
              class="size-3 rounded-sm"
              :style="{ backgroundColor: port.public.flag }"
              aria-hidden="true"
            />
            {{ port.public.name }}
          </span>
          <span class="mt-1 block font-mono text-xs text-dimmed">{{ portHost(port.id) }}</span>
          <span class="mt-3 flex flex-wrap gap-2">
            <UBadge
              v-for="good in port.public.produces"
              :key="good"
              :icon="GOODS[good].icon"
              :label="$t(`goods.${good}`)"
              color="neutral"
              variant="soft"
            />
          </span>
        </a>
      </li>
    </ul>

    <section
      v-if="founded.length"
      class="mt-10"
      aria-labelledby="chart-founded"
      data-testid="founded-ports"
    >
      <h2
        id="chart-founded"
        class="font-semibold text-highlighted"
      >
        Founded ports
      </h2>
      <p class="mt-1 text-sm text-muted">
        Founded by visitors at the harbour office, and found by the lookup resolver on their first request.
      </p>
      <ul class="mt-3 flex flex-wrap gap-2">
        <li
          v-for="port in founded"
          :key="port.id"
        >
          <a
            :href="portUrl(port.id) ?? undefined"
            class="flex items-center gap-2 rounded-md border border-default px-3 py-1.5 text-sm transition-colors hover:bg-elevated"
            :data-founded-port="port.id"
          >
            <span
              class="size-2.5 rounded-sm"
              :style="{ backgroundColor: port.public.flag }"
              aria-hidden="true"
            />
            {{ port.public.name }}
          </a>
        </li>
      </ul>
    </section>
  </UContainer>
</template>
