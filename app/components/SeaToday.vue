<script setup lang="ts">
import type { TodayResponse } from '#shared/types/market'

/**
 * Today's event at sea, the same on every host. Rendered on the server into
 * the cached page: the event and its port are public, its effect on prices
 * is not.
 */
const { data: today } = await useFetch<TodayResponse>('/api/today', { key: 'today' })
const told = computed(() => {
  if (!today.value?.event)
    return null
  const { icon, text } = describeSeaEvent(today.value.event)
  // Told in the middle of a sentence: "Today at sea: a storm over Tidemoor."
  return { icon, text: text.charAt(0).toLowerCase() + text.slice(1) }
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
    <span><span class="font-medium text-highlighted">Today at sea:</span> {{ told.text }}.</span>
  </p>
</template>
