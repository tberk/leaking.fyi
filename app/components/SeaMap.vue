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
  ports: PublicTenant[]
  /** The chart's accessible title. */
  title: string
  /** Links each port to its quay when given. */
  portUrl?: (port: PublicTenant) => string | null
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

const latitudes = [100, 200, 300, 400, 500]
const longitudes = [100, 200, 300, 400, 500, 600, 700, 800, 900]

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
  if (docked)
    return { x: docked.public.chart.x + 58, y: docked.public.chart.y, route: null, label: t('map.shipDocked', { port: docked.public.name }) }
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
      class="stroke-sky-200 dark:stroke-sky-900"
      stroke-width="1"
      aria-hidden="true"
    >
      <line
        v-for="y in latitudes"
        :key="`lat-${y}`"
        x1="0"
        :y1="y"
        x2="1000"
        :y2="y"
      />
      <line
        v-for="x in longitudes"
        :key="`lon-${x}`"
        :x1="x"
        y1="0"
        :x2="x"
        y2="600"
      />
    </g>
    <g
      transform="translate(910 520)"
      class="fill-sky-300 stroke-sky-300 dark:fill-sky-800 dark:stroke-sky-800"
      aria-hidden="true"
    >
      <circle
        r="34"
        fill="none"
        stroke-width="1.5"
      />
      <path d="M0 -44 L7 0 L0 44 L-7 0 Z" />
      <path
        d="M-44 0 L0 -7 L44 0 L0 7 Z"
        opacity="0.6"
      />
      <text
        y="-50"
        text-anchor="middle"
        class="stroke-none text-[14px] font-semibold"
      >N</text>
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
      :is="portUrl ? 'a' : 'g'"
      v-for="port in ports"
      :key="port.id"
      :href="portUrl?.(port) ?? undefined"
      :aria-label="portUrl ? describe(port) : undefined"
      class="group"
      :data-port-link="portUrl ? port.id : undefined"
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
          :fill="port.public.flag"
        />
        <text
          y="-16"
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
          r="26"
          :fill="port.public.flag"
          opacity="0.15"
          class="transition-opacity group-hover:opacity-30"
        />
        <circle
          v-if="port.id === here"
          r="18"
          fill="none"
          :stroke="port.public.flag"
          stroke-width="3"
        />
        <circle
          r="9"
          :fill="port.public.flag"
        />
        <text
          y="-36"
          text-anchor="middle"
          class="fill-neutral-900 text-[22px] font-semibold dark:fill-neutral-100"
        >{{ port.public.name }}</text>
        <text
          y="50"
          text-anchor="middle"
          class="fill-neutral-600 text-[15px] dark:fill-neutral-400"
        >{{ port.public.produces.map(good => $t(`goods.${good}`)).join(' · ') }}</text>
      </g>
    </component>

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
        r="3"
      />
    </g>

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
        :fill="planned.flag"
        opacity="0.2"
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
        y="-26"
        text-anchor="middle"
        class="fill-neutral-900 text-[18px] font-semibold dark:fill-neutral-100"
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
