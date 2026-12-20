<script setup lang="ts">
definePageMeta({ tenancy: 'tenant' })

const port = useRequiredTenant()
const { t, locale } = useI18n()
const host = useRequestURL().host
const { data: observation } = await useAsyncData('tide', async () => ({
  port: port.id,
  host,
  at: new Date().toISOString(),
  id: crypto.randomUUID(),
}))
const mark = observation.value!
const time = Date.parse(mark.at)
const tide = tideAt(mark.port, time)
const direction = tide.rising ? 'rising' : 'falling'
const saying = tide.knots < 0.2 ? 'slack' : direction
const number = new Intl.NumberFormat(locale.value, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const clock = (ms: number) => new Date(ms).toISOString().slice(11, 16)

const title = () => `${t('tides.title')} · ${port.public.name}`
const description = () => t('tides.note')
useSeoMeta({ title, description, ogTitle: title, ogDescription: description })
</script>

<template>
  <div>
    <div
      class="h-2 bg-(--flag)"
      aria-hidden="true"
    />
    <UContainer
      class="max-w-4xl py-8 sm:py-12"
      :data-tide-port="mark.port"
      :data-tide-host="mark.host"
      :data-tide-at="mark.at"
      :data-tide-id="mark.id"
    >
      <div class="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p class="text-sm font-medium tracking-wide text-muted uppercase">
            {{ port.public.name }}
          </p>
          <h1 class="mt-1 text-3xl font-bold text-highlighted sm:text-4xl">
            {{ $t('tides.title') }}
          </h1>
        </div>
        <time
          :datetime="mark.at"
          class="text-sm text-muted tabular-nums"
        >{{ $t('tides.observed') }} {{ mark.at.slice(11, 19) }} UTC</time>
      </div>

      <section class="mt-6 overflow-hidden rounded-xl border border-default">
        <div class="relative flex min-h-40 flex-col justify-center bg-sky-50 px-5 py-6 sm:px-8 dark:bg-sky-950">
          <TideBeacon class="absolute right-0 bottom-0 w-1/3 max-w-72" />
          <div class="relative max-w-[68%]">
            <h2 class="flex items-center gap-2 text-xl font-semibold text-sky-900 sm:text-2xl dark:text-sky-100">
              <UIcon
                :name="tide.rising ? 'i-lucide-trending-up' : 'i-lucide-trending-down'"
                class="size-6 shrink-0"
              />
              {{ $t(`tides.${direction}`) }}
            </h2>
            <p class="mt-2 text-sm text-sky-900 sm:text-base dark:text-sky-200">
              {{ $t(`tides.watch.${saying}`) }}
            </p>
          </div>
        </div>

        <dl class="grid grid-cols-3 divide-x divide-default border-y border-default py-5 text-center">
          <div
            v-for="item in [
              { label: 'level', value: number.format(tide.metres), unit: 'm' },
              { label: 'high', value: clock(tide.nextHigh), unit: 'UTC' },
              { label: 'current', value: number.format(tide.knots), unit: 'kn' },
            ]"
            :key="item.label"
            class="flex flex-col justify-between gap-1 px-1"
          >
            <dt class="text-xs text-muted sm:text-sm">
              {{ $t(`tides.${item.label}`) }}
            </dt>
            <dd class="text-lg font-semibold text-highlighted tabular-nums sm:text-2xl">
              {{ item.value }} <span class="text-xs font-normal text-muted sm:text-base">{{ item.unit }}</span>
            </dd>
          </div>
        </dl>
        <TideCurve
          :time="time"
          :level-after="tide.levelAfter"
        />
      </section>
      <p class="mt-4 text-sm text-muted">
        {{ $t('tides.note') }}
      </p>
      <UButton
        class="mt-6"
        to="/"
        external
        icon="i-lucide-anchor"
        color="neutral"
        variant="outline"
        :label="$t('common.backToQuay')"
      />
    </UContainer>
  </div>
</template>
