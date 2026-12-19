<script setup lang="ts">
const props = defineProps<{ time: number, levelAfter: (hours: number) => number }>()
// One division = 3 hours. The observation sits one division from the left.
const y = (hours: number) => 100 - props.levelAfter(hours) * 20
const points = Array.from({ length: 121 }, (_, i) => `${i},${y(i / 10 - 3).toFixed(2)}`).join(' ')
const ticks = [-3, 0, 3, 6, 9]
const clock = (h: number) => new Date(props.time + h * 3_600_000).toISOString().slice(11, 16)
</script>

<template>
  <figure class="px-5 py-5 sm:px-8">
    <figcaption class="flex justify-between text-sm font-medium">
      {{ $t('tides.curve') }}
      <span class="font-normal text-muted">UTC</span>
    </figcaption>
    <div class="relative mt-3 ml-8 h-28 text-sky-600 sm:h-36 dark:text-sky-400">
      <span
        v-for="level in [4, 2, 0]"
        :key="level"
        class="absolute -left-8 -translate-y-1/2 text-xs text-muted"
        :style="{ top: `${100 - level * 20}%` }"
      >{{ level }} m</span>
      <svg
        viewBox="0 0 120 100"
        preserveAspectRatio="none"
        aria-hidden="true"
        class="size-full"
      >
        <defs>
          <linearGradient
            id="water"
            x2="0"
            y2="1"
          >
            <stop
              stop-color="currentColor"
              stop-opacity=".3"
            />
            <stop
              offset="1"
              stop-color="currentColor"
              stop-opacity=".04"
            />
          </linearGradient>
        </defs>
        <path
          d="M0 20H120 M0 60H120 M0 100H120 M60 0V100 M90 0V100"
          stroke="currentColor"
          stroke-opacity=".22"
          stroke-dasharray="3 4"
          vector-effect="non-scaling-stroke"
        />
        <polygon
          :points="`0,100 ${points} 120,100`"
          fill="url(#water)"
        />
        <polyline
          :points="points"
          stroke="currentColor"
          stroke-width="2.5"
          fill="none"
          vector-effect="non-scaling-stroke"
        />
      </svg>
      <div class="absolute inset-y-0 left-1/4 border-l border-current">
        <span
          class="absolute -left-px size-3 -translate-1/2 rounded-full bg-current ring-2 ring-default"
          :style="{ top: `${y(0)}%` }"
        />
      </div>
    </div>
    <div class="relative mt-2 ml-8 h-5 text-xs text-muted tabular-nums sm:text-sm">
      <span
        v-for="h in ticks"
        :key="h"
        class="absolute -translate-x-1/2 first:translate-x-0 last:-translate-x-full"
        :class="h === 0 && 'font-semibold text-highlighted'"
        :style="{ left: `${(h + 3) / 12 * 100}%` }"
      >{{ clock(h) }}</span>
    </div>
  </figure>
</template>
