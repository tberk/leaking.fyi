<script setup lang="ts">
const { data: ports } = await useFetch('/api/ports', { default: () => [] })
const seeded = computed(() => ports.value.filter(port => !port.public.founded && port.id !== 'farisle'))
const island = computed(() => ports.value.find(port => port.id === 'farisle'))
const address = (url: string) => new URL(url).host
const founded = computed(() => ports.value.filter(port => port.public.founded))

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
        linked
      />
      <figcaption class="mt-3 text-sm text-muted">
        Each port has its own host. The chart shows what every port produces. Visit a port to see its prices.
      </figcaption>
    </figure>

    <ul class="mt-10 grid gap-4 sm:grid-cols-3">
      <li
        v-for="port in seeded"
        :key="port.id"
      >
        <a
          :href="port.url"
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
          <span class="mt-1 block font-mono text-xs text-dimmed">{{ address(port.url) }}</span>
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
      v-if="island"
      class="mt-10"
      :aria-labelledby="`chart-island-${island.id}`"
      data-testid="island-port"
      :data-port="island.id"
    >
      <h2
        :id="`chart-island-${island.id}`"
        class="font-semibold text-highlighted"
      >
        The far island
      </h2>
      <p class="mt-1 max-w-2xl text-sm text-muted">
        In production, Farisle serves two addresses. Its subdomain sends visitors to the quay and market on its own domain.
        On localhost it uses a single subdomain.
      </p>
      <a
        :href="island.url"
        class="mt-3 block rounded-lg border border-default p-4 transition-colors hover:bg-elevated sm:max-w-[calc((100%-2rem)/3)]"
      >
        <span class="flex items-center gap-2 font-semibold text-highlighted">
          <span
            class="size-3 rounded-sm"
            :style="{ backgroundColor: island.public.flag }"
            aria-hidden="true"
          />
          {{ island.public.name }}
        </span>
        <span class="mt-1 block font-mono text-xs text-dimmed">{{ address(island.url) }}</span>
        <span class="mt-3 flex flex-wrap gap-2">
          <UBadge
            v-for="good in island.public.produces"
            :key="good"
            :icon="GOODS[good].icon"
            :label="$t(`goods.${good}`)"
            color="neutral"
            variant="soft"
          />
        </span>
      </a>
    </section>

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
            :href="port.url"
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
