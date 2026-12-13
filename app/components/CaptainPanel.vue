<script setup lang="ts">
import type { PublicTenant } from '#tenancy'
import type { CaptainResponse } from '#shared/types/captains'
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
            v-if="captain.port === props.port.id"
            icon="i-lucide-anchor"
            :label="`Docked at ${props.port.public.name}`"
            color="neutral"
            variant="subtle"
            size="lg"
          />
        </div>
      </template>

      <dl class="grid gap-6 sm:grid-cols-2">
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
