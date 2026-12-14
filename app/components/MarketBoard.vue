<script setup lang="ts">
import type { PublicTenant } from '#tenancy'
import type { MarketGood, MarketResponse, TradeResponse, TradeSide } from '#shared/types/market'
import type { GoodId } from '#shared/utils/goods'

/**
 * A port's market, as a ship docked there sees it: the captain's coins and
 * hold, the tavern's rumour, each good's prices and stock, and the port's
 * latest trades. A trade answers with the market after it, which replaces
 * this one.
 */
const props = defineProps<{
  market: MarketResponse
  port: PublicTenant
}>()

const emit = defineEmits<{
  /** A trade went through: the market after it. */
  traded: [market: MarketResponse]
  /** The market moved under this page: fetch it again. */
  stale: []
}>()

/** The units chosen for each good, one to start with. */
const units = reactive(Object.fromEntries(Object.keys(GOODS).map(good => [good, 1])) as Record<GoodId, number | null>)
const busy = ref<string | null>(null)
const failure = ref<string | null>(null)
const success = ref<string | null>(null)

const captain = computed(() => props.market.captain)
const unitsAboard = computed(() => Object.values(captain.value.hold).reduce((sum, count) => sum + (count ?? 0), 0))
const eventHere = computed(() => props.market.event?.port === props.market.port ? props.market.event : null)

/** The units chosen for a good: one when the field was cleared. */
function unitsOf(good: MarketGood): number {
  return Math.max(1, units[good.good] ?? 1)
}

/** The most units of a good that can be traded either way, for the stepper. */
function maxUnits(good: MarketGood): number {
  return Math.max(1, good.buyTotals.length, good.sellTotals.length)
}

/** What buying `count` units costs, or `null` when the stock, the hold or the coins do not allow it. */
function buyTotal(good: MarketGood, count: number): number | null {
  const total = good.buyTotals[count - 1]
  return total !== undefined && total <= captain.value.coins ? total : null
}

function sellTotal(good: MarketGood, count: number): number | null {
  return good.sellTotals[count - 1] ?? null
}

const FAILURES: Record<number, string> = {
  401: 'No captain is signed on at this host any more.',
  403: 'Your ship is no longer docked here.',
  409: 'The price moved before your trade went through. These are the new prices.',
  422: 'Your coins or your hold do not allow that trade.',
  429: 'The market takes 60 trades a minute. Wait a moment, and try again.',
}

function describeTrade(side: TradeSide, count: number, good: MarketGood, total: number): string {
  const name = GOODS[good.good].name.toLowerCase()
  return side === 'buy'
    ? `Bought ${count} ${name} for ${total} coins.`
    : `Sold ${count} ${name} for ${total} coins.`
}

async function trade(good: MarketGood, side: TradeSide) {
  const count = unitsOf(good)
  const total = side === 'buy' ? buyTotal(good, count) : sellTotal(good, count)
  if (total === null)
    return
  busy.value = `${good.good}:${side}`
  failure.value = null
  success.value = null
  try {
    const result = await $fetch<TradeResponse>('/api/market/trade', {
      method: 'POST',
      body: { good: good.good, side, units: count, total },
    })
    units[good.good] = 1
    success.value = describeTrade(side, count, good, total)
    emit('traded', result.market)
  }
  catch (error) {
    const status = (error as { statusCode?: number } | null)?.statusCode ?? 0
    failure.value = FAILURES[status] ?? 'The market could not take the trade. Try again in a moment.'
    emit('stale')
  }
  finally {
    busy.value = null
  }
}

function formatTime(iso: string): string {
  return `${iso.slice(11, 16)} UTC`
}
</script>

<template>
  <div
    data-market-board
    data-testid="market-board"
  >
    <dl class="grid grid-cols-2 gap-4 sm:grid-cols-4">
      <div class="rounded-lg border border-default p-4">
        <dt class="text-sm text-muted">
          {{ captain.name }}'s coins
        </dt>
        <dd
          class="mt-1 flex items-center gap-2 text-2xl font-semibold text-highlighted tabular-nums"
          data-testid="market-coins"
        >
          <UIcon
            name="i-lucide-coins"
            class="size-5 text-(--flag)"
            aria-hidden="true"
          />
          {{ captain.coins }}
        </dd>
      </div>
      <div class="rounded-lg border border-default p-4">
        <dt class="text-sm text-muted">
          Hold
        </dt>
        <dd
          class="mt-1 text-2xl font-semibold text-highlighted tabular-nums"
          data-testid="market-hold"
        >
          {{ unitsAboard }} <span class="text-base font-normal text-muted">of {{ captain.holdSize }}</span>
        </dd>
      </div>
      <div class="rounded-lg border border-default p-4">
        <dt class="text-sm text-muted">
          Harbour fee today
        </dt>
        <dd
          class="mt-1 text-2xl font-semibold text-highlighted tabular-nums"
          data-testid="market-fee"
        >
          {{ market.fee }} <span class="text-base font-normal text-muted">coins</span>
        </dd>
      </div>
      <div class="rounded-lg border border-default p-4">
        <dt class="text-sm text-muted">
          Voyages left today
        </dt>
        <dd class="mt-1 text-2xl font-semibold text-highlighted tabular-nums">
          {{ Math.max(0, captain.voyagesPerDay - captain.voyages) }} <span class="text-base font-normal text-muted">of {{ captain.voyagesPerDay }}</span>
        </dd>
      </div>
    </dl>

    <UAlert
      v-if="eventHere"
      class="mt-4"
      color="neutral"
      variant="subtle"
      :icon="SEA_EVENTS[eventHere.kind].icon"
      :title="`${SEA_EVENTS[eventHere.kind].describe(port.public.name)}.`"
      :description="eventHere.kind === 'storm' ? 'Ships pay twice the harbour fee to dock here today.' : eventHere.kind === 'festival' ? 'The town pays more than usual for what it wants.' : 'Ships docked here may still trade and leave.'"
    />

    <TavernRumour
      class="mt-4"
      :rumour="market.rumour"
    />

    <div
      class="mt-6 min-h-14"
      aria-live="polite"
    >
      <UAlert
        v-if="failure"
        color="error"
        variant="subtle"
        icon="i-lucide-circle-x"
        :title="failure"
        data-testid="market-failure"
      />
      <UAlert
        v-else-if="success"
        color="success"
        variant="subtle"
        icon="i-lucide-circle-check"
        :title="success"
        data-testid="market-success"
      />
      <p
        v-else
        class="text-sm text-muted"
      >
        Each unit you buy makes the next one dearer, and each unit you sell makes the next one cheaper.
        The port's stock drifts back over the day.
      </p>
    </div>

    <section
      class="mt-4"
      aria-labelledby="market-goods"
    >
      <h2
        id="market-goods"
        class="sr-only"
      >
        Goods
      </h2>
      <ul class="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <li
          v-for="good in market.goods"
          :key="good.good"
          class="flex flex-col gap-4 rounded-lg border border-default p-4"
          :data-good="good.good"
        >
          <div class="flex items-start justify-between gap-3">
            <h3 class="flex items-center gap-2 text-lg font-semibold text-highlighted">
              <UIcon
                :name="GOODS[good.good].icon"
                class="size-5 text-muted"
                aria-hidden="true"
              />
              {{ GOODS[good.good].name }}
            </h3>
            <UBadge
              v-if="port.public.produces.includes(good.good)"
              label="Produced here"
              color="neutral"
              variant="soft"
            />
          </div>

          <dl class="grid grid-cols-4 gap-2 text-sm">
            <div>
              <dt class="text-muted">
                Buy
              </dt>
              <dd
                class="font-semibold text-highlighted tabular-nums"
                data-price="buy"
              >
                {{ good.buy ?? '—' }}
              </dd>
            </div>
            <div>
              <dt class="text-muted">
                Sell
              </dt>
              <dd
                class="font-semibold text-highlighted tabular-nums"
                data-price="sell"
              >
                {{ good.sell }}
              </dd>
            </div>
            <div>
              <dt class="text-muted">
                Stock
              </dt>
              <dd
                class="tabular-nums"
                data-stock
              >
                {{ good.stock }}
              </dd>
            </div>
            <div>
              <dt class="text-muted">
                Aboard
              </dt>
              <dd
                class="tabular-nums"
                data-aboard
              >
                {{ good.aboard }}
              </dd>
            </div>
          </dl>

          <div class="mt-auto flex flex-wrap items-center gap-2">
            <UInputNumber
              v-model="units[good.good]"
              :min="1"
              :max="maxUnits(good)"
              size="sm"
              class="w-28"
              :aria-label="`Units of ${GOODS[good.good].name.toLowerCase()}`"
            />
            <UButton
              size="sm"
              :label="buyTotal(good, unitsOf(good)) === null ? 'Buy' : `Buy for ${buyTotal(good, unitsOf(good))}`"
              :disabled="!!busy || buyTotal(good, unitsOf(good)) === null"
              :loading="busy === `${good.good}:buy`"
              data-trade="buy"
              @click="trade(good, 'buy')"
            />
            <UButton
              size="sm"
              color="neutral"
              variant="outline"
              :label="sellTotal(good, unitsOf(good)) === null ? 'Sell' : `Sell for ${sellTotal(good, unitsOf(good))}`"
              :disabled="!!busy || sellTotal(good, unitsOf(good)) === null"
              :loading="busy === `${good.good}:sell`"
              data-trade="sell"
              @click="trade(good, 'sell')"
            />
          </div>
        </li>
      </ul>
    </section>

    <section
      class="mt-10 max-w-2xl"
      aria-labelledby="market-ledger"
    >
      <h2
        id="market-ledger"
        class="font-semibold text-highlighted"
      >
        The ledger
      </h2>
      <p class="mt-1 text-sm text-muted">
        The latest trades made in {{ port.public.name }}, and in no other port.
      </p>
      <ol
        v-if="market.ledger.length"
        class="mt-3 divide-y divide-default rounded-md border border-default text-sm"
        data-testid="market-ledger"
      >
        <li
          v-for="entry in market.ledger"
          :key="entry.id"
          class="flex items-center justify-between gap-4 px-3 py-2"
          :data-ledger-port="entry.port"
        >
          <span class="flex items-center gap-2">
            <UIcon
              :name="GOODS[entry.good].icon"
              class="size-4 text-muted"
              aria-hidden="true"
            />
            {{ entry.side === 'buy' ? 'Bought' : 'Sold' }} {{ entry.units }} {{ GOODS[entry.good].name.toLowerCase() }}
            for {{ entry.total }} coins
          </span>
          <span class="shrink-0 font-mono text-xs text-dimmed">{{ formatTime(entry.at) }}</span>
        </li>
      </ol>
      <p
        v-else
        class="mt-3 text-sm text-muted"
      >
        No trade has been made here yet.
      </p>
    </section>
  </div>
</template>
