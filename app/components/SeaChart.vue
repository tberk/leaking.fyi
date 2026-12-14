<script setup lang="ts">
const { data: ports } = await useFetch('/api/ports', { default: () => [] })
const { portUrl } = useSeaLinks()

function portHost(id: string): string {
  const url = portUrl(id)
  return url ? new URL(url).host : id
}

useSeoMeta({
  title: 'leaking.fyi',
  description: 'A trading game in which every port is a tenant. Every ship leaks, and no port does.',
})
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

    <SeaToday class="mt-6" />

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
        v-for="port in ports"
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
              :label="GOODS[good].name"
              color="neutral"
              variant="soft"
            />
          </span>
        </a>
      </li>
    </ul>
  </UContainer>
</template>
