<script setup lang="ts">
const { data: ports } = await useFetch('/api/ports', { default: () => [] })
const { quayUrl } = usePortDirectory(ports)
const saltwick = computed(() => quayUrl('saltwick'))
const seeded = computed(() => ports.value.filter(port => !port.public.founded))
const island = computed(() => ports.value.find(port => port.id === 'farisle'))
const founded = computed(() => ports.value.filter(port => port.public.founded))

const paused = ref(false)
const listView = ref(false)
const enlarged = ref(false)

useSeoMeta({
  title: 'Nuxt Tenancy in action',
  description: SEA_SITE.description,
})
defineOgImage('Sea', { revision: useAppConfig().socialRevision })
</script>

<template>
  <div :class="{ 'motion-paused': paused }">
    <SeaHero v-model:paused="paused" />
    <TenantExample :ports="seeded" />
    <div class="border-b border-default">
      <UContainer class="sea-width py-8 lg:py-10">
        <CacheLeak>
          <NuxtLink
            to="/leaks#cache-leak"
            class="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-primary hover:underline sm:text-base"
          >
            Compare the code
            <UIcon name="i-lucide-arrow-right" />
          </NuxtLink>
        </CacheLeak>
      </UContainer>
    </div>
    <UContainer
      id="chart"
      class="sea-width pb-14"
    >
      <div class="chart-toolbar">
        <h2 class="flex items-center gap-3 text-highlighted">
          <UIcon
            name="i-lucide-ship-wheel"
            class="wheel"
          />
          Sea chart
        </h2>
        <SeaToday class="bulletin" />
        <div
          class="view-switch"
          role="group"
          aria-label="Chart view"
        >
          <button
            type="button"
            :aria-pressed="!listView"
            @click="listView = false"
          >
            <UIcon name="i-lucide-map" />
            Map
          </button>
          <button
            type="button"
            :aria-pressed="listView"
            @click="listView = true"
          >
            <UIcon name="i-lucide-list" />
            List
          </button>
        </div>
      </div>

      <div class="mb-5 flex flex-wrap items-center justify-between gap-4">
        <p class="max-w-lg text-muted">
          Want to try the game? Sign on at Saltwick, buy salt and sail to Gullhaven to sell it.
          Each port sets its own prices.
        </p>
        <div class="flex flex-wrap gap-2">
          <UButton
            v-if="saltwick"
            :to="saltwick"
            external
            icon="i-lucide-sailboat"
            label="Play at Saltwick"
          />
          <UButton
            to="/found"
            variant="outline"
            icon="i-lucide-flag"
            label="Found a port"
          />
          <UButton
            to="/captains"
            variant="ghost"
            icon="i-lucide-trophy"
            label="Captains"
          />
        </div>
      </div>
      <figure v-show="!listView">
        <div class="overflow-x-auto rounded-2xl">
          <SeaMap
            :ports="ports"
            title="The sea chart"
            :class="{ 'max-sm:min-w-[44rem]': enlarged }"
            linked
          />
        </div>
        <figcaption class="mt-3 flex items-center justify-between gap-3 text-sm text-muted">
          <span class="sm:hidden">{{ enlarged ? 'Swipe to explore the chart.' : 'Tap a port to visit its quay.' }}</span>
          <span class="hidden sm:inline">The chart shows what each port produces. Sign on at a port to see its prices.</span>
          <UButton
            class="min-h-11 shrink-0 sm:hidden"
            :icon="enlarged ? 'i-lucide-zoom-out' : 'i-lucide-zoom-in'"
            :label="enlarged ? 'Fit map' : 'Enlarge map'"
            :aria-label="enlarged ? 'Fit map to screen' : 'Enlarge map'"
            variant="outline"
            @click="enlarged = !enlarged"
          />
        </figcaption>
      </figure>

      <div v-show="listView">
        <ul class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <li
            v-for="port in seeded"
            :key="port.id"
          >
            <PortCard :port="port" />
          </li>
        </ul>
        <p
          v-if="island"
          class="mt-4 text-sm text-muted"
          data-testid="island-port"
          :data-port="island.id"
        >
          In production, Farisle serves two addresses. Its subdomain sends visitors to the quay and market on its own domain.
          On localhost it uses a single subdomain.
        </p>
      </div>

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
          Visitors choose the language when they create a port.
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
              {{ portLabel(port.public) }}
            </a>
          </li>
        </ul>
      </section>
    </UContainer>
  </div>
</template>

<style scoped>
.motion-paused { --motion: paused; }

.chart-toolbar {
  display: flex;
  align-items: center;
  gap: 1.5rem;
  padding-block: 2rem 1.25rem;
}

.chart-toolbar h2 {
  font-size: clamp(1.7rem, 2.6vw, 2.4rem);
  font-weight: 650;
  letter-spacing: -0.045em;
  margin-right: auto;
  white-space: nowrap;
}

.wheel { font-size: 1em; color: var(--ui-primary); }
.bulletin { font-size: 0.96rem; }
.bulletin :deep([aria-hidden]) { color: #d9612b; width: 1.15rem; height: 1.15rem; }
.bulletin :deep(.font-medium) { font-weight: 750; }

.view-switch {
  display: flex;
  padding: 3px;
  border: 1px solid var(--ui-border-accented);
  border-radius: 0.7rem;
}

.view-switch button {
  display: flex;
  align-items: center;
  gap: 0.42rem;
  font-size: 0.9rem;
  font-weight: 650;
  border-radius: 0.5rem;
  padding: 0.45rem 0.85rem;
  transition: background 180ms, color 180ms;
}

.view-switch span { font-size: 1.1rem; }
.view-switch button:hover { background: var(--ui-bg-elevated); }
.view-switch [aria-pressed="true"] { background: var(--ui-text-highlighted); color: var(--ui-bg); }

@media (width < 900px) {
  .chart-toolbar { flex-wrap: wrap; gap: 0.75rem; padding-block: 1.25rem 1rem; }
  .bulletin { width: 100%; order: 1; font-size: 0.88rem; }
  .view-switch button { font-size: 0.82rem; padding: 0.4rem 0.55rem; }
}

@media (width < 400px) {
  .chart-toolbar h2 { font-size: 1.45rem; gap: 0.4rem; }
  .view-switch button { gap: 0.25rem; padding-inline: 0.4rem; }
}
</style>
