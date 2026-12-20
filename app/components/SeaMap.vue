<script setup lang="ts">
import type { PublicTenant } from '#tenancy'
import type { Voyage } from '#shared/types/captains'
import type { ChartPoint } from '#shared/utils/harbour-office'

/**
 * The sea drawn as a chart: every port where its public data places it and,
 * when a captain's ship is given, the ship, docked at a port or at sea on the
 * route between two. Founded ports are drawn smaller than seeded ones, and
 * named where their names have room. For the harbour office, it can
 * also show the free anchorages and a port about to be founded on one, and
 * tell where it was tapped.
 */
const props = defineProps<{
  ports: (PublicTenant & { url: string })[]
  /** The chart's accessible title. */
  title: string
  /** Links each port to its quay when given. */
  linked?: boolean
  /** The port whose host this is, drawn with a ring. */
  here?: string
  /** The ship of the captain signed on at this host. */
  ship?: { port: string | null, voyage: Voyage | null } | null
  /** Free anchorages to draw, where a port can be founded. */
  anchorages?: ChartPoint[]
  /** A port about to be founded, drawn where it would lie. */
  planned?: { name: string, flag: string, chart: ChartPoint } | null
}>()

const emit = defineEmits<{
  /** Where on the chart it was tapped or clicked, in the chart's grid. */
  pick: [point: ChartPoint]
}>()

const titleId = useId()
const { t } = useI18n()
const svg = useTemplateRef('svg')

/**
 * Founded ports lie as close as the anchorages, so a founded port is named on
 * the chart only when no other founded port is close enough for the names to
 * run into each other. The others are named on hover, and on their own quay.
 */
const crowded = computed(() => {
  const founded = props.ports.filter(port => port.public.founded).map(port => ({ id: port.id, ...port.public.chart }))
  return new Set(founded
    .filter(port => founded.some(other => other.id !== port.id && Math.abs(other.x - port.x) < 110 && Math.abs(other.y - port.y) < 30))
    .map(port => port.id))
})

function isNamed(port: PublicTenant): boolean {
  return !crowded.value.has(port.id) || port.id === props.here || port.id === props.ship?.port
}

function onClick(event: MouseEvent) {
  const matrix = svg.value?.getScreenCTM()
  if (!matrix || !props.anchorages)
    return
  const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse())
  emit('pick', { x: point.x, y: point.y })
}

// The row of anchorages just south of a port falls under its goods.
// Put the new name below the marker there, leaving the goods readable.
const landmarks = computed(() => [CAPITAL, ...props.ports.filter(port => !port.public.founded).map(port => port.public.chart)])

function labelBelow(point: ChartPoint) {
  return landmarks.value.some(({ x, y }) =>
    Math.abs(point.x - x) < 145 && point.y - y >= 35 && point.y - y <= 95)
}

// Keep long names inside the chart at the outermost anchorages.
function labelOffset(x: number) {
  return Math.max(96, Math.min(904, x)) - x
}

const byId = computed(() => new Map(props.ports.map(port => [port.id, port])))

function describe(port: PublicTenant): string {
  const [first, second] = port.public.produces.map(good => t(`goodsInText.${good}`))
  return t('map.port', { port: port.public.name, first, second })
}

/** Where the ship is drawn, and the route it sails, if any. */
const shipMark = computed(() => {
  const ship = props.ship
  if (!ship)
    return null
  const docked = ship.port ? byId.value.get(ship.port) : undefined
  if (docked) {
    const { x, y } = docked.public.chart
    // A ship needs 58 units to the side and a further 26 for its badge.
    return { x: x + (x > 916 ? -58 : 58), y, route: null, label: t('map.shipDocked', { port: docked.public.name }) }
  }
  const from = ship.voyage && byId.value.get(ship.voyage.from)
  const to = ship.voyage && byId.value.get(ship.voyage.to)
  if (!from || !to)
    return null
  return {
    x: (from.public.chart.x + to.public.chart.x) / 2,
    y: (from.public.chart.y + to.public.chart.y) / 2,
    route: { from: from.public.chart, to: to.public.chart },
    label: t('map.shipAtSea', { from: from.public.name, to: to.public.name }),
  }
})
</script>

<template>
  <svg
    ref="svg"
    viewBox="0 0 1000 600"
    class="w-full rounded-lg border border-default"
    :class="anchorages && 'cursor-crosshair'"
    role="group"
    :aria-labelledby="titleId"
    @click="onClick"
  >
    <title :id="titleId">{{ title }}</title>
    <rect
      width="1000"
      height="600"
      class="fill-sky-50 dark:fill-sky-950"
    />
    <g
      aria-hidden="true"
      class="fill-none stroke-sky-200 dark:stroke-sky-900"
    >
      <path d="M100 0V600M200 0V600M300 0V600M400 0V600M500 0V600M600 0V600M700 0V600M800 0V600M900 0V600M0 100H1000M0 200H1000M0 300H1000M0 400H1000M0 500H1000" />
      <!-- Shoals along the margins leave the anchorage grid clear. -->
      <path
        d="M0 155Q29 128 25 86T78 41Q111 42 134 21T208 0H0ZM0 504Q36 511 44 547T131 578L211 600H0ZM1000 223Q955 253 967 299T951 387Q938 420 1000 447Z"
        class="fill-sky-100 dark:fill-sky-900"
      />
      <path d="M0 169Q41 133 35 89T80 52Q121 51 142 30T242 0M0 491Q44 500 54 544T128 567Q165 565 249 600M1000 209Q944 244 955 298T940 383Q925 428 1000 460" />
      <path
        d="M94 288q7 6 14 0t14 0t14 0m-34 9q7 6 14 0t14 0M358 498q7 6 14 0t14 0t14 0m-34 9q7 6 14 0t14 0M786 216q7 6 14 0t14 0t14 0m-34 9q7 6 14 0t14 0M596 58q7 6 14 0t14 0t14 0"
        stroke-width="2.5"
        stroke-linecap="round"
      />
    </g>
    <!-- Opaque sRGB facets avoid discoloured edges on the scaled chart. -->
    <g
      transform="translate(910 520)"
      class="text-[#03658c] dark:text-[#7dd3fc]"
      fill="currentColor"
      aria-hidden="true"
      data-testid="sea-map-compass"
    >
      <circle
        r="35"
        stroke="currentColor"
        stroke-width="1.5"
        class="fill-sky-50 dark:fill-sky-950"
      />
      <circle
        r="29"
        stroke="currentColor"
        stroke-width="4"
        stroke-dasharray="1 4.06"
        fill="none"
      />
      <path d="M-22-22L0-7L22-22L7 0L22 22L0 7L-22 22L-7 0Z" />
      <g
        v-for="angle in [0, 90, 180, 270]"
        :key="angle"
        :transform="`rotate(${angle})`"
      >
        <path d="M-8-8L0-46L8-8L0 0Z" />
        <path
          d="M0-46L8-8L0 0Z"
          class="fill-[#7ac5e3] dark:fill-[#16719b]"
        />
      </g>
      <circle
        r="4"
        class="fill-sky-50 dark:fill-sky-950"
      />
      <path
        d="M-5-51V-64L5-51V-64"
        stroke="currentColor"
        stroke-width="3"
        stroke-linejoin="round"
        fill="none"
      />
    </g>

    <g
      v-if="anchorages?.length"
      class="fill-sky-400/60 dark:fill-sky-600/70"
      aria-hidden="true"
      data-testid="sea-map-anchorages"
    >
      <circle
        v-for="spot in anchorages"
        :key="`${spot.x}-${spot.y}`"
        :cx="spot.x"
        :cy="spot.y"
        r="4"
      />
    </g>

    <g
      :transform="`translate(${CAPITAL.x} ${CAPITAL.y})`"
      role="img"
      :aria-label="$t('map.capital', { capital: SEA_ROOT_DOMAIN })"
      data-testid="sea-map-capital"
    >
      <rect
        x="-9"
        y="-9"
        width="18"
        height="18"
        rx="2"
        transform="rotate(45)"
        class="fill-neutral-700 dark:fill-neutral-300"
      />
      <rect
        x="-4"
        y="-4"
        width="8"
        height="8"
        transform="rotate(45)"
        class="fill-sky-50 dark:fill-sky-950"
      />
      <text
        y="34"
        text-anchor="middle"
        class="fill-neutral-700 text-[15px] font-medium dark:fill-neutral-300"
      >{{ SEA_ROOT_DOMAIN }}</text>
    </g>

    <line
      v-if="shipMark?.route"
      :x1="shipMark.route.from.x"
      :y1="shipMark.route.from.y"
      :x2="shipMark.route.to.x"
      :y2="shipMark.route.to.y"
      class="stroke-sky-500 dark:stroke-sky-400"
      stroke-width="3"
      stroke-dasharray="10 10"
      stroke-linecap="round"
      aria-hidden="true"
    />

    <component
      :is="linked ? 'a' : 'g'"
      v-for="port in ports"
      :key="port.id"
      :href="linked ? port.url : undefined"
      :aria-label="linked ? describe(port) : undefined"
      class="group"
      :data-port-link="linked ? port.id : undefined"
      :data-chart-port="port.id"
    >
      <g
        v-if="port.public.founded"
        :transform="`translate(${port.public.chart.x} ${port.public.chart.y})`"
      >
        <title>{{ port.public.name }}</title>
        <circle
          r="15"
          :fill="port.public.flag"
          opacity="0.15"
          class="transition-opacity group-hover:opacity-30"
        />
        <circle
          v-if="port.id === here"
          r="12"
          fill="none"
          :stroke="port.public.flag"
          stroke-width="2.5"
        />
        <rect
          x="-6"
          y="-6"
          width="12"
          height="12"
          rx="2"
          class="stroke-white"
          stroke-width="1.5"
          :fill="port.public.flag"
        />
        <text
          :x="labelOffset(port.public.chart.x)"
          :y="labelBelow(port.public.chart) ? 29 : -16"
          text-anchor="middle"
          class="fill-neutral-900 text-[16px] font-semibold transition-opacity dark:fill-neutral-100"
          :class="!isNamed(port) && 'opacity-0 group-hover:opacity-100 group-focus:opacity-100'"
        >{{ port.public.name }}</text>
      </g>
      <g
        v-else
        :transform="`translate(${port.public.chart.x} ${port.public.chart.y})`"
      >
        <circle
          r="29"
          :fill="port.public.flag"
          opacity="0.15"
          class="transition-opacity group-hover:opacity-30"
        />
        <circle
          v-if="port.id === here"
          r="27"
          fill="none"
          :stroke="port.public.flag"
          stroke-width="3"
        />
        <path
          d="M-9-18V13M-18 15Q-13 11-8 15T2 15T12 15"
          class="fill-none stroke-sky-900 dark:stroke-sky-100"
          stroke-width="3"
          stroke-linecap="round"
        />
        <path
          d="M-8-17C1-22 7-11 19-16L14-7L19 0C8 5 1-6-8-1Z"
          :fill="port.public.flag"
          class="stroke-white dark:stroke-sky-100"
          stroke-width="1.5"
        />
        <text
          y="-36"
          text-anchor="middle"
          class="fill-neutral-900 text-[30px] font-semibold sm:text-[22px] dark:fill-neutral-100"
        >{{ port.public.name }}</text>
        <text
          y="50"
          text-anchor="middle"
          class="fill-neutral-600 text-[20px] sm:text-[16px] dark:fill-neutral-300"
        >{{ port.public.produces.map(good => $t(`goods.${good}`)).join(' · ') }}</text>
      </g>
    </component>

    <g
      v-if="planned"
      :transform="`translate(${planned.chart.x} ${planned.chart.y})`"
      role="img"
      :aria-label="$t('map.planned', { port: planned.name })"
      data-testid="sea-map-planned"
      :data-chart-x="planned.chart.x"
      :data-chart-y="planned.chart.y"
    >
      <circle
        r="20"
        class="fill-white stroke-sky-800 dark:stroke-sky-200"
        stroke-width="2"
      />
      <circle
        r="14"
        fill="none"
        :stroke="planned.flag"
        stroke-width="2.5"
        stroke-dasharray="5 4"
      />
      <rect
        x="-7"
        y="-7"
        width="14"
        height="14"
        rx="2"
        :fill="planned.flag"
      />
      <text
        :x="labelOffset(planned.chart.x)"
        :y="labelBelow(planned.chart) ? 42 : -26"
        text-anchor="middle"
        class="fill-neutral-900 stroke-sky-50 text-[22px] font-bold dark:fill-neutral-100 dark:stroke-sky-950"
        stroke-width="5"
        paint-order="stroke"
      >{{ planned.name }}</text>
    </g>

    <g
      v-if="shipMark"
      :transform="`translate(${shipMark.x} ${shipMark.y})`"
      role="img"
      :aria-label="shipMark.label"
      data-testid="sea-map-ship"
    >
      <title>{{ shipMark.label }}</title>
      <circle
        r="24"
        class="fill-white stroke-sky-500 dark:fill-neutral-900 dark:stroke-sky-400"
        stroke-width="2.5"
      />
      <path
        d="M-14 3 H14 L9 12 H-9 Z"
        class="fill-neutral-800 dark:fill-neutral-100"
      />
      <path
        d="M-1 -15 V1 H-11 Z"
        class="fill-neutral-800 dark:fill-neutral-100"
      />
      <path
        d="M2 -12 V1 H10 Z"
        class="fill-neutral-500 dark:fill-neutral-400"
      />
    </g>
  </svg>
</template>
