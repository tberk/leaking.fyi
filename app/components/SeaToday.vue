<script setup lang="ts">
import type { TodayResponse } from '#shared/types/market'

/**
 * Today's event at sea, the same on every host. Rendered on the server into
 * the cached page: the event and its port are public, its effect on prices
 * is not.
 */
const { data: today } = await useFetch<TodayResponse>('/api/today', { key: 'today' })
const { t } = useI18n()
const told = computed(() => {
  const event = today.value?.event
  if (!event)
    return null
  // Told in the middle of a sentence: "Today at sea: a storm over Tidemoor."
  return { icon: SEA_EVENTS[event.kind].icon, text: t(`events.${event.kind}.inText`, { port: event.name }) }
})
</script>

<template>
  <p
    v-if="told && today?.event"
    class="flex items-start gap-2 text-sm text-default"
    data-testid="sea-today"
    :data-event="today.event.kind"
    :data-event-port="today.event.port"
  >
    <UIcon
      :name="told.icon"
      class="mt-0.5 size-4 shrink-0 text-muted"
      aria-hidden="true"
    />
    <i18n-t
      keypath="events.today"
      tag="span"
      scope="global"
    >
      <template #label>
        <span class="font-medium text-highlighted">{{ $t('events.todayLabel') }}</span>
      </template>
      <template #event>
        {{ told.text }}
      </template>
    </i18n-t>
  </p>
</template>
