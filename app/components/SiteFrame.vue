<script setup lang="ts">
const tenant = useTenant()
const tenancy = useTenancy()
const { chartUrl } = useSeaLinks()
const { locale } = useI18n()

// The operator host resolves to the apex state too, but is a reserved
// subdomain, which is not served the apex's pages.
const isApex = computed(() => tenancy.value?.state === 'apex' && !tenancy.value.reserved)
const isOperator = computed(() => isOperatorHost(tenancy.value))

// A port's flag colours the page and its language names it from the first
// paint: the server renders both on <html>, so nothing changes on hydration.
// This frame wraps the error page too, which Nuxt renders in place of app.vue.
useHead(() => ({
  titleTemplate: title => title && title !== 'leaking.fyi' ? `${title} · leaking.fyi` : 'leaking.fyi',
  htmlAttrs: {
    lang: locale.value,
    ...tenant.value && { 'data-port': tenant.value.id, 'style': { '--flag': tenant.value.public.flag } },
  },
}))

// When and for which host this page was rendered on the server: its place,
// with the path prefix of a port in the bay, which shares its host with the
// apex. A cached page keeps the mark of the render it came from, which is
// what the leak report reads to tell whose cache entry a response came from.
const rendered = useState('rendered', () => ({
  host: tenancy.value ? placeOf(tenancy.value) : '',
  at: new Date().toISOString(),
}))
</script>

<template>
  <div class="flex min-h-dvh flex-col">
    <header class="border-b border-default">
      <UContainer class="flex h-14 items-center justify-between gap-4">
        <div class="flex min-w-0 items-center gap-2">
          <a
            v-if="chartUrl"
            :href="chartUrl"
            class="font-semibold text-highlighted"
          >leaking.fyi</a>
          <span
            v-else
            class="font-semibold text-highlighted"
          >leaking.fyi</span>
          <template v-if="isOperator">
            <span
              class="text-dimmed"
              aria-hidden="true"
            >/</span>
            <span class="truncate">Harbourmaster</span>
          </template>
          <template v-else-if="tenant">
            <span
              class="text-dimmed"
              aria-hidden="true"
            >/</span>
            <span class="flex min-w-0 items-center gap-2">
              <span
                class="size-3 shrink-0 rounded-sm bg-(--flag)"
                aria-hidden="true"
              />
              <span class="truncate">{{ tenant.public.name }}</span>
            </span>
          </template>
        </div>
        <nav
          v-if="isApex"
          class="flex items-center gap-4 text-sm"
        >
          <NuxtLink
            to="/found"
            class="text-muted hover:text-highlighted"
          >
            Found
          </NuxtLink>
          <NuxtLink
            to="/captains"
            class="text-muted hover:text-highlighted"
          >
            Captains
          </NuxtLink>
          <NuxtLink
            to="/leaks"
            class="text-muted hover:text-highlighted"
          >
            Leaks
          </NuxtLink>
        </nav>
      </UContainer>
    </header>

    <main class="flex-1">
      <slot />
    </main>

    <footer class="border-t border-default">
      <UContainer class="flex flex-wrap items-center justify-between gap-4 py-4 text-sm text-muted">
        <p
          data-testid="rendered"
          :data-rendered-host="rendered.host"
          :data-rendered-at="rendered.at"
        >
          <i18n-t
            keypath="frame.rendered"
            scope="global"
          >
            <template #host>
              <span class="font-mono">{{ rendered.host || $t('frame.noHost') }}</span>
            </template>
            <template #time>
              <time :datetime="rendered.at">{{ rendered.at.slice(11, 19) }} UTC</time>
            </template>
          </i18n-t>
        </p>
        <ShipLog />
      </UContainer>
    </footer>
  </div>
</template>
