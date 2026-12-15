<script setup lang="ts">
import type { LedgerEntry } from '#shared/types/market'

/**
 * Trades of a port's ledger, the newest first, without the captains who made
 * them. `withDay` shows the day of each trade too, for a ledger that reaches
 * back past today.
 */
const props = defineProps<{
  entries: LedgerEntry[]
  withDay?: boolean
}>()

function formatTime(iso: string): string {
  return props.withDay ? `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC` : `${iso.slice(11, 16)} UTC`
}
</script>

<template>
  <ol class="divide-y divide-default rounded-md border border-default text-sm">
    <li
      v-for="entry in entries"
      :key="entry.id"
      class="flex items-center justify-between gap-4 px-3 py-2"
      :data-ledger-port="entry.port"
    >
      <span class="flex items-center gap-2">
        <UIcon
          :name="GOODS[entry.good].icon"
          class="size-4 shrink-0 text-muted"
          aria-hidden="true"
        />
        {{ entry.side === 'buy' ? 'Bought' : 'Sold' }} {{ entry.units }} {{ GOODS[entry.good].name.toLowerCase() }}
        for {{ entry.total }} coins
      </span>
      <time
        class="shrink-0 font-mono text-xs text-dimmed"
        :datetime="entry.at"
      >{{ formatTime(entry.at) }}</time>
    </li>
  </ol>
</template>
