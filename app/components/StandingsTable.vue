<script setup lang="ts">
import type { CaptainsTable } from '#shared/types/scores'

/** One day of the captains' table: rank, generated name, coins, and when they were reached. */
const props = defineProps<{
  table: CaptainsTable
  title: string
  /** Says when the table is empty. */
  empty: string
}>()

const headingId = useId()
const more = computed(() => props.table.captains - props.table.entries.length)
</script>

<template>
  <section
    class="paper-panel p-4 sm:p-6"
    :aria-labelledby="headingId"
    :data-day="table.day"
  >
    <div class="flex flex-wrap items-baseline justify-between gap-4">
      <h2
        :id="headingId"
        class="text-lg font-semibold text-highlighted"
      >
        {{ title }}
      </h2>
      <time
        :datetime="table.day"
        class="font-mono text-sm text-muted"
      >{{ table.day }}</time>
    </div>

    <table
      v-if="table.entries.length"
      class="mt-3 w-full table-fixed text-left text-sm"
    >
      <thead class="border-b border-default text-muted">
        <tr>
          <th
            scope="col"
            class="w-10 py-2 pr-2 font-medium"
          >
            <span aria-hidden="true">#</span><span class="sr-only">Place</span>
          </th>
          <th
            scope="col"
            class="py-2 pr-2 font-medium"
          >
            Captain
          </th>
          <th
            scope="col"
            class="w-16 py-2 pr-2 text-right font-medium"
          >
            Coins
          </th>
          <th
            scope="col"
            class="w-16 py-2 text-right font-medium"
          >
            <abbr
              title="When the captain reached the coins, which settles a tie"
              class="no-underline"
            >Since</abbr>
          </th>
        </tr>
      </thead>
      <tbody class="divide-y divide-default">
        <tr
          v-for="entry in table.entries"
          :key="entry.rank"
          data-testid="standing"
          :data-rank="entry.rank"
        >
          <td class="py-2.5 pr-2 tabular-nums text-muted">
            {{ entry.rank }}
          </td>
          <th
            scope="row"
            class="truncate py-2.5 pr-2 font-medium text-highlighted"
            data-testid="standing-name"
          >
            {{ entry.name }}
          </th>
          <td
            class="py-2.5 pr-2 text-right font-semibold tabular-nums text-highlighted"
            data-testid="standing-coins"
          >
            {{ entry.coins }}
          </td>
          <td class="py-2.5 text-right font-mono text-xs text-muted">
            <time :datetime="entry.at">{{ entry.at.slice(11, 16) }}</time>
          </td>
        </tr>
      </tbody>
    </table>
    <p
      v-else
      class="mt-3 rounded-lg border border-dashed border-default px-4 py-6 text-center text-sm text-muted"
    >
      {{ empty }}
    </p>

    <p
      v-if="more > 0"
      class="mt-3 text-sm text-muted"
    >
      And {{ more }} more {{ more === 1 ? 'captain' : 'captains' }}.
    </p>
  </section>
</template>
