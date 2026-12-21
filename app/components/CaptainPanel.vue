<script setup lang="ts">
import type { PublicTenant } from '#tenancy'
import type { CaptainResponse } from '#shared/types/captains'
import type { TodayResponse } from '#shared/types/market'
import type { GoodId } from '#shared/utils/goods'

// Keep visitor data out of the public quay's server-rendered HTML.
const props = defineProps<{ port: PublicTenant }>()

const { data, status, refresh } = useFetch<CaptainResponse>('/api/captain', {
  key: 'captain',
  server: false,
})
const captain = computed(() => data.value?.captain ?? null)
const signedOn = computed(() => !!captain.value)
const { data: today } = useFetch<TodayResponse>('/api/today', { key: 'today' })
const { t } = useI18n()

const name = ref(generateCaptainName())
const busy = ref(false)
const failure = ref<string | null>(null)
const leaving = ref(false)

function reroll() {
  name.value = rerollCaptainName(name.value)
}

async function act(request: () => Promise<CaptainResponse>, message: () => string) {
  busy.value = true
  failure.value = null
  try {
    data.value = await request()
  }
  catch {
    failure.value = message()
    await refresh()
  }
  finally {
    busy.value = false
  }
}

const captainTitle = useTemplateRef('captainTitle')

async function signOn() {
  await act(
    () => $fetch('/api/captain', { method: 'POST', body: { name: name.value } }),
    () => t('captain.failures.signOn'),
  )
  // The sign-on button disappears. Keep the next Tab on the market link.
  await nextTick()
  if (document.activeElement === document.body)
    captainTitle.value?.focus()
}

async function leaveTheSea() {
  await act(async () => {
    await $fetch('/api/captain', { method: 'DELETE' })
    return { captain: null }
  }, () => t('captain.failures.leave'))
  leaving.value = false
  reroll()
}

const { ports, directoryStatus, sailingTo, sail } = useSailing(signedOn, (message) => {
  failure.value = message
  void refresh()
})

const { portName, quayUrl } = usePortDirectory(ports)

/** Where the ship is, as this host sees it. */
const whereabouts = computed(() => {
  const value = captain.value
  if (!value)
    return null
  if (value.port === props.port.id)
    return { kind: 'here' as const }
  if (value.port)
    return { kind: 'elsewhere' as const, port: value.port }
  if (value.voyage?.from === props.port.id)
    return { kind: 'leaving' as const, to: value.voyage.to }
  if (value.voyage)
    return { kind: 'at-sea' as const, from: value.voyage.from, to: value.voyage.to }
  return null
})

const cargo = computed(() => Object.entries(captain.value?.hold ?? {})
  .filter((entry): entry is [GoodId, number] => !!entry[1])
  .map(([good, units]) => ({ good, units })))
</script>

<template>
  <section
    aria-labelledby="captain-title"
    data-testid="captain"
  >
    <USkeleton
      v-if="status === 'pending' && !data"
      class="h-56 w-full"
    />

    <UCard
      v-else-if="captain"
      class="paper-panel ring-0"
      data-testid="captain-aboard"
    >
      <template #header>
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p class="text-sm text-muted">
              {{ $t('captain.yours') }}
            </p>
            <h2
              id="captain-title"
              ref="captainTitle"
              tabindex="-1"
              class="text-2xl font-bold text-highlighted"
              data-testid="captain-name"
            >
              {{ captain.name }}
            </h2>
          </div>
          <UBadge
            v-if="captain.port"
            icon="i-lucide-anchor"
            :label="$t('captain.dockedAt', { port: captain.port === props.port.id ? props.port.public.name : portName(captain.port) })"
            color="neutral"
            variant="subtle"
            size="lg"
            data-testid="captain-whereabouts"
          />
          <UBadge
            v-else-if="captain.voyage"
            icon="i-lucide-sailboat"
            :label="$t('captain.boundFor', { port: portName(captain.voyage.to) })"
            color="primary"
            variant="subtle"
            size="lg"
            data-testid="captain-whereabouts"
          />
        </div>
      </template>

      <div
        v-if="whereabouts?.kind === 'here'"
        class="mb-5 flex flex-wrap gap-2"
      >
        <UButton
          class="min-h-11 justify-center max-sm:grow"
          to="/market"
          external
          icon="i-lucide-store"
          :label="$t('captain.openMarket')"
          :disabled="!!sailingTo"
          data-testid="captain-market"
        />
        <UButton
          v-if="voyagesLeft(captain)"
          class="min-h-11 justify-center max-sm:grow"
          to="#captain-ship"
          external
          variant="outline"
          icon="i-lucide-sailboat"
          :label="$t('captain.sail')"
          :disabled="!!sailingTo"
        />
      </div>

      <dl class="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-6">
        <div>
          <dt class="text-sm text-muted">
            {{ $t('common.coins') }}
          </dt>
          <dd
            class="mt-1 flex items-center gap-2 text-2xl font-semibold text-highlighted tabular-nums"
            data-testid="captain-coins"
          >
            <UIcon
              name="i-lucide-coins"
              class="size-5 text-(--flag)"
              aria-hidden="true"
            />
            {{ captain.coins }}
          </dd>
        </div>
        <div>
          <dt class="text-sm text-muted">
            {{ $t('common.voyagesLeft') }}
          </dt>
          <dd
            class="mt-1 text-2xl font-semibold text-highlighted tabular-nums"
            data-testid="captain-voyages"
          >
            {{ voyagesLeft(captain) }} <span class="text-base font-normal text-muted">{{ $t('common.ofTotal', { total: captain.voyagesPerDay }) }}</span>
          </dd>
        </div>
        <div class="col-span-2 sm:col-span-1">
          <dt class="text-sm text-muted">
            {{ $t('common.hold') }}
          </dt>
          <dd
            class="mt-1 text-2xl font-semibold text-highlighted tabular-nums"
            data-testid="captain-hold"
          >
            {{ unitsAboard(captain.hold) }} <span class="text-base font-normal text-muted">{{ $t('captain.ofUnits', { total: captain.holdSize }, captain.holdSize) }}</span>
          </dd>
          <dd class="mt-2 text-sm text-muted">
            <ul
              v-if="cargo.length"
              class="flex flex-wrap gap-2"
            >
              <li
                v-for="item in cargo"
                :key="item.good"
              >
                <UBadge
                  :icon="GOODS[item.good].icon"
                  :label="goodsAmount(t, item.units, item.good)"
                  color="neutral"
                  variant="soft"
                />
              </li>
            </ul>
            <template v-else>
              {{ $t('captain.holdEmpty') }}
              <template v-if="whereabouts?.kind === 'here' && voyagesLeft(captain) === captain.voyagesPerDay">
                {{ $t('captain.firstTrade') }}
              </template>
            </template>
          </dd>
        </div>
      </dl>

      <section
        class="mt-5 border-t border-default pt-5"
        aria-labelledby="captain-ship"
        data-testid="captain-ship"
      >
        <h3
          id="captain-ship"
          tabindex="-1"
          class="scroll-mt-4 font-display text-xl font-semibold text-highlighted"
        >
          {{ whereabouts?.kind === 'here' && voyagesLeft(captain) ? $t('captain.destinations') : $t('captain.ship') }}
        </h3>
        <SailingDestinations
          v-if="whereabouts?.kind === 'here'"
          class="mt-2"
          :loading="directoryStatus === 'pending'"
          :ports="ports"
          :captain="captain"
          :event="today?.event ?? null"
          :disabled="busy || !!sailingTo"
          :sailing-to="sailingTo"
          @sail="sail"
        />

        <div
          v-else-if="whereabouts?.kind === 'leaving'"
          class="mt-4"
        >
          <p class="text-sm text-muted">
            {{ $t('captain.leaving', { port: props.port.public.name, to: portName(whereabouts.to) }) }}
          </p>
          <UButton
            class="mt-3"
            icon="i-lucide-anchor"
            :label="$t('captain.dockAt', { port: portName(whereabouts.to) })"
            :loading="!!sailingTo"
            @click="sail(whereabouts.to)"
          />
        </div>

        <div
          v-else-if="whereabouts?.kind === 'at-sea'"
          class="mt-4"
        >
          <p class="text-sm text-muted">
            {{ $t('captain.atSea', { from: portName(whereabouts.from), to: portName(whereabouts.to) }) }}
          </p>
          <UButton
            v-if="quayUrl(whereabouts.from)"
            class="mt-3"
            :to="quayUrl(whereabouts.from)!"
            external
            icon="i-lucide-arrow-right"
            :label="$t('common.toPort', { port: portName(whereabouts.from) })"
            color="neutral"
            variant="outline"
          />
        </div>

        <div
          v-else-if="whereabouts?.kind === 'elsewhere'"
          class="mt-4"
        >
          <p class="text-sm text-muted">
            {{ $t('captain.elsewhere', { port: portName(whereabouts.port) }) }}
          </p>
          <UButton
            v-if="quayUrl(whereabouts.port)"
            class="mt-3"
            :to="quayUrl(whereabouts.port)!"
            external
            icon="i-lucide-arrow-right"
            :label="$t('common.toPort', { port: portName(whereabouts.port) })"
            color="neutral"
            variant="outline"
          />
        </div>

        <UAlert
          v-if="failure"
          class="mt-4"
          color="error"
          variant="subtle"
          icon="i-lucide-circle-x"
          :title="failure"
          data-testid="captain-failure"
        />

        <SeaMap
          class="mt-3"
          :ports="ports"
          :title="$t('captain.shipMap', { captain: captain.name })"
          :here="props.port.id"
          :ship="captain"
        />
      </section>

      <template #footer>
        <div class="flex justify-end">
          <UModal
            v-model:open="leaving"
            :title="$t('captain.leave.title')"
            :description="$t('captain.leave.description', { captain: captain.name })"
          >
            <UButton
              :label="$t('captain.leave.action')"
              icon="i-lucide-log-out"
              :disabled="!!sailingTo"
              color="neutral"
              variant="ghost"
              size="sm"
            />
            <template #footer>
              <div class="flex w-full justify-end gap-2">
                <UButton
                  :label="$t('captain.leave.stay')"
                  color="neutral"
                  variant="outline"
                  @click="leaving = false"
                />
                <UButton
                  :label="$t('captain.leave.action')"
                  color="error"
                  :loading="busy"
                  @click="leaveTheSea"
                />
              </div>
            </template>
          </UModal>
        </div>
      </template>
    </UCard>

    <UCard
      v-else
      class="paper-panel ring-0 sm:p-2"
      data-testid="captain-ashore"
    >
      <h2
        id="captain-title"
        class="text-lg font-semibold text-highlighted"
      >
        {{ $t('captain.signOn.title', { port: props.port.public.name }) }}
      </h2>
      <p class="mt-1 text-sm text-muted">
        {{ $t('captain.signOn.text') }}
      </p>

      <p class="mt-4 text-sm text-muted">
        {{ $t('captain.signOn.name') }}
      </p>
      <p
        class="font-display text-xl font-bold text-highlighted sm:text-3xl"
        aria-live="polite"
        data-testid="captain-offer"
      >
        {{ name }}
      </p>
      <div class="mt-3 flex flex-wrap items-center gap-2">
        <UButton
          icon="i-lucide-dices"
          :label="$t('captain.signOn.reroll')"
          color="neutral"
          variant="outline"
          size="sm"
          class="min-h-11 sm:px-4 sm:py-3 sm:text-base"
          :disabled="busy"
          @click="reroll"
        />
        <UButton
          icon="i-lucide-anchor"
          class="min-h-11 justify-center max-sm:grow sm:px-6 sm:py-3 sm:text-base"
          :ui="{ leadingIcon: 'hidden sm:block' }"
          :label="$t('captain.signOn.button')"
          :aria-label="$t('captain.signOn.action', { captain: name })"
          :loading="busy"
          @click="signOn"
        />
      </div>
      <p class="mt-4 text-sm text-muted">
        {{ $t('captain.signOn.cookie') }}
      </p>

      <UAlert
        v-if="failure"
        class="mt-4"
        color="error"
        variant="subtle"
        icon="i-lucide-circle-x"
        :title="failure"
      />
    </UCard>
  </section>
</template>
