<script setup lang="ts">
import type { FoundingRefusal, FoundingRequest, FoundingResponse, HarbourOfficeStatus } from '#shared/types/harbour-office'
import type { ChartPoint, PortLanguage } from '#shared/utils/harbour-office'
import type { GoodId } from '#shared/utils/goods'

// The harbour office, on the apex only: a port gets the 404.
definePageMeta({ tenancy: 'apex' })

useSeoMeta({
  title: 'Found a port',
  description: 'Found a port of your own on leaking.fyi: a name, a spot on the chart, its goods, its flag and its harbour fee.',
})

const { data: ports, refresh: refreshPorts } = await useFetch('/api/ports', { key: 'ports', default: () => [] })
const { data: office, refresh: refreshOffice } = await useFetch<HarbourOfficeStatus>('/api/harbour-office')
const { portUrl } = useSeaLinks()

const seeded = computed(() => ports.value.filter(port => !port.public.founded).map(port => port.public.chart))
const founded = computed(() => ports.value.filter(port => port.public.founded).map(port => port.public.chart))
const free = computed(() => freeAnchorages(seeded.value, founded.value))
/** Names known to be taken: every port on the chart, and any the office said were taken. */
const takenNames = ref(new Set<string>())
const taken = computed(() => new Set([...takenNames.value, ...ports.value.map(port => port.id)]))

function pickAtRandom<T>(items: readonly T[]): T | undefined {
  return items.length ? items[cryptoRandomIndex(items.length)] : undefined
}

function randomGoods(): { produces: GoodId[], wants: GoodId[] } {
  const goods = Object.keys(GOODS) as GoodId[]
  const drawn: GoodId[] = []
  while (drawn.length < FOUNDED_PORT_GOODS * 2) {
    const good = pickAtRandom(goods.filter(other => !drawn.includes(other)))!
    drawn.push(good)
  }
  return { produces: drawn.slice(0, FOUNDED_PORT_GOODS), wants: drawn.slice(FOUNDED_PORT_GOODS) }
}

// A port is offered whole, with every pick drawn at random, and the founder
// changes what they like. Drawn on the server and kept for the browser, so
// the page hydrates with the same picks.
const founding = useState('founding', () => ({
  name: rerollPortName('', taken.value),
  chart: pickAtRandom(free.value) ?? null,
  ...randomGoods(),
  flag: pickAtRandom(Object.keys(FLAG_COLOURS))!,
  language: 'en' as PortLanguage,
  fee: 5,
}))

const busy = ref(false)
const failure = ref<string | null>(null)

const host = computed(() => {
  const url = portUrl(founding.value.name)
  return url ? new URL(url).host : founding.value.name
})
const name = computed(() => displayPortName(founding.value.name))
const planned = computed(() => founding.value.chart && { name: name.value, flag: founding.value.flag, chart: founding.value.chart })
const languages = Object.entries(PORT_LANGUAGES).map(([value, label]) => ({ value, label }))
const ready = computed(() => !!founding.value.chart
  && founding.value.produces.length === FOUNDED_PORT_GOODS
  && founding.value.wants.length === FOUNDED_PORT_GOODS)

// A good the port produces is not one it wants, and the other way round.
watch(() => founding.value.produces, (produces) => {
  founding.value.wants = founding.value.wants.filter(good => !produces.includes(good))
})

function rerollName() {
  founding.value.name = rerollPortName(founding.value.name, taken.value)
}

function rerollSpot() {
  const others = free.value.filter(spot => spot.x !== founding.value.chart?.x || spot.y !== founding.value.chart?.y)
  founding.value.chart = pickAtRandom(others) ?? founding.value.chart
}

function anchorAt(point: ChartPoint) {
  founding.value.chart = nearestSpot(free.value, point) ?? founding.value.chart
}

const FAILURES: Record<FoundingRefusal, string> = {
  'closed': 'The harbour office is closed, and founds no port for now.',
  'full': `The sea holds ${FOUNDED_PORTS_LIMIT} founded ports, as many as it may. Try again when one has gone.`,
  'name-taken': 'Another port took that name first. Here is another.',
  'spot-taken': 'Another port anchored there first. Here is the nearest free spot.',
  'too-many': 'An address founds 3 ports an hour at most. Try again later.',
}

function refusalOf(error: unknown): FoundingRefusal | undefined {
  return (error as { data?: { data?: { reason?: FoundingRefusal } } } | null)?.data?.data?.reason
}

/** Founds the port, and takes the founder to its host, where they take office as its harbour master. */
async function found() {
  const { chart } = founding.value
  if (!chart)
    return
  busy.value = true
  failure.value = null
  try {
    const body: FoundingRequest = { ...founding.value, chart, fee: founding.value.fee }
    const { url } = await $fetch<FoundingResponse>('/api/harbour-office', { method: 'POST', body })
    // The page stays busy until the new port's quay takes over.
    window.location.assign(url)
  }
  catch (error) {
    const reason = refusalOf(error)
    failure.value = reason ? FAILURES[reason] : 'The harbour office could not found the port. Try again in a moment.'
    busy.value = false
    if (reason === 'name-taken') {
      takenNames.value = new Set([...takenNames.value, founding.value.name])
      rerollName()
    }
    await Promise.all([refreshPorts(), refreshOffice()])
    if (reason === 'spot-taken')
      anchorAt(chart)
  }
}
</script>

<template>
  <UContainer class="py-12 sm:py-16">
    <h1 class="text-3xl font-bold text-highlighted sm:text-4xl">
      The harbour office
    </h1>
    <p class="mt-4 max-w-2xl text-lg text-muted">
      Found a port of your own: it gets a host, prices and a ledger of its own, it is on the chart at once, and you
      become its harbour master.
    </p>

    <UAlert
      v-if="office?.closed"
      class="mt-8 max-w-2xl"
      color="warning"
      variant="subtle"
      icon="i-lucide-door-closed"
      :title="office.closed === 'full' ? 'The sea is full' : 'The harbour office is closed'"
      :description="FAILURES[office.closed]"
      data-testid="harbour-office-closed"
    />

    <form
      v-else
      class="mt-10 grid gap-10 lg:grid-cols-[3fr_2fr]"
      data-testid="harbour-office"
      @submit.prevent="found"
    >
      <section aria-labelledby="found-spot">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <h2
            id="found-spot"
            class="font-semibold text-highlighted"
          >
            A spot on the chart
          </h2>
          <UButton
            icon="i-lucide-shuffle"
            label="Another spot"
            color="neutral"
            variant="outline"
            size="sm"
            :disabled="free.length < 2"
            @click="rerollSpot"
          />
        </div>
        <SeaMap
          class="mt-3"
          :ports="ports"
          title="The sea chart, with the free spots where a port can be founded"
          :anchorages="free"
          :planned="planned"
          @pick="anchorAt"
        />
        <p class="mt-2 text-sm text-muted">
          Tap the chart to anchor at the nearest free spot. {{ free.length }} spots are free.
        </p>
      </section>

      <div class="space-y-8">
        <section aria-labelledby="found-name">
          <h2
            id="found-name"
            class="text-sm font-medium text-highlighted"
          >
            Its name
          </h2>
          <div class="mt-2 flex flex-wrap items-center justify-between gap-3">
            <p>
              <span
                class="block text-2xl font-bold text-highlighted"
                data-testid="found-name"
                :data-port-id="founding.name"
              >{{ name }}</span>
              <span class="font-mono text-sm text-dimmed">{{ host }}</span>
            </p>
            <UButton
              icon="i-lucide-dices"
              label="Another name"
              color="neutral"
              variant="outline"
              size="sm"
              @click="rerollName"
            />
          </div>
        </section>

        <GoodsPicker
          v-model="founding.produces"
          :label="`Produced here, cheap (${FOUNDED_PORT_GOODS})`"
          :max="FOUNDED_PORT_GOODS"
          data-testid="found-produces"
        />
        <GoodsPicker
          v-model="founding.wants"
          :label="`Wanted here, dear (${FOUNDED_PORT_GOODS})`"
          :max="FOUNDED_PORT_GOODS"
          :unavailable="founding.produces"
          data-testid="found-wants"
        />

        <fieldset>
          <legend class="text-sm font-medium text-highlighted">
            Its flag
          </legend>
          <div class="mt-2 flex flex-wrap gap-2">
            <label
              v-for="(colourName, colour) in FLAG_COLOURS"
              :key="colour"
              class="relative cursor-pointer"
            >
              <input
                v-model="founding.flag"
                type="radio"
                name="flag"
                :value="colour"
                class="peer sr-only"
                :aria-label="colourName"
              >
              <span
                class="block size-8 rounded-md ring-offset-2 ring-offset-default peer-checked:ring-2 peer-checked:ring-inverted peer-focus-visible:outline-2 peer-focus-visible:outline-primary"
                :style="{ backgroundColor: colour }"
              />
            </label>
          </div>
        </fieldset>

        <div class="grid gap-6 sm:grid-cols-2">
          <UFormField
            label="Its language"
            help="Kept with the port, for when the sea speaks more than English."
          >
            <USelect
              v-model="founding.language"
              :items="languages"
              class="w-full"
              data-testid="found-language"
            />
          </UFormField>
          <UFormField
            :label="`Harbour fee: ${founding.fee} ${founding.fee === 1 ? 'coin' : 'coins'}`"
            help="What a ship pays to dock here."
          >
            <USlider
              v-model="founding.fee"
              :min="HARBOUR_FEE_RANGE[0]"
              :max="HARBOUR_FEE_RANGE[1]"
              class="mt-2"
              aria-label="Harbour fee"
              data-testid="found-fee"
            />
          </UFormField>
        </div>

        <UAlert
          v-if="failure"
          color="error"
          variant="subtle"
          icon="i-lucide-circle-x"
          :title="failure"
          data-testid="found-failure"
        />

        <UButton
          type="submit"
          size="lg"
          icon="i-lucide-flag"
          :label="`Found ${name}`"
          :loading="busy"
          :disabled="busy || !ready"
          block
        />
        <p class="text-sm text-muted">
          You become its harbour master on this browser, with a cookie of its host alone. Lose it, and the port stays, but
          no one runs it.
        </p>
      </div>
    </form>
  </UContainer>
</template>
