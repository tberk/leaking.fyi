<script setup lang="ts">
import type { ClosedPortResponse, DashboardRefusal, DashboardResponse, PortSettings } from '#shared/types/harbour-office'

// Ports only: the apex has no harbour master, and gets the 404.
definePageMeta({ tenancy: 'tenant' })

const port = useTenant()
const tenancy = useTenancy()
const route = useRoute()
const router = useRouter()
const { chartUrl, pageUrl } = useSeaLinks()
const { t } = useI18n()

useSeoMeta({
  title: () => t('dashboard.title', { port: port.value?.public.name ?? '' }),
  description: () => t('dashboard.description'),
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
    // A full load, below the prefix of this place.
    window.location.replace(pageUrl('/dashboard?saved'))
  }
  catch (caught) {
    const status = (caught as { statusCode?: number }).statusCode
    failure.value = status === 429 ? t('dashboard.failures.tooMany') : t('dashboard.failures.save')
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
    failure.value = t('dashboard.failures.close')
  }
  finally {
    closing.value = false
  }
}

const portName = (id: string) => displayPortName(id)
const foundedOn = computed(() => dashboard.value?.port.foundedAt.slice(0, 10))
/** A time as the server sent it, in UTC, the same on the server and in the browser. */
const utcTime = (iso: string) => `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`
const ships = (count: number) => t('amount.ships', { n: count }, count)
/** Where the ships lying here went, such as "2 ships to Saltwick and one ship to Gullhaven". */
const movedTo = computed(() => {
  const parts = (closed.value?.movedTo ?? []).map(entry => t('dashboard.closed.movedTo', { ships: ships(entry.ships), port: portName(entry.port) }))
  return parts.length > 1 ? t('common.list', { items: parts.slice(0, -1).join(', '), last: parts.at(-1) }) : parts[0] ?? ''
})
const coins = (count: number) => coinsAmount(t, count)
</script>

<template>
  <div v-if="port">
    <div
      class="h-2 bg-(--flag)"
      aria-hidden="true"
    />
    <UContainer class="py-12 sm:py-16">
      <p class="text-sm font-medium tracking-wide text-muted uppercase">
        {{ $t('dashboard.kicker') }}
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
            {{ $t('dashboard.refused.title', { port: port.public.name }) }}
          </h2>
        </template>
        <p class="text-muted">
          <template v-if="port.public.founded">
            {{ $t('dashboard.refused.founded') }}
          </template>
          <template v-else>
            {{ $t('dashboard.refused.seeded', { port: port.public.name }) }}
          </template>
        </p>
        <template #footer>
          <div class="flex flex-wrap gap-2">
            <UButton
              :to="pageUrl('/')"
              external
              icon="i-lucide-anchor"
              :label="$t('common.toQuay')"
            />
            <UButton
              v-if="chartUrl"
              :to="`${chartUrl}found`"
              external
              icon="i-lucide-flag"
              :label="$t('dashboard.refused.found')"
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
            {{ $t('dashboard.closed.title', { port: port.public.name }) }}
          </h2>
        </template>
        <div class="space-y-3 text-muted">
          <i18n-t
            keypath="dashboard.closed.text"
            tag="p"
            scope="global"
          >
            <template #host>
              <span class="font-mono">{{ tenancy?.host }}</span>
            </template>
          </i18n-t>
          <p
            v-if="closed.moved || closed.turnedBack"
            data-testid="dashboard-closed-ships"
          >
            <template v-if="closed.moved">
              {{ $t('dashboard.closed.moved', { moves: movedTo }) }}
            </template>
            <template v-if="closed.turnedBack">
              {{ $t('dashboard.closed.turnedBack', { n: closed.turnedBack }, closed.turnedBack) }}
            </template>
          </p>
        </div>
        <template #footer>
          <UButton
            v-if="chartUrl"
            :to="chartUrl"
            external
            icon="i-lucide-map"
            :label="$t('common.toChart')"
          />
        </template>
      </UCard>

      <template v-else-if="dashboard">
        <i18n-t
          keypath="dashboard.intro"
          tag="p"
          class="mt-2 max-w-2xl text-sm text-muted"
          scope="global"
        >
          <template #day>
            {{ foundedOn }}
          </template>
          <template #host>
            <span class="font-mono">{{ tenancy?.host }}</span>
          </template>
        </i18n-t>

        <UAlert
          v-if="saved"
          class="mt-6 max-w-2xl"
          color="success"
          variant="subtle"
          icon="i-lucide-circle-check"
          :title="$t('dashboard.saved.title')"
          :description="$t('dashboard.saved.text')"
          data-testid="dashboard-saved"
        />

        <dl class="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div class="rounded-lg border border-default p-4">
            <dt class="text-sm text-muted">
              {{ $t('dashboard.fees.title') }}
            </dt>
            <dd
              class="mt-1 text-2xl font-semibold text-highlighted tabular-nums"
              data-testid="dashboard-fees"
            >
              {{ coins(dashboard.fees.earned) }}
            </dd>
            <dd class="mt-1 text-sm text-muted">
              {{ $t('dashboard.fees.text', { n: dashboard.fees.dockings }, dashboard.fees.dockings) }}
            </dd>
          </div>
          <div class="rounded-lg border border-default p-4">
            <dt class="text-sm text-muted">
              {{ $t('dashboard.trades.title') }}
            </dt>
            <dd
              class="mt-1 text-2xl font-semibold text-highlighted tabular-nums"
              data-testid="dashboard-trades"
            >
              {{ dashboard.ledger.count }}
            </dd>
            <dd class="mt-1 text-sm text-muted">
              {{ $t('dashboard.trades.text') }}
            </dd>
          </div>
          <div class="rounded-lg border border-default p-4">
            <dt class="text-sm text-muted">
              {{ $t('dashboard.charter.title') }}
            </dt>
            <dd
              class="mt-1 text-2xl font-semibold text-highlighted"
              data-testid="dashboard-charter"
            >
              {{ dashboard.port.charter ? $t('dashboard.charter.held') : $t('dashboard.charter.none') }}
            </dd>
            <dd class="mt-1 text-sm text-muted">
              {{ $t('dashboard.charter.text') }}
            </dd>
          </div>
          <div class="rounded-lg border border-default p-4">
            <dt class="text-sm text-muted">
              {{ $t('dashboard.abandoned.title') }}
            </dt>
            <dd
              class="mt-1 text-2xl font-semibold text-highlighted tabular-nums"
              data-testid="dashboard-abandoned-at"
            >
              {{ utcTime(dashboard.abandonedAt) }}
            </dd>
            <dd class="mt-1 text-sm text-muted">
              {{ $t('dashboard.abandoned.text') }}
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
              {{ $t('dashboard.settings.title') }}
            </h2>
            <UFormField
              :label="$t('dashboard.settings.fee', { fee: coins(settings.fee) })"
              :help="$t('dashboard.settings.feeHelp')"
            >
              <USlider
                v-model="settings.fee"
                :min="HARBOUR_FEE_RANGE[0]"
                :max="HARBOUR_FEE_RANGE[1]"
                class="mt-2"
                :aria-label="$t('dashboard.settings.feeLabel')"
                data-testid="dashboard-fee"
              />
            </UFormField>
            <FlagPicker
              v-model="settings.flag"
              :legend="$t('dashboard.settings.flag')"
            />
            <div>
              <h3 class="text-sm font-medium text-highlighted">
                {{ $t('dashboard.settings.goods') }}
              </h3>
              <p class="mt-2 flex flex-wrap gap-2">
                <UBadge
                  v-for="good in dashboard.port.produces"
                  :key="good"
                  :icon="GOODS[good].icon"
                  :label="$t('dashboard.settings.produced', { good: $t(`goods.${good}`) })"
                  color="neutral"
                  variant="soft"
                />
                <UBadge
                  v-for="good in dashboard.port.wants"
                  :key="good"
                  :icon="GOODS[good].icon"
                  :label="$t('dashboard.settings.wanted', { good: $t(`goods.${good}`) })"
                  color="neutral"
                  variant="outline"
                />
              </p>
              <p class="mt-2 text-sm text-muted">
                {{ $t('dashboard.settings.goodsText') }}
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
              :label="$t('dashboard.settings.save')"
              :loading="saving"
              :disabled="saving || !changed"
            />
          </form>

          <section aria-labelledby="dashboard-ledger">
            <h2
              id="dashboard-ledger"
              class="font-semibold text-highlighted"
            >
              {{ $t('common.ledger') }}
            </h2>
            <p class="mt-1 text-sm text-muted">
              {{ $t('dashboard.ledger', { port: port.public.name }) }}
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
              {{ $t('common.noTrade') }}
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
            {{ $t('dashboard.close.title') }}
          </h2>
          <p class="mt-2 text-sm text-muted">
            {{ $t('dashboard.close.text', { port: portName(dashboard.movesTo) }) }}
          </p>
          <UModal
            v-model:open="confirmClose"
            :title="$t('dashboard.close.confirm', { port: port.public.name })"
            :description="$t('dashboard.close.undone')"
          >
            <UButton
              class="mt-4"
              color="error"
              variant="outline"
              icon="i-lucide-door-closed"
              :label="$t('dashboard.close.action', { port: port.public.name })"
            />
            <template #body>
              <p class="text-muted">
                {{ $t('dashboard.close.body', { port: port.public.name, trades: $t('amount.trades', { n: dashboard.ledger.count }, dashboard.ledger.count) }) }}
              </p>
            </template>
            <template #footer>
              <div class="flex w-full flex-wrap justify-end gap-2">
                <UButton
                  :label="$t('dashboard.close.keep')"
                  color="neutral"
                  variant="outline"
                  @click="confirmClose = false"
                />
                <UButton
                  color="error"
                  icon="i-lucide-door-closed"
                  :label="$t('dashboard.close.forGood', { port: port.public.name })"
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
