<script setup lang="ts">
import type { FoundingRefusal, FoundingRequest, FoundingResponse, HarbourOfficeStatus } from '#shared/types/harbour-office'
import type { ChartPoint } from '#shared/utils/harbour-office'
import type { PortLanguage } from '#shared/utils/languages'
import type { GoodId } from '#shared/utils/goods'

// The harbour office, on the apex only: a port gets the 404.
definePageMeta({ tenancy: 'apex' })

useSeoMeta({
  title: 'Found a port',
  description: 'Found a port of your own on leaking.fyi: a name, a spot on the chart, its goods, its flag and its harbour fee.',
})

const { data: ports, refresh: refreshPorts } = await useFetch('/api/ports', { key: 'ports', default: () => [] })
const { data: office, refresh: refreshOffice } = await useFetch<HarbourOfficeStatus>('/api/harbour-office')
const { proposedHost } = useSeaLinks()

const seeded = computed(() => ports.value.filter(port => !port.public.founded).map(port => port.public.chart))
const founded = computed(() => ports.value.filter(port => port.public.founded).map(port => port.public.chart))
const free = computed(() => freeAnchorages(seeded.value, founded.value))
/**
 * Names known to be taken: every port on the chart, every port gone in the
 * last 30 days (a name rests that long), and any the office said were taken.
 */
const takenNames = ref(new Set<string>())
const taken = computed(() => new Set([...takenNames.value, ...ports.value.map(port => port.public.slug), ...office.value?.retired ?? []]))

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
  language: SEA_LANGUAGE as PortLanguage,
  fee: 5,
}))

const busy = ref(false)
const failure = ref<string | null>(null)

const host = computed(() => proposedHost(founding.value.name))
const name = computed(() => displayPortName(founding.value.name))
const planned = computed(() => founding.value.chart && { name: name.value, flag: founding.value.flag, chart: founding.value.chart })
const languages = Object.entries(PORT_LANGUAGES).map(([value, label]) => ({ value, label }))
const { t } = useI18n()
const fee = computed(() => coinsAmount(t, founding.value.fee))
const goodsList = (goods: GoodId[]) => goods.map(good => t(`goods.${good}`)).join(', ')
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
  if (!chart || !ready.value || busy.value)
    return
  busy.value = true
  failure.value = null
  try {
    const body: FoundingRequest = { ...founding.value, chart }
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
  <UContainer class="sea-width py-6 sm:py-12">
    <ChapterIntro illustration="charter">
      <h1 class="text-3xl font-bold text-highlighted sm:text-4xl">
        The harbour office
      </h1>
      <p class="mt-2 max-w-2xl text-muted">
        Found a port with its own address, market and ledger. You’ll be its harbour master.
      </p>
    </ChapterIntro>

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
      class="mt-6 grid gap-8 lg:grid-cols-[2fr_3fr]"
      data-testid="harbour-office"
      @submit.prevent="found"
    >
      <div class="paper-panel min-w-0 space-y-5 p-4 sm:p-6">
        <section aria-labelledby="found-name">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="min-w-0">
              <h2
                id="found-name"
                class="flex items-center gap-2 text-2xl font-bold text-highlighted"
                data-testid="found-name"
                :data-port-slug="founding.name"
              >
                <span
                  class="size-4 shrink-0 rounded-sm"
                  :style="{ backgroundColor: founding.flag }"
                />
                {{ name }}
              </h2>
              <span class="font-mono text-sm wrap-anywhere text-muted">{{ host }}</span>
            </div>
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

        <dl
          class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm"
          data-testid="found-settings"
        >
          <dt class="text-muted">
            Produces
          </dt>
          <dd>{{ goodsList(founding.produces) || '—' }}</dd>
          <dt class="text-muted">
            Wants
          </dt>
          <dd>{{ goodsList(founding.wants) || '—' }}</dd>
          <dt class="text-muted">
            Flag
          </dt>
          <dd>{{ $t(`flags.${FLAG_COLOURS[founding.flag]}`) }}</dd>
          <dt class="text-muted">
            Language
          </dt>
          <dd>{{ PORT_LANGUAGES[founding.language] }}</dd>
          <dt class="text-muted">
            Harbour fee
          </dt>
          <dd>{{ fee }}</dd>
        </dl>

        <details class="rounded-lg border border-default p-3">
          <summary class="cursor-pointer text-sm font-medium text-highlighted">
            Customize your port
          </summary>
          <div class="mt-5 space-y-6">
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

            <FlagPicker
              v-model="founding.flag"
              legend="Its flag"
            />

            <div class="grid gap-6 sm:grid-cols-2">
              <UFormField
                label="Its language"
                help="The ship’s log stays in English."
              >
                <USelect
                  v-model="founding.language"
                  :items="languages"
                  class="w-full"
                  data-testid="found-language"
                />
              </UFormField>
              <UFormField
                :label="`Harbour fee: ${fee}`"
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
          </div>
        </details>

        <p
          v-if="!ready"
          role="alert"
          class="text-sm text-error"
        >
          Choose {{ FOUNDED_PORT_GOODS }} goods to produce and {{ FOUNDED_PORT_GOODS }} others to import under “Customize your port”.
        </p>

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
        <aside
          aria-label="After founding"
          class="space-y-3 rounded-lg bg-elevated/60 p-4 text-sm text-muted"
        >
          <p>
            <strong class="font-medium text-highlighted">Harbour master.</strong>
            Keep this port’s cookie to manage it in this browser. If you lose it, no one can take over.
          </p>
          <p data-testid="found-abandonment">
            <strong class="font-medium text-highlighted">Abandonment.</strong>
            A port where no ship trades for 24 hours is abandoned. Its name stays unavailable for 30 days.
          </p>
        </aside>
      </div>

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
    </form>
  </UContainer>
</template>
