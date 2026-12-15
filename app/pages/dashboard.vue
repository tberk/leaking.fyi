<script setup lang="ts">
import type { ClosedPortResponse, DashboardRefusal, DashboardResponse, PortSettings } from '#shared/types/harbour-office'

// Ports only: the apex has no harbour master, and gets the 404.
definePageMeta({ tenancy: 'tenant' })

const port = useTenant()
const tenancy = useTenancy()
const route = useRoute()
const router = useRouter()
const { chartUrl } = useSeaLinks()

useSeoMeta({
  title: () => `The harbour master of ${port.value?.public.name ?? 'this port'}`,
  description: 'The harbour fee, the flag, the fees earned and the ledger of a founded port, for its harbour master only.',
  robots: 'noindex',
})

// Rendered on the server with this browser's cookies, as the page is never
// cached; the harbour master's cookie is this host's alone.
const { data: dashboard, error } = await useFetch<DashboardResponse>('/api/dashboard', { key: 'dashboard' })

const refused = computed(() => {
  const reason = (error.value?.data as { data?: { reason?: DashboardRefusal } } | undefined)?.data?.reason
  return error.value?.statusCode === 403 && reason === 'not-harbour-master'
})
if (error.value && !refused.value)
  throw createError({ status: error.value.statusCode ?? 500, statusText: error.value.statusMessage, fatal: true })
if (refused.value)
  setResponseStatus(403)

const settings = ref<PortSettings>({ fee: dashboard.value?.port.fee ?? 5, flag: dashboard.value?.port.flag ?? '' })
const changed = computed(() => !!dashboard.value
  && (settings.value.fee !== dashboard.value.port.fee || settings.value.flag !== dashboard.value.port.flag))
const saving = ref(false)
const failure = ref<string | null>(null)
// Set by the reload after a save, which draws the page in the new flag.
const saved = ref(route.query.saved !== undefined)

onMounted(() => {
  if (saved.value)
    void router.replace({ query: {} })
})

/**
 * Saves the fee and the flag, then loads the page again: the server dropped
 * the port's cached answer, so the next request on this host, the reload
 * included, sees the new flag from its first paint.
 */
async function save() {
  saving.value = true
  failure.value = null
  try {
    await $fetch<DashboardResponse>('/api/dashboard', { method: 'PATCH', body: settings.value })
    window.location.replace('/dashboard?saved')
  }
  catch (caught) {
    const status = (caught as { statusCode?: number }).statusCode
    failure.value = status === 429
      ? 'That is a lot of changes at once. Wait a minute, then save again.'
      : 'The port could not be changed. Load the page again and try once more.'
    saving.value = false
  }
}

const closing = ref(false)
const confirmClose = ref(false)
const closed = ref<ClosedPortResponse | null>(null)

async function close() {
  closing.value = true
  failure.value = null
  try {
    closed.value = await $fetch<ClosedPortResponse>('/api/dashboard', { method: 'DELETE' })
    confirmClose.value = false
  }
  catch {
    failure.value = 'The port could not be closed. Load the page again and try once more.'
  }
  finally {
    closing.value = false
  }
}

const portName = (id: string) => displayPortName(id)
const foundedOn = computed(() => dashboard.value?.port.foundedAt.slice(0, 10))
/** A time as the server sent it, in UTC, the same on the server and in the browser. */
const utcTime = (iso: string) => `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`
const ships = (count: number) => count === 1 ? 'one ship' : `${count} ships`
/** Where the ships lying here went, such as "2 ships to Saltwick and one ship to Gullhaven". */
const movedTo = computed(() => {
  const parts = (closed.value?.movedTo ?? []).map(entry => `${ships(entry.ships)} to ${portName(entry.port)}`)
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0] ?? ''
})
const coins = (count: number) => `${count} ${count === 1 ? 'coin' : 'coins'}`
</script>

<template>
  <div v-if="port">
    <div
      class="h-2 bg-(--flag)"
      aria-hidden="true"
    />
    <UContainer class="py-12 sm:py-16">
      <p class="text-sm font-medium tracking-wide text-muted uppercase">
        The harbour master's dashboard
      </p>
      <h1 class="mt-2 text-3xl font-bold text-highlighted sm:text-4xl">
        {{ port.public.name }}
      </h1>

      <UCard
        v-if="refused"
        class="mt-10 max-w-2xl"
        data-testid="dashboard-refused"
      >
        <template #header>
          <h2 class="text-lg font-semibold text-highlighted">
            Only the harbour master of {{ port.public.name }} may open its dashboard
          </h2>
        </template>
        <p class="text-muted">
          <template v-if="port.public.founded">
            The founder of a port takes office with a cookie of this host alone. A captain is no harbour master, and
            neither is the harbour master of another port: their cookies belong to other hosts.
          </template>
          <template v-else>
            {{ port.public.name }} is one of the seeded ports, which the sea runs itself: it has no harbour master.
          </template>
        </p>
        <template #footer>
          <div class="flex flex-wrap gap-2">
            <UButton
              to="/"
              external
              icon="i-lucide-anchor"
              label="To the quay"
            />
            <UButton
              v-if="chartUrl"
              :to="`${chartUrl}found`"
              external
              icon="i-lucide-flag"
              label="Found a port of your own"
              color="neutral"
              variant="outline"
            />
          </div>
        </template>
      </UCard>

      <UCard
        v-else-if="closed"
        class="mt-10 max-w-2xl"
        data-testid="dashboard-closed"
      >
        <template #header>
          <h2 class="text-lg font-semibold text-highlighted">
            {{ port.public.name }} is closed
          </h2>
        </template>
        <div class="space-y-3 text-muted">
          <p>
            The port is gone, with its ledger and its stock, and it is off the chart. Its host,
            <span class="font-mono">{{ tenancy?.host }}</span>, is uncharted waters from the next request on, and no
            port of its name is founded for 30 days.
          </p>
          <p
            v-if="closed.moved || closed.turnedBack"
            data-testid="dashboard-closed-ships"
          >
            <template v-if="closed.moved">
              Ships lying here moved, each to the port it last sailed from, where its captain is known, or to the
              nearest seeded port if it signed on here: {{ movedTo }}.
            </template>
            <template v-if="closed.turnedBack">
              {{ closed.turnedBack === 1 ? 'One ship' : `${closed.turnedBack} ships` }} bound here turned back, with no fee and no voyage spent.
            </template>
          </p>
        </div>
        <template #footer>
          <UButton
            v-if="chartUrl"
            :to="chartUrl"
            external
            icon="i-lucide-map"
            label="To the sea chart"
          />
        </template>
      </UCard>

      <template v-else-if="dashboard">
        <p class="mt-2 max-w-2xl text-sm text-muted">
          Founded at the harbour office on {{ foundedOn }}. Only you see this page: this browser holds the harbour
          master's cookie of <span class="font-mono">{{ tenancy?.host }}</span>, and no other host is sent it.
        </p>

        <UAlert
          v-if="saved"
          class="mt-6 max-w-2xl"
          color="success"
          variant="subtle"
          icon="i-lucide-circle-check"
          title="Saved"
          description="The next request on this host and on the chart sees the new fee and flag: the lookup resolver's cached answer for the port was dropped."
          data-testid="dashboard-saved"
        />

        <dl class="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div class="rounded-lg border border-default p-4">
            <dt class="text-sm text-muted">
              Fees earned
            </dt>
            <dd
              class="mt-1 text-2xl font-semibold text-highlighted tabular-nums"
              data-testid="dashboard-fees"
            >
              {{ coins(dashboard.fees.earned) }}
            </dd>
            <dd class="mt-1 text-sm text-muted">
              from {{ dashboard.fees.dockings === 1 ? 'one ship' : `${dashboard.fees.dockings} ships` }} docked. They
              go to no captain.
            </dd>
          </div>
          <div class="rounded-lg border border-default p-4">
            <dt class="text-sm text-muted">
              Trades in the ledger
            </dt>
            <dd
              class="mt-1 text-2xl font-semibold text-highlighted tabular-nums"
              data-testid="dashboard-trades"
            >
              {{ dashboard.ledger.count }}
            </dd>
            <dd class="mt-1 text-sm text-muted">
              made here, and in no other port.
            </dd>
          </div>
          <div class="rounded-lg border border-default p-4">
            <dt class="text-sm text-muted">
              The charter
            </dt>
            <dd
              class="mt-1 text-2xl font-semibold text-highlighted"
              data-testid="dashboard-charter"
            >
              {{ dashboard.port.charter ? 'Held' : 'None' }}
            </dd>
            <dd class="mt-1 text-sm text-muted">
              Seeded ports hold the sea's charter and its full market. A founded port trades half the stock.
            </dd>
          </div>
          <div class="rounded-lg border border-default p-4">
            <dt class="text-sm text-muted">
              Abandoned at
            </dt>
            <dd
              class="mt-1 text-2xl font-semibold text-highlighted tabular-nums"
              data-testid="dashboard-abandoned-at"
            >
              {{ utcTime(dashboard.abandonedAt) }}
            </dd>
            <dd class="mt-1 text-sm text-muted">
              unless a ship trades here first. A port with no trade for 24 hours is abandoned, and every trade starts
              the 24 hours again.
            </dd>
          </div>
        </dl>

        <div class="mt-10 grid gap-10 lg:grid-cols-[2fr_3fr]">
          <form
            class="space-y-8"
            aria-labelledby="dashboard-settings"
            data-testid="dashboard-settings"
            @submit.prevent="save"
          >
            <h2
              id="dashboard-settings"
              class="font-semibold text-highlighted"
            >
              The port
            </h2>
            <UFormField
              :label="`Harbour fee: ${coins(settings.fee)}`"
              help="What a ship pays to dock here. Only a ship docked here is told it."
            >
              <USlider
                v-model="settings.fee"
                :min="HARBOUR_FEE_RANGE[0]"
                :max="HARBOUR_FEE_RANGE[1]"
                class="mt-2"
                aria-label="Harbour fee"
                data-testid="dashboard-fee"
              />
            </UFormField>
            <FlagPicker
              v-model="settings.flag"
              legend="The flag"
            />
            <div>
              <h3 class="text-sm font-medium text-highlighted">
                Its goods
              </h3>
              <p class="mt-2 flex flex-wrap gap-2">
                <UBadge
                  v-for="good in dashboard.port.produces"
                  :key="good"
                  :icon="GOODS[good].icon"
                  :label="`${GOODS[good].name}, produced`"
                  color="neutral"
                  variant="soft"
                />
                <UBadge
                  v-for="good in dashboard.port.wants"
                  :key="good"
                  :icon="GOODS[good].icon"
                  :label="`${GOODS[good].name}, wanted`"
                  color="neutral"
                  variant="outline"
                />
              </p>
              <p class="mt-2 text-sm text-muted">
                Chosen at the founding. What the port wants is told to no one but you.
              </p>
            </div>

            <UAlert
              v-if="failure"
              color="error"
              variant="subtle"
              icon="i-lucide-circle-x"
              :title="failure"
              data-testid="dashboard-failure"
            />

            <UButton
              type="submit"
              icon="i-lucide-save"
              label="Save the fee and the flag"
              :loading="saving"
              :disabled="saving || !changed"
            />
          </form>

          <section aria-labelledby="dashboard-ledger">
            <h2
              id="dashboard-ledger"
              class="font-semibold text-highlighted"
            >
              The ledger
            </h2>
            <p class="mt-1 text-sm text-muted">
              The latest trades made in {{ port.public.name }}, and in no other port, without the captains who made them.
            </p>
            <LedgerList
              v-if="dashboard.ledger.entries.length"
              class="mt-3"
              :entries="dashboard.ledger.entries"
              with-day
              data-testid="dashboard-ledger"
            />
            <p
              v-else
              class="mt-3 text-sm text-muted"
              data-testid="dashboard-ledger-empty"
            >
              No trade has been made here yet.
            </p>
          </section>
        </div>

        <section
          class="mt-12 max-w-2xl rounded-lg border border-error/40 p-4 sm:p-6"
          aria-labelledby="dashboard-close"
        >
          <h2
            id="dashboard-close"
            class="font-semibold text-highlighted"
          >
            Close the port
          </h2>
          <p class="mt-2 text-sm text-muted">
            The port goes with its ledger and its stock, and its host turns into uncharted waters. Ships lying here move
            to the port each last sailed from, or to {{ portName(dashboard.movesTo) }} if it signed on here, and ships
            bound here turn back. No port of its name is founded for 30 days. An abandoned port goes the same way.
          </p>
          <UModal
            v-model:open="confirmClose"
            :title="`Close ${port.public.name}?`"
            description="This cannot be undone."
          >
            <UButton
              class="mt-4"
              color="error"
              variant="outline"
              icon="i-lucide-door-closed"
              :label="`Close ${port.public.name}`"
            />
            <template #body>
              <p class="text-muted">
                {{ port.public.name }} and its ledger of {{ dashboard.ledger.count }}
                {{ dashboard.ledger.count === 1 ? 'trade' : 'trades' }} are removed for good, and no port of its name
                is founded for 30 days. You stop being its harbour master.
              </p>
            </template>
            <template #footer>
              <div class="flex w-full flex-wrap justify-end gap-2">
                <UButton
                  label="Keep it open"
                  color="neutral"
                  variant="outline"
                  @click="confirmClose = false"
                />
                <UButton
                  color="error"
                  icon="i-lucide-door-closed"
                  :label="`Close ${port.public.name} for good`"
                  :loading="closing"
                  data-testid="dashboard-close-confirm"
                  @click="close"
                />
              </div>
            </template>
          </UModal>
        </section>
      </template>
    </UContainer>
  </div>
</template>
