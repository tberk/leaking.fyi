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

// Nudge a name away from a neighbouring island, without pushing it off the chart.
function labelOffset(point: ChartPoint) {
  const neighbour = landmarks.value.find(({ x, y }) =>
    Math.abs(point.x - x) < 125 && Math.abs(point.y - y) < 60)
  const offset = neighbour ? Math.sign(point.x - neighbour.x) * 40 : 0
  return Math.max(96, Math.min(904, point.x + offset)) - point.x
}

const byId = computed(() => new Map(props.ports.map(port => [port.id, port])))

function describe(port: PublicTenant): string {
  const [first, second] = port.public.produces.map(good => t(`goodsInText.${good}`))
  return t('map.port', { port: portLabel(port.public), first, second })
}

/** Where the ship is drawn, and the route it sails, if any. */
const shipMark = computed(() => {
  const ship = props.ship
  if (!ship)
    return null
  const docked = ship.port ? byId.value.get(ship.port) : undefined
  if (docked) {
    const { x, y } = docked.public.chart
    // Keep the 26-unit badge above the wide nameplates and inside the chart.
    return {
      x: x + (x > 916 ? -58 : 58),
      y: docked.public.founded ? y : y - 22,
      route: null,
      label: t('map.shipDocked', { port: docked.public.name }),
    }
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
    class="sea-map w-full"
    :class="anchorages && 'cursor-crosshair'"
    role="group"
    :aria-labelledby="titleId"
    @click="onClick"
  >
    <title :id="titleId">{{ title }}</title>
    <g
      aria-hidden="true"
      fill="none"
    >
      <path
        d="M100 0V600M200 0V600M300 0V600M400 0V600M500 0V600M600 0V600M700 0V600M800 0V600M900 0V600M0 100H1000M0 200H1000M0 300H1000M0 400H1000M0 500H1000"
        stroke="#16767c"
        opacity=".16"
      />
      <path
        v-if="linked"
        d="M240 190Q287 74 430 110Q567 56 690 140Q788 50 900 80Q977 200 830 330Q738 379 600 290Q593 389 520 430Q332 553 150 440Q94 278 240 190Q335 300 480 300M690 140Q733 236 600 290M430 110Q367 211 480 300M150 440Q295 447 480 300M520 430Q713 513 830 330"
        stroke="#176274"
        stroke-width="1.8"
        stroke-linecap="round"
        stroke-dasharray="4 7"
        opacity=".6"
      />
      <g
        v-if="linked"
        class="merchant"
      >
        <FishingBoat transform="scale(.68) translate(-89 -109)" />
      </g>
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
      class="fill-[#12637b]/75"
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
      <image
        href="/art/capital.webp"
        x="-45"
        y="-43"
        width="90"
        height="59"
      />
      <text
        y="31"
        text-anchor="middle"
        class="capital"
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
        <title>{{ portLabel(port.public) }}</title>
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
          :x="labelOffset(port.public.chart)"
          :y="labelBelow(port.public.chart) ? 29 : -16"
          text-anchor="middle"
          class="fill-neutral-900 stroke-sky-50 text-[16px] font-semibold transition-opacity"
          stroke-width="3"
          paint-order="stroke"
          :class="!isNamed(port) && 'opacity-0 group-hover:opacity-100 group-focus:opacity-100'"
        >{{ port.public.name }}</text>
      </g>
      <g
        v-else
        :transform="`translate(${port.public.chart.x} ${port.public.chart.y})`"
      >
        <ellipse
          v-if="port.id === here"
          rx="58"
          ry="27"
          fill="none"
          :stroke="port.public.flag"
          stroke-width="3"
        />
        <image
          :href="`/art/${port.id}.webp`"
          x="-58"
          y="-58"
          width="116"
          height="76"
          class="landmark"
        />
        <g transform="translate(-41 -25)">
          <path
            d="M0 12V-17"
            stroke="#163348"
            stroke-width="2"
          />
          <path
            d="M1-17Q9-19 22-14L17-9L21-4Q8-8 1-5Z"
            :fill="port.public.flag"
            stroke="#fff9e8"
            stroke-width="1.2"
          />
        </g>
        <rect
          x="-55"
          y="10"
          width="110"
          height="25"
          rx="5"
          class="nameplate"
        />
        <text
          y="28"
          text-anchor="middle"
          class="name"
        >{{ port.public.name }}</text>
        <text
          y="52"
          text-anchor="middle"
          class="goods"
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
        :x="labelOffset(planned.chart)"
        :y="labelBelow(planned.chart) ? 42 : -26"
        text-anchor="middle"
        class="fill-neutral-900 stroke-sky-50 text-[22px] font-bold"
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

<style scoped>
.sea-map {
  background:
    linear-gradient(160deg, transparent 10%, #50aaff59 90%),
    #ace6de url("/art/waters.webp") center / cover;
  border: 1px solid #6aa9ab;
  border-radius: 1rem;
  color: var(--navy);
}

.nameplate {
  fill: #fff9e9;
  stroke: #234855;
  stroke-width: 1;
  transition: fill 200ms;
}

.name, .capital {
  font: 680 17px var(--font-display);
  letter-spacing: -0.5px;
  fill: var(--navy);
}

.goods, .capital {
  fill: #123849;
  paint-order: stroke;
  stroke: #b6e4e6;
  stroke-width: 4px;
  stroke-linejoin: round;
}

.goods { font-size: 14px; font-weight: 650; }
.landmark { transition: transform 230ms ease-out; }
a:is(:hover, :focus-visible) .landmark { transform: translateY(-4px); }
a:is(:hover, :focus-visible) .nameplate { fill: var(--navy); }
a:is(:hover, :focus-visible) .name { fill: white; }

.merchant {
  offset-path: path("M240 190Q287 74 430 110Q567 56 690 140Q788 50 900 80");
  offset-rotate: 0deg;
  offset-anchor: 0 0;
  offset-distance: 14%;
  animation: sail 48s -7s linear infinite;
  animation-play-state: var(--motion, running);
}

@keyframes sail {
  from { offset-distance: 0%; }
  to { offset-distance: 100%; }
}

@media (width < 640px) {
  .nameplate { transform: scale(1.44, 1.28) translateY(-3px); }
  .name { font-size: 26px; }
  .goods { font-size: 20px; transform: translateY(6px); }
  .capital { font-size: 19px; transform: translate(-24px, 0); }
}

/* Use the extra space between islands on the linked chart. The harbour
   office reserves this space for the anchorage picker. */
@media (width < 480px) {
  a .nameplate { transform: scale(1.7, 1.55) translateY(-4px); }
  a .name { font-size: 31px; transform: translateY(10px); }
  a .goods { font-size: 23px; transform: translateY(17px); }
}
</style>
