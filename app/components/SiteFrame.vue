<script setup lang="ts">
const tenant = useTenant()
const tenancy = useTenancy()
const { homeUrl } = useSeaLinks()
const { locale } = useI18n()

const navigation = [
  { to: '/', label: 'Guide', icon: 'i-lucide-book-open' },
  { to: '/how-it-works', label: 'Code tour', icon: 'i-lucide-code-xml' },
  { to: '/leaks', label: 'Leak report', icon: 'i-lucide-droplets' },
  { to: '/#chart', label: 'Sea chart', icon: 'i-lucide-map' },
]

const route = useRoute()
const flag = useState('port-flag', () => tenant.value?.public.flag
  ?? (route.name === 'tides' ? null : useRequestEvent()?.context.tenant?.private.editableFlag))

const isApex = computed(() => tenancy.value?.state === 'apex')
const isOperator = computed(() => isOperatorHost(tenancy.value))

// A port's flag colours the page and its language names it from the first
// paint: the server renders both on <html>, so nothing changes on hydration.
// This frame wraps the error page too, which Nuxt renders in place of app.vue.
useHead(() => ({
  link: [{ rel: 'icon', href: '/compass.svg' }],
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
    <header class="masthead border-b border-default">
      <UContainer class="sea-width flex flex-wrap items-center justify-between gap-x-3">
        <div class="flex min-w-0 flex-1 items-center gap-3">
          <component
            :is="homeUrl ? 'a' : 'span'"
            :href="homeUrl"
            class="wordmark"
          >
            <img
              src="/compass.svg"
              width="42"
              height="42"
              alt=""
            >
            leaking.fyi
          </component>
          <span
            v-if="isOperator || tenant"
            class="hidden items-center gap-2 border-l border-default pl-3 font-semibold sm:flex"
          >
            <UIcon
              v-if="tenant"
              name="i-lucide-flag"
              class="size-4 bg-(--flag)"
            />
            {{ tenant?.public.name ?? OPERATOR_SITE.name }}
          </span>
        </div>
        <nav
          v-if="isApex"
          class="sea-nav"
        >
          <NuxtLink
            v-for="item in navigation"
            :key="item.to"
            :to="item.to"
            :external="item.to === '/#chart'"
          >
            <UIcon
              :name="item.icon"
              class="hidden size-4.5 xl:block"
            />
            {{ item.label }}
          </NuxtLink>
        </nav>
        <div class="flex justify-end sm:flex-1">
          <ShipLog />
        </div>
      </UContainer>
    </header>

    <main class="flex-1">
      <slot />
    </main>

    <footer class="border-t border-default">
      <UContainer class="sea-width flex items-center gap-3 py-6 text-sm wrap-anywhere text-muted">
        <UIcon
          name="i-lucide-waves"
          class="size-6 shrink-0"
        />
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
        <a
          :href="REPOSITORY_URL"
          class="ml-auto inline-flex shrink-0 items-center gap-2 font-medium hover:text-highlighted hover:underline"
          target="_blank"
          rel="noopener"
        >
          <UIcon name="i-lucide-code-xml" />
          GitHub
        </a>
      </UContainer>
    </footer>
  </div>
</template>
