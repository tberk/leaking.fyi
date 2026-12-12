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

const latitudes = [100, 200, 300, 400, 500]
const longitudes = [100, 200, 300, 400, 500, 600, 700, 800, 900]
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

    <figure class="mt-10">
      <svg
        viewBox="0 0 1000 600"
        class="w-full rounded-lg border border-default"
        role="group"
        aria-labelledby="sea-chart-title"
      >
        <title id="sea-chart-title">The sea chart</title>
        <rect
          width="1000"
          height="600"
          class="fill-sky-50 dark:fill-sky-950"
        />
        <g
          class="stroke-sky-200 dark:stroke-sky-900"
          stroke-width="1"
          aria-hidden="true"
        >
          <line
            v-for="y in latitudes"
            :key="`lat-${y}`"
            x1="0"
            :y1="y"
            x2="1000"
            :y2="y"
          />
          <line
            v-for="x in longitudes"
            :key="`lon-${x}`"
            :x1="x"
            y1="0"
            :x2="x"
            y2="600"
          />
        </g>
        <g
          transform="translate(910 520)"
          class="fill-sky-300 stroke-sky-300 dark:fill-sky-800 dark:stroke-sky-800"
          aria-hidden="true"
        >
          <circle
            r="34"
            fill="none"
            stroke-width="1.5"
          />
          <path d="M0 -44 L7 0 L0 44 L-7 0 Z" />
          <path
            d="M-44 0 L0 -7 L44 0 L0 7 Z"
            opacity="0.6"
          />
          <text
            y="-50"
            text-anchor="middle"
            class="stroke-none text-[14px] font-semibold"
          >N</text>
        </g>
        <a
          v-for="port in ports"
          :key="port.id"
          :href="portUrl(port.id) ?? undefined"
          :aria-label="`${port.public.name}, which produces ${port.public.produces.map(good => GOODS[good].name.toLowerCase()).join(' and ')}`"
          class="group"
          :data-port-link="port.id"
        >
          <g :transform="`translate(${port.public.chart.x} ${port.public.chart.y})`">
            <circle
              r="26"
              :fill="port.public.flag"
              opacity="0.15"
              class="transition-opacity group-hover:opacity-30"
            />
            <circle
              r="9"
              :fill="port.public.flag"
            />
            <text
              y="-36"
              text-anchor="middle"
              class="fill-neutral-900 text-[22px] font-semibold dark:fill-neutral-100"
            >{{ port.public.name }}</text>
            <text
              y="50"
              text-anchor="middle"
              class="fill-neutral-600 text-[15px] dark:fill-neutral-400"
            >{{ port.public.produces.map(good => GOODS[good].name).join(' · ') }}</text>
          </g>
        </a>
      </svg>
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
