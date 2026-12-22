<script setup lang="ts">
import type { PublicTenant } from '#tenancy'

const props = defineProps<{ port: PublicTenant }>()

const { chartUrl } = useSeaLinks()
const { t } = useI18n()

const description = () => t('quay.description', { port: props.port.public.name })
useSeoMeta({
  title: () => props.port.public.name,
  description,
  ogDescription: description,
})
// Even with the same flag, a new owner gets a fresh signed image URL.
const flag = useState<string>('port-flag')
defineOgImage('Sea', { revision: useAppConfig().socialRevision, flag: flag.value, portId: props.port.id })
</script>

<template>
  <div>
    <div
      class="h-1 bg-(--flag)"
      aria-hidden="true"
    />
    <UContainer class="sea-width grid grid-cols-1 gap-y-4 py-5 sm:gap-y-6 sm:py-12 lg:grid-cols-[3fr_2fr] lg:gap-x-12">
      <div class="flex flex-wrap items-center justify-between gap-2 self-center lg:block">
        <div>
          <p class="flex items-center gap-2 text-xs font-bold tracking-widest text-muted uppercase">
            <UIcon
              name="i-lucide-anchor"
              class="size-4 text-(--flag)"
            />
            <span>{{ $t('quay.kicker') }}</span>
            <span
              v-if="!port.public.founded"
              class="border-l border-accented pl-2 font-normal tracking-normal normal-case"
            >Tenant ID <code>{{ port.id }}</code></span>
          </p>
          <h1 class="mt-2 text-3xl font-bold text-highlighted sm:text-4xl">
            {{ port.public.name }}
          </h1>
          <p
            v-if="port.public.founded"
            class="mt-2 text-sm text-muted"
          >
            {{ $t('quay.founded') }}
          </p>
        </div>
        <UButton
          class="min-h-10 lg:mt-4"
          to="/tides"
          external
          icon="i-lucide-waves"
          :label="$t('tides.title')"
          variant="subtle"
        />
      </div>

      <QuayScene
        :port="port.public.founded ? undefined : port.id"
        class="mx-auto w-full max-w-64 sm:max-w-md"
      />

      <div class="min-w-0 space-y-6">
        <ClientOnly v-if="port.public.founded">
          <HarbourMasterNotice :port="port" />
        </ClientOnly>

        <ClientOnly>
          <CaptainPanel :port="port" />
          <template #fallback>
            <USkeleton class="h-56 w-full" />
          </template>
        </ClientOnly>
      </div>

      <div class="space-y-8">
        <section aria-labelledby="quay-produces">
          <h2
            id="quay-produces"
            class="font-semibold text-highlighted"
          >
            {{ $t('common.producedHere') }}
          </h2>
          <ul class="mt-3 flex flex-wrap gap-3">
            <li
              v-for="good in port.public.produces"
              :key="good"
              class="flex items-center gap-2.5 rounded-xl border border-default px-3 py-2 font-semibold"
            >
              <TradeGood
                :good="good"
                class="size-10"
              />
              {{ $t(`goods.${good}`) }}
            </li>
          </ul>
        </section>

        <section aria-labelledby="quay-market">
          <h2
            id="quay-market"
            class="font-semibold text-highlighted"
          >
            {{ $t('quay.market.title') }}
          </h2>
          <p class="mt-2 text-muted">
            {{ $t('quay.market.text') }}
          </p>
          <SeaToday class="mt-4" />
        </section>

        <p v-if="chartUrl">
          <UButton
            :to="chartUrl"
            external
            icon="i-lucide-map"
            :label="$t('common.backToChart')"
            color="neutral"
            variant="outline"
          />
        </p>
      </div>
    </UContainer>
  </div>
</template>
