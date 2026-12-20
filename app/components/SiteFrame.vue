<script setup lang="ts">
const tenant = useTenant()
const tenancy = useTenancy()
const { chartUrl } = useSeaLinks()
const { locale } = useI18n()

const route = useRoute()
const flag = useState('port-flag', () => tenant.value?.public.flag
  ?? (route.name === 'tides' ? null : useRequestEvent()?.context.tenant?.private.editableFlag))

const isApex = computed(() => tenancy.value?.state === 'apex')
const isOperator = computed(() => isOperatorHost(tenancy.value))

// A port's flag colours the page and its language names it from the first
// paint: the server renders both on <html>, so nothing changes on hydration.
// This frame wraps the error page too, which Nuxt renders in place of app.vue.
useHead(() => ({
  titleTemplate: title => title && title !== 'leaking.fyi' ? `${title} · leaking.fyi` : 'leaking.fyi',
  htmlAttrs: {
    lang: locale.value,
    ...tenant.value && { 'data-port': tenant.value.id, 'style': { '--flag': flag.value ?? '#0369a1' } },
  },
}))

// The leak report checks which host rendered this page.
const rendered = useState('rendered', () => ({
  host: tenancy.value?.host ?? '',
  at: new Date().toISOString(),
}))
</script>

<template>
  <div class="flex min-h-dvh flex-col">
    <header class="border-b border-default">
      <UContainer class="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-1 py-2 sm:gap-x-6">
        <div class="flex min-w-0 flex-1 flex-col items-start gap-x-2 sm:flex-row sm:items-center">
          <a
            v-if="chartUrl"
            :href="chartUrl"
            class="font-semibold text-highlighted"
          >leaking.fyi</a>
          <span
            v-else
            class="font-semibold text-highlighted"
          >leaking.fyi</span>
          <span
            v-if="isOperator || tenant"
            class="hidden text-dimmed sm:inline"
            aria-hidden="true"
          >/</span>
          <span v-if="isOperator">{{ OPERATOR_SITE.name }}</span>
          <span
            v-else-if="tenant"
            class="flex items-center gap-2"
          >
            <span
              class="size-3 shrink-0 rounded-sm bg-(--flag)"
              aria-hidden="true"
            />
            {{ tenant.public.name }}
          </span>
        </div>
        <nav
          v-if="isApex"
          class="order-last flex w-full items-center justify-between gap-4 text-sm sm:order-none sm:w-auto"
        >
          <NuxtLink
            to="/found"
            class="py-1 text-muted hover:text-highlighted"
          >
            Found
          </NuxtLink>
          <NuxtLink
            to="/captains"
            class="py-1 text-muted hover:text-highlighted"
          >
            Captains
          </NuxtLink>
          <NuxtLink
            to="/leaks"
            class="py-1 text-muted hover:text-highlighted"
          >
            Leaks
          </NuxtLink>
        </nav>
        <ShipLog />
      </UContainer>
    </header>

    <main class="flex-1">
      <slot />
    </main>

    <footer class="border-t border-default">
      <UContainer class="py-4 text-sm wrap-anywhere text-muted">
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
      </UContainer>
    </footer>
  </div>
</template>
