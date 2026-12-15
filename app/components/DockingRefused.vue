<script setup lang="ts">
import type { DockingRefusalNotice } from '#shared/types/captains'

/**
 * What `/dock` says when it turns a docking ticket away, or `/harbour-master`
 * a founding ticket, and the way back.
 */
const props = defineProps<{ refusal: DockingRefusalNotice }>()

const { data: ports } = await useFetch('/api/ports', { key: 'ports', default: () => [] })
const { portUrl, chartUrl } = useSeaLinks()

const from = computed(() => {
  const port = ports.value.find(candidate => candidate.id === props.refusal.from)
  const url = port && portUrl(port.id)
  return port && url ? { name: port.public.name, url } : null
})

// Each refusal has a text of its own, a founding ticket's under `founding`.
const { t } = useI18n()
const reason = computed(() => t(`turnedAway.${props.refusal.founding ? 'founding' : 'docking'}.${props.refusal.docking}`))
</script>

<template>
  <div data-testid="docking-refused">
    <h1
      class="mt-2 text-3xl font-bold text-highlighted sm:text-4xl"
      data-testid="error-title"
    >
      {{ $t('turnedAway.title') }}
    </h1>
    <p
      class="mt-4 max-w-xl text-lg text-muted"
      :data-reason="refusal.docking"
      :data-founding="refusal.founding ? '' : undefined"
    >
      {{ reason }}
    </p>
    <div class="mt-8 flex flex-wrap gap-3">
      <UButton
        v-if="from"
        :to="from.url"
        external
        icon="i-lucide-arrow-left"
        :label="$t('turnedAway.back', { port: from.name })"
      />
      <UButton
        v-if="chartUrl"
        :to="chartUrl"
        external
        icon="i-lucide-map"
        :label="$t('common.toChart')"
        :color="from ? 'neutral' : 'primary'"
        :variant="from ? 'outline' : 'solid'"
      />
    </div>
  </div>
</template>
