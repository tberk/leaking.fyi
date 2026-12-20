<script setup lang="ts">
const { data: ports } = await useFetch('/api/ports', { default: () => [] })
const { quayUrl } = usePortDirectory(ports)
const saltwick = computed(() => quayUrl('saltwick'))
const gullhaven = computed(() => quayUrl('gullhaven'))
const seeded = computed(() => ports.value.filter(port => !port.public.founded && port.id !== 'farisle'))
const island = computed(() => ports.value.find(port => port.id === 'farisle'))
const address = (url: string) => new URL(url).host
const founded = computed(() => ports.value.filter(port => port.public.founded))

useSeoMeta({
  title: 'leaking.fyi',
  description: 'Trade goods between ports in a single Nuxt app. With Nuxt Tenancy, each port is a tenant with its own market and language.',
})
defineOgImage('Sea')
</script>

<template>
  <UContainer class="py-8 sm:py-16">
    <div class="grid gap-6 lg:grid-cols-[3fr_2fr] lg:gap-12">
      <div>
        <h1 class="text-3xl font-bold text-balance text-highlighted sm:text-4xl">
          Every ship leaks. No port does.
        </h1>
        <p class="mt-4 max-w-xl text-lg text-muted">
          Buy low in one port and sell high in another.
          Can you double your {{ STARTING_COINS }} coins in {{ VOYAGES_PER_DAY }} voyages?
        </p>
        <div class="mt-6 flex flex-wrap gap-3">
          <UButton
            v-if="saltwick"
            :to="saltwick"
            external
            icon="i-lucide-sailboat"
            label="Play at Saltwick"
            class="bg-sky-700 hover:bg-sky-800 dark:bg-primary dark:hover:bg-primary/90"
          />
          <UButton
            to="/found"
            icon="i-lucide-flag"
            label="Found a port"
            color="neutral"
            variant="outline"
          />
        </div>
      </div>

      <section
        aria-labelledby="chart-tenancy"
        class="max-w-xl border-l-2 border-primary pl-5"
      >
        <h2
          id="chart-tenancy"
          class="font-semibold text-highlighted"
        >
          How it works
        </h2>
        <p class="mt-2 text-muted">
          One Nuxt app serves every port. Each port is a tenant.
          <a
            :href="docsUrl('/')"
            class="font-medium whitespace-nowrap text-highlighted underline underline-offset-4"
          >Nuxt Tenancy</a> matches the hostname to the port.
        </p>
        <p
          v-if="saltwick && gullhaven"
          class="mt-2 text-muted"
        >
          Visit
          <a
            :href="saltwick"
            class="text-highlighted underline underline-offset-4"
          >Saltwick</a> and
          <a
            :href="gullhaven"
            class="text-highlighted underline underline-offset-4"
          >Gullhaven</a>. Notice the flags and languages, then compare tenant IDs in the ship’s log.
        </p>
        <div class="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1">
          <UButton
            to="/how-it-works"
            label="Take the one-minute tour"
            trailing-icon="i-lucide-arrow-right"
            color="neutral"
            variant="outline"
          />
          <UButton
            to="/leaks"
            label="Read the leak report"
            variant="link"
            class="px-0 text-sky-700 hover:text-sky-800 dark:text-primary dark:hover:text-sky-300"
          />
        </div>
      </section>
    </div>

    <SeaToday class="mt-8" />
    <figure class="mt-4">
      <SeaMap
        :ports="ports"
        title="The sea chart"
        linked
      />
      <figcaption class="mt-3 text-sm text-muted">
        The chart shows what each port produces. Sign on at a port to see its prices.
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
