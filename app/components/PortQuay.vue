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
defineOgImage('Sea', { flag: flag.value, portId: props.port.id })
</script>

<template>
  <div>
    <div
      class="h-2 bg-(--flag)"
      aria-hidden="true"
    />
    <UContainer class="py-12 sm:py-16">
      <p class="text-sm font-medium tracking-wide text-muted uppercase">
        {{ $t('quay.kicker') }}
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

      <UButton
        class="mt-4"
        to="/tides"
        external
        icon="i-lucide-waves"
        :label="$t('tides.title')"
        variant="subtle"
      />

      <ClientOnly v-if="port.public.founded">
        <HarbourMasterNotice
          class="mt-6 max-w-2xl"
          :port="port"
        />
      </ClientOnly>

      <div class="mt-10 max-w-2xl">
        <ClientOnly>
          <CaptainPanel :port="port" />
          <template #fallback>
            <USkeleton class="h-56 w-full" />
          </template>
        </ClientOnly>
      </div>

      <section
        class="mt-10"
        aria-labelledby="quay-produces"
      >
        <h2
          id="quay-produces"
          class="font-semibold text-highlighted"
        >
          {{ $t('common.producedHere') }}
        </h2>
        <ul class="mt-3 flex flex-wrap gap-2">
          <li
            v-for="good in port.public.produces"
            :key="good"
          >
            <UBadge
              :icon="GOODS[good].icon"
              :label="$t(`goods.${good}`)"
              color="neutral"
              variant="soft"
              size="lg"
            />
          </li>
        </ul>
      </section>

      <section
        class="mt-10 max-w-2xl"
        aria-labelledby="quay-market"
      >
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

      <p
        v-if="chartUrl"
        class="mt-10"
      >
        <UButton
          :to="chartUrl"
          external
          icon="i-lucide-map"
          :label="$t('common.backToChart')"
          color="neutral"
          variant="outline"
        />
      </p>
    </UContainer>
  </div>
</template>
