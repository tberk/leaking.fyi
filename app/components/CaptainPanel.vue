<script setup lang="ts">
import type { PublicTenant } from '#tenancy'
import type { CaptainResponse, VoyageResponse } from '#shared/types/captains'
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
const { data: ports } = useFetch('/api/ports', {
  server: false,
  enabled: signedOn,
  watch: [signedOn],
  default: () => [],
})
const { data: today } = useFetch<TodayResponse>('/api/today', { key: 'today' })
const { t } = useI18n()

const name = ref(generateCaptainName())
const busy = ref(false)
const failure = ref<string | null>(null)
const leaving = ref(false)

function reroll() {
  name.value = rerollCaptainName(name.value)
}

async function act(request: () => Promise<unknown>, message: () => string) {
  busy.value = true
  failure.value = null
  try {
    await request()
  }
  catch {
    failure.value = message()
  }
  finally {
    busy.value = false
    await refresh()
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
  await act(() => $fetch('/api/captain', { method: 'DELETE' }), () => t('captain.failures.leave'))
  leaving.value = false
  reroll()
}

function statusOf(error: unknown): number | undefined {
  return (error as { statusCode?: number } | null)?.statusCode
}

/** What a refused ticket's status means for the captain, as a key of `captain.failures.sail`. */
const SAIL_FAILURES: Record<number, string> = {
  403: 'noVoyages',
  409: 'moved',
  423: 'blockaded',
  429: 'tooMany',
}

/**
 * Asks this port for a docking ticket to `to`, and takes it to the
 * destination's host, which swaps it for a session cookie of its own.
 */
async function sail(to: string) {
  busy.value = true
  failure.value = null
  try {
    const { url } = await $fetch<VoyageResponse>('/api/voyage', { method: 'POST', body: { to } })
    // The page stays busy until the destination's quay takes over.
    window.location.assign(url)
  }
  catch (error) {
    failure.value = t(`captain.failures.sail.${SAIL_FAILURES[statusOf(error) ?? 0] ?? 'other'}`)
    busy.value = false
    await refresh()
  }
}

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

const destinations = computed(() => ports.value
  .filter(port => port.id !== props.port.id && !port.public.founded)
  .map(port => ({ ...port, blockaded: today.value?.event?.kind === 'blockade' && today.value.event.port === port.id })))
// Founded ports may be many, so they are picked from a list. Events fall on
// seeded ports only, so none of them is blockaded.
const foundedDestinations = computed(() => ports.value
  .filter(port => port.id !== props.port.id && port.public.founded)
  .map(port => ({ label: port.public.name, value: port.id })))
const foundedDestination = ref<string | undefined>()
const voyagesLeft = computed(() => captain.value ? Math.max(0, captain.value.voyagesPerDay - captain.value.voyages) : 0)

const cargo = computed(() => Object.entries(captain.value?.hold ?? {})
  .filter((entry): entry is [GoodId, number] => !!entry[1])
  .map(([good, units]) => ({ good, units })))
const unitsAboard = computed(() => cargo.value.reduce((sum, item) => sum + item.units, 0))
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

      <dl class="grid grid-cols-2 gap-6 sm:grid-cols-3">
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
            {{ voyagesLeft }} <span class="text-base font-normal text-muted">{{ $t('common.ofTotal', { total: captain.voyagesPerDay }) }}</span>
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
            {{ unitsAboard }} <span class="text-base font-normal text-muted">{{ $t('captain.ofUnits', { total: captain.holdSize }, captain.holdSize) }}</span>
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
                  :label="$t('amount.goods', { n: item.units, good: $t(`goodsInText.${item.good}`) }, item.units)"
                  color="neutral"
                  variant="soft"
                />
              </li>
            </ul>
            <template v-else>
              {{ $t('captain.holdEmpty') }}
            </template>
          </dd>
        </div>
      </dl>

      <div
        v-if="whereabouts?.kind === 'here'"
        class="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg bg-elevated/60 p-4"
      >
        <UButton
          to="/market"
          external
          icon="i-lucide-store"
          :label="$t('captain.openMarket')"
          data-testid="captain-market"
        />
        <p class="text-sm text-muted">
          {{ $t('captain.dockedHere', { port: props.port.public.name }) }}
        </p>
      </div>

      <section
        class="mt-8"
        aria-labelledby="captain-ship"
        data-testid="captain-ship"
      >
        <h3
          id="captain-ship"
          class="font-semibold text-highlighted"
        >
          {{ $t('captain.ship') }}
        </h3>
        <SeaMap
          class="mt-3"
          :ports="ports"
          :title="$t('captain.shipMap', { captain: captain.name })"
          :here="props.port.id"
          :ship="captain"
        />

        <div
          v-if="whereabouts?.kind === 'here'"
          class="mt-4"
        >
          <p class="text-sm text-muted">
            <template v-if="voyagesLeft">
              {{ $t('captain.sailing') }}
            </template>
            <template v-else>
              {{ $t('captain.failures.sail.noVoyages') }}
            </template>
          </p>
          <ul class="mt-3 flex flex-wrap gap-2">
            <li
              v-for="destination in destinations"
              :key="destination.id"
            >
              <UButton
                :icon="destination.blockaded ? 'i-lucide-ban' : 'i-lucide-sailboat'"
                :label="destination.blockaded ? $t('captain.blockaded', { port: destination.public.name }) : $t('captain.sailTo', { port: destination.public.name })"
                :color="destination.blockaded ? 'neutral' : 'primary'"
                :variant="destination.blockaded ? 'outline' : 'solid'"
                :disabled="busy || !voyagesLeft || destination.blockaded"
                :loading="busy && !destination.blockaded"
                @click="sail(destination.id)"
              />
            </li>
          </ul>
          <div
            v-if="foundedDestinations.length"
            class="mt-3 flex flex-wrap items-center gap-2"
            data-testid="founded-destinations"
          >
            <USelect
              v-model="foundedDestination"
              :items="foundedDestinations"
              :placeholder="$t('captain.foundedPort')"
              :aria-label="$t('captain.foundedPortLabel')"
              class="w-48"
            />
            <UButton
              icon="i-lucide-sailboat"
              :label="foundedDestination ? $t('captain.sailTo', { port: portName(foundedDestination) }) : $t('captain.sail')"
              :disabled="busy || !voyagesLeft || !foundedDestination"
              :loading="busy && !!foundedDestination"
              @click="foundedDestination && sail(foundedDestination)"
            />
          </div>
        </div>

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
            :loading="busy"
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
      </section>

      <template #footer>
        <div class="flex flex-wrap items-center justify-between gap-3">
          <p class="max-w-md text-sm text-muted">
            {{ $t('captain.cookie', { port: props.port.public.name }) }}
          </p>
          <UModal
            v-model:open="leaving"
            :title="$t('captain.leave.title')"
            :description="$t('captain.leave.description', { captain: captain.name })"
          >
            <UButton
              :label="$t('captain.leave.action')"
              icon="i-lucide-log-out"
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
        class="text-xl font-bold text-highlighted sm:text-2xl"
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
          class="min-h-9"
          :disabled="busy"
          @click="reroll"
        />
        <UButton
          icon="i-lucide-anchor"
          class="min-h-9 justify-center max-sm:grow"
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
