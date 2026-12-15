<script setup lang="ts">
import type { PublicTenant } from '#tenancy'
import type { CaptainResponse, VoyageResponse } from '#shared/types/captains'
import type { TodayResponse } from '#shared/types/market'
import type { GoodId } from '#shared/utils/goods'

// The captain comes from this host's session cookie, so it is fetched in the
// browser only: the quay is cached per host, and a route cache does not vary
// by cookie, so a captain rendered on the server would be served to everyone.
const props = defineProps<{ port: PublicTenant }>()

const { data, status, refresh } = useFetch<CaptainResponse>('/api/captain', {
  key: 'captain',
  server: false,
})
const captain = computed(() => data.value?.captain ?? null)
const { data: ports } = useFetch('/api/ports', { key: 'ports', server: false, default: () => [] })
const { data: today } = useFetch<TodayResponse>('/api/today', { key: 'today' })
const { portUrl } = useSeaLinks()

const name = ref(generateCaptainName())
const busy = ref(false)
const failure = ref<string | null>(null)
const leaving = ref(false)

function reroll() {
  name.value = rerollCaptainName(name.value)
}

async function act(request: () => Promise<unknown>, message: string) {
  busy.value = true
  failure.value = null
  try {
    await request()
  }
  catch {
    failure.value = message
  }
  finally {
    busy.value = false
    await refresh()
  }
}

function signOn() {
  return act(
    () => $fetch('/api/captain', { method: 'POST', body: { name: name.value } }),
    'The harbour could not sign you on. Try again in a moment.',
  )
}

async function leaveTheSea() {
  await act(() => $fetch('/api/captain', { method: 'DELETE' }), 'The harbour could not let you go. Try again in a moment.')
  leaving.value = false
  reroll()
}

function statusOf(error: unknown): number | undefined {
  return (error as { statusCode?: number } | null)?.statusCode
}

const SAIL_FAILURES: Record<number, string> = {
  403: 'No voyages are left today. They come back at midnight UTC.',
  409: 'Your ship is no longer where this page says it is.',
  423: 'That port is blockaded today. No ship may sail there until midnight UTC.',
  429: 'The harbour hands out 30 tickets a minute. Wait a moment, and try again.',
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
    failure.value = SAIL_FAILURES[statusOf(error) ?? 0] ?? 'The harbour could not hand out a ticket. Try again in a moment.'
    busy.value = false
    await refresh()
  }
}

function portName(id: string): string {
  return ports.value.find(port => port.id === id)?.public.name ?? id
}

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
              Your captain
            </p>
            <h2
              id="captain-title"
              class="text-2xl font-bold text-highlighted"
              data-testid="captain-name"
            >
              {{ captain.name }}
            </h2>
          </div>
          <UBadge
            v-if="captain.port"
            icon="i-lucide-anchor"
            :label="`Docked at ${portName(captain.port)}`"
            color="neutral"
            variant="subtle"
            size="lg"
            data-testid="captain-whereabouts"
          />
          <UBadge
            v-else-if="captain.voyage"
            icon="i-lucide-sailboat"
            :label="`At sea, bound for ${portName(captain.voyage.to)}`"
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
            Coins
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
            Voyages left today
          </dt>
          <dd
            class="mt-1 text-2xl font-semibold text-highlighted tabular-nums"
            data-testid="captain-voyages"
          >
            {{ voyagesLeft }} <span class="text-base font-normal text-muted">of {{ captain.voyagesPerDay }}</span>
          </dd>
        </div>
        <div class="col-span-2 sm:col-span-1">
          <dt class="text-sm text-muted">
            Hold
          </dt>
          <dd
            class="mt-1 text-2xl font-semibold text-highlighted tabular-nums"
            data-testid="captain-hold"
          >
            {{ unitsAboard }} <span class="text-base font-normal text-muted">of {{ captain.holdSize }} units</span>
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
                  :label="`${item.units} ${GOODS[item.good].name.toLowerCase()}`"
                  color="neutral"
                  variant="soft"
                />
              </li>
            </ul>
            <template v-else>
              The hold is empty.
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
          label="Open the market"
          data-testid="captain-market"
        />
        <p class="text-sm text-muted">
          Your ship is docked here, so {{ props.port.public.name }}'s market tells you its prices.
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
          Your ship
        </h3>
        <SeaMap
          class="mt-3"
          :ports="ports"
          :title="`Where ${captain.name}'s ship is`"
          :here="props.port.id"
          :ship="captain"
        />

        <div
          v-if="whereabouts?.kind === 'here'"
          class="mt-4"
        >
          <p class="text-sm text-muted">
            <template v-if="voyagesLeft">
              Setting sail uses one of today's voyages, and the harbour fee is paid on docking.
              The ship is at sea from the moment it leaves, so this port's market closes to it.
            </template>
            <template v-else>
              No voyages are left today. They come back at midnight UTC.
            </template>
          </p>
          <ul class="mt-3 flex flex-wrap gap-2">
            <li
              v-for="destination in destinations"
              :key="destination.id"
            >
              <UButton
                :icon="destination.blockaded ? 'i-lucide-ban' : 'i-lucide-sailboat'"
                :label="destination.blockaded ? `${destination.public.name} is blockaded` : `Sail to ${destination.public.name}`"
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
              placeholder="A founded port"
              aria-label="A founded port to sail to"
              class="w-48"
            />
            <UButton
              icon="i-lucide-sailboat"
              :label="foundedDestination ? `Sail to ${portName(foundedDestination)}` : 'Sail'"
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
            Your ship left {{ props.port.public.name }} for {{ portName(whereabouts.to) }}. A docking ticket holds for a minute:
            if it ran out, or the tab was closed, the harbour hands out another here, and the voyage counts once.
          </p>
          <UButton
            class="mt-3"
            icon="i-lucide-anchor"
            :label="`Dock at ${portName(whereabouts.to)}`"
            :loading="busy"
            @click="sail(whereabouts.to)"
          />
        </div>

        <div
          v-else-if="whereabouts?.kind === 'at-sea'"
          class="mt-4"
        >
          <p class="text-sm text-muted">
            Your ship is at sea from {{ portName(whereabouts.from) }} to {{ portName(whereabouts.to) }}.
            Only {{ portName(whereabouts.from) }} hands out a new docking ticket for it.
          </p>
          <UButton
            v-if="portUrl(whereabouts.from)"
            class="mt-3"
            :to="portUrl(whereabouts.from)!"
            external
            icon="i-lucide-arrow-right"
            :label="`To ${portName(whereabouts.from)}`"
            color="neutral"
            variant="outline"
          />
        </div>

        <div
          v-else-if="whereabouts?.kind === 'elsewhere'"
          class="mt-4"
        >
          <p class="text-sm text-muted">
            Your ship lies at {{ portName(whereabouts.port) }}. This host still knows your captain, but a ship is in one port at a time:
            it sets sail from there.
          </p>
          <UButton
            v-if="portUrl(whereabouts.port)"
            class="mt-3"
            :to="portUrl(whereabouts.port)!"
            external
            icon="i-lucide-arrow-right"
            :label="`To ${portName(whereabouts.port)}`"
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
            This captain lives in a cookie of {{ props.port.public.name }}'s host alone.
            Clear it, or open the game in another browser, and the captain is lost.
          </p>
          <UModal
            v-model:open="leaving"
            title="Leave the sea?"
            :description="`${captain.name} and their ship are removed for good. You can sign on again under a new name.`"
          >
            <UButton
              label="Leave the sea"
              icon="i-lucide-log-out"
              color="neutral"
              variant="ghost"
              size="sm"
            />
            <template #footer>
              <div class="flex w-full justify-end gap-2">
                <UButton
                  label="Stay aboard"
                  color="neutral"
                  variant="outline"
                  @click="leaving = false"
                />
                <UButton
                  label="Leave the sea"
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
      <template #header>
        <h2
          id="captain-title"
          class="text-lg font-semibold text-highlighted"
        >
          Sign on at {{ props.port.public.name }}
        </h2>
        <p class="mt-1 text-sm text-muted">
          No captain is signed on at this host. A captain is a name, a ship with a hold of 20 units, and 100 coins a day.
        </p>
      </template>

      <p class="text-sm text-muted">
        Your name
      </p>
      <div class="mt-1 flex flex-wrap items-center gap-3">
        <p
          class="text-2xl font-bold text-highlighted"
          aria-live="polite"
          data-testid="captain-offer"
        >
          {{ name }}
        </p>
        <UButton
          icon="i-lucide-dices"
          label="Another name"
          color="neutral"
          variant="outline"
          size="sm"
          :disabled="busy"
          @click="reroll"
        />
      </div>

      <UAlert
        v-if="failure"
        class="mt-4"
        color="error"
        variant="subtle"
        icon="i-lucide-circle-x"
        :title="failure"
      />

      <template #footer>
        <div class="flex flex-wrap items-center justify-between gap-3">
          <p class="max-w-md text-sm text-muted">
            Nothing else is kept. The captain lives in a cookie of this host alone: lose it, and the captain is lost.
          </p>
          <UButton
            icon="i-lucide-anchor"
            :label="`Sign on as ${name}`"
            :loading="busy"
            @click="signOn"
          />
        </div>
      </template>
    </UCard>
  </section>
</template>
