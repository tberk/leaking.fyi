<script setup lang="ts">
import type { PublicTenant } from '#tenancy'

const props = defineProps<{ port: PublicTenant & { url: string } }>()
const address = computed(() => new URL(props.port.url).host)
</script>

<template>
  <a
    :href="port.url"
    class="group block h-full overflow-hidden rounded-xl border border-default transition-shadow hover:shadow-md"
  >
    <span class="landscape flex justify-center py-3">
      <img
        :src="`/art/${port.id}.webp`"
        alt=""
        loading="lazy"
        width="168"
        height="110"
        class="transition-transform group-hover:scale-105"
      >
    </span>
    <span class="block p-4">
      <span class="flex items-center gap-2 font-display text-xl font-semibold text-highlighted">
        <UIcon
          name="i-lucide-flag"
          :style="{ color: port.public.flag }"
          class="size-4"
        />
        {{ port.public.name }}
        <UIcon
          name="i-lucide-arrow-up-right"
          class="ml-auto size-4"
        />
      </span>
      <span class="mt-1 block font-mono text-xs wrap-anywhere text-dimmed">{{ address }}</span>
      <span class="mt-3 flex flex-wrap gap-2">
        <span
          v-for="good in port.public.produces"
          :key="good"
          class="flex items-center gap-1.5 text-sm font-medium"
        >
          <TradeGood
            :good="good"
            class="size-7"
          />
          {{ $t(`goods.${good}`) }}
        </span>
      </span>
    </span>
  </a>
</template>

<style scoped>
.landscape { background: #ace6de url("/art/waters.webp") center / cover; }
</style>
