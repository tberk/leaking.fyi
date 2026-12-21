<script setup lang="ts">
import type { PublicTenant } from '#tenancy'
import type { MarketResponse, TradeRequest, TradeResponse } from '#shared/types/market'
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
const { t } = useI18n()
const ready = ref(false)
const busy = ref<string | null>(null)
const failure = ref<string | null>(null)
const success = ref<string | null>(null)

const captain = computed(() => props.market.captain)
const remaining = computed(() => voyagesLeft(captain.value))
const showDestinations = ref(false)
const { ports, directoryStatus, sailingTo, sail } = useSailing(showDestinations, (message) => {
  showDestinations.value = false
  failure.value = message
  emit('stale')
})
const disabled = computed(() => !ready.value || !!busy.value || !!sailingTo.value)

const eventHere = computed(() => props.market.event?.port === props.market.port ? props.market.event : null)

onMounted(() => {
  ready.value = true
})

// Don't round a fractional entry to a valid quantity when the field loses focus.
const unitFormat = { useGrouping: false, maximumFractionDigits: 20 }

// UInputNumber commits typed values on blur or Enter. Quote each edit while
// the field still has focus, and keep v-model for keyboard and stepper changes.
function editUnits(good: GoodId, event: Event) {
  const { value } = event.target as HTMLInputElement
  // The field is ungrouped. Four port languages use a decimal comma.
  const count = Number(value.replace(',', '.'))
  units[good] = value !== '' && Number.isFinite(count) ? count : null
}

/** The button and the request share the same quote, including the number of units. */
const cards = computed(() => props.market.goods.map((good) => {
  const max = Math.max(1, good.buyTotals.length, good.sellTotals.length)
  const count = units[good.good]
  if (count == null || !Number.isInteger(count) || count < 1 || count > max)
    return { good, max, invalid: true, buy: null, sell: null }

  const buy = good.buyTotals[count - 1]
  const sell = good.sellTotals[count - 1]
  return {
    good,
    max,
    invalid: false,
    buy: buy !== undefined && buy <= captain.value.coins
      ? { good: good.good, side: 'buy' as const, units: count, total: buy }
      : null,
    sell: sell !== undefined
      ? { good: good.good, side: 'sell' as const, units: count, total: sell }
      : null,
  }
}))

/** What a refused trade's status means for the captain, as a key of `market.failures`. */
const FAILURES: Record<number, string> = {
  401: 'noCaptain',
  403: 'notDocked',
  409: 'moved',
  422: 'notAllowed',
  429: 'tooMany',
}

async function trade(quote: TradeRequest | null) {
  if (!quote || disabled.value)
    return
  busy.value = `${quote.good}:${quote.side}`
  failure.value = null
  success.value = null
  try {
    const result = await $fetch<TradeResponse>('/api/market/trade', {
      method: 'POST',
      headers: { 'x-port-id': props.port.id },
      body: quote,
    })
    showDestinations.value = false
    units[quote.good] = 1
    success.value = `${describeTrade(t, quote)}.`
    emit('traded', result.market)
  }
  catch (error) {
    const status = (error as { statusCode?: number } | null)?.statusCode ?? 0
    failure.value = t(`market.failures.${FAILURES[status] ?? 'other'}`)
    emit('stale')
  }
  finally {
    busy.value = null
  }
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
          {{ $t('market.coins', { captain: captain.name }) }}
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
          {{ $t('common.hold') }}
        </dt>
        <dd
          class="mt-1 text-2xl font-semibold text-highlighted tabular-nums"
          data-testid="market-hold"
        >
          {{ unitsAboard(captain.hold) }} <span class="text-base font-normal text-muted">{{ $t('common.ofTotal', { total: captain.holdSize }) }}</span>
        </dd>
      </div>
      <div class="rounded-lg border border-default p-4">
        <dt class="text-sm text-muted">
          {{ $t('market.fee') }}
        </dt>
        <dd
          class="mt-1 text-2xl font-semibold text-highlighted tabular-nums"
          data-testid="market-fee"
        >
          {{ market.fee }} <span class="text-base font-normal text-muted">{{ $t('market.feeUnit', market.fee) }}</span>
        </dd>
      </div>
      <div class="rounded-lg border border-default p-4">
        <dt class="text-sm text-muted">
          {{ $t('common.voyagesLeft') }}
        </dt>
        <dd class="mt-1 text-2xl font-semibold text-highlighted tabular-nums">
          {{ remaining }} <span class="text-base font-normal text-muted">{{ $t('common.ofTotal', { total: captain.voyagesPerDay }) }}</span>
        </dd>
      </div>
    </dl>

    <UAlert
      v-if="eventHere"
      class="mt-4"
      color="neutral"
      variant="subtle"
      :icon="SEA_EVENTS[eventHere.kind].icon"
      :title="$t(`events.${eventHere.kind}.title`, { port: port.public.name })"
      :description="$t(`events.${eventHere.kind}.here`)"
    />

    <TavernRumour
      class="mt-4"
      :rumour="market.rumour"
      :blockaded="!!market.rumour && isBlockaded(market.rumour.port, market.event)"
    />

    <div
      class="mt-6 grid min-h-14 justify-items-start gap-3 sm:grid-cols-[1fr_auto] sm:items-center"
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
        {{ $t('market.howPricesMove') }}
      </p>
      <div class="flex flex-wrap gap-2">
        <UButton
          to="/"
          external
          icon="i-lucide-anchor"
          :label="$t('common.backToQuay')"
          color="neutral"
          variant="outline"
        />
        <UButton
          v-if="remaining"
          icon="i-lucide-sailboat"
          :label="$t('captain.sail')"
          :disabled="disabled"
          :aria-expanded="showDestinations"
          :aria-controls="showDestinations ? 'market-destinations' : undefined"
          @click="showDestinations = !showDestinations"
        />
      </div>
    </div>

    <div
      v-if="showDestinations"
      id="market-destinations"
      class="mt-3 rounded-lg border border-default p-4"
    >
      <SailingDestinations
        :loading="directoryStatus === 'pending'"
        :ports="ports"
        :captain="captain"
        :event="market.event"
        :disabled="disabled"
        :sailing-to="sailingTo"
        @sail="sail"
      />
    </div>

    <section
      class="mt-4"
      aria-labelledby="market-goods"
    >
      <h2
        id="market-goods"
        class="sr-only"
      >
        {{ $t('market.goods') }}
      </h2>
      <ul class="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <li
          v-for="{ good, max, invalid, buy, sell } in cards"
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
              {{ $t(`goods.${good.good}`) }}
            </h3>
            <UBadge
              v-if="port.public.produces.includes(good.good)"
              :label="$t('common.producedHere')"
              color="neutral"
              variant="soft"
            />
          </div>

          <dl class="grid grid-cols-4 gap-2 text-sm">
            <div>
              <dt class="text-muted">
                {{ $t('market.buy') }}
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
                {{ $t('market.sell') }}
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
                {{ $t('market.stock') }}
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
                {{ $t('market.aboard') }}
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
              :max="max"
              :disabled="disabled"
              allow-invalid
              :aria-invalid="invalid"
              :format-options="unitFormat"
              size="sm"
              class="w-28"
              :aria-label="$t('market.units', { good: $t(`goodsInText.${good.good}`) })"
              @input="editUnits(good.good, $event)"
            />
            <UButton
              size="sm"
              :label="buy ? $t('market.buyFor', { total: buy.total }) : $t('market.buy')"
              :disabled="disabled || !buy"
              :loading="busy === `${good.good}:buy`"
              data-trade="buy"
              @click="trade(buy)"
            />
            <UButton
              size="sm"
              color="neutral"
              variant="outline"
              :label="sell ? $t('market.sellFor', { total: sell.total }) : $t('market.sell')"
              :disabled="disabled || !sell"
              :loading="busy === `${good.good}:sell`"
              data-trade="sell"
              @click="trade(sell)"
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
        {{ $t('common.ledger') }}
      </h2>
      <p class="mt-1 text-sm text-muted">
        {{ $t('market.ledger', { port: port.public.name }) }}
      </p>
      <LedgerList
        v-if="market.ledger.length"
        class="mt-3"
        :entries="market.ledger"
        data-testid="market-ledger"
      />
      <p
        v-else
        class="mt-3 text-sm text-muted"
      >
        {{ $t('common.noTrade') }}
      </p>
    </section>
  </div>
</template>
