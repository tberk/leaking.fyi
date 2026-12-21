<script setup lang="ts">
import type { PublicTenant } from '#tenancy'

const props = defineProps<{ port: PublicTenant & { url: string } }>()
const address = computed(() => new URL(props.port.url).host)
</script>

<template>
  <a
    :href="port.url"
    class="block rounded-lg border border-default p-4 transition-colors hover:bg-elevated"
  >
    <span class="flex items-center gap-2 font-semibold text-highlighted">
      <span
        class="size-3 rounded-sm"
        :style="{ backgroundColor: port.public.flag }"
        aria-hidden="true"
      />
      {{ port.public.name }}
    </span>
    <span class="mt-1 block font-mono text-xs text-dimmed">{{ address }}</span>
    <span class="mt-3 flex flex-wrap gap-2">
      <UBadge
        v-for="good in port.public.produces"
        :key="good"
        :icon="GOODS[good].icon"
        :label="$t(`goods.${good}`)"
        color="neutral"
        variant="soft"
      />
    </span>
  </a>
</template>
