<script setup lang="ts">
import type { HostLeakReport, HostLeakResult } from '#shared/types/leaks'

const tenancy = useTenancy()
const latest = ref<HostLeakResult>()
const live = ref<HostLeakReport>()
const running = ref(false)
const readFailed = ref(false)
const liveError = ref('')

// The document can outlive a founding. Never attach a new owner's results to it.
const result = computed(() => live.value ?? (latest.value?.status === 'current' ? latest.value.report : null))
const changedOwner = computed(() => result.value && (
  result.value.host !== tenancy.value?.host || result.value.port !== tenancy.value?.tenantId
))
const source = computed(() => {
  if (live.value)
    return 'Live checks'
  return latest.value?.status === 'current' && latest.value.source === 'scheduled' ? 'Scheduled checks' : 'Sea-wide checks'
})

onMounted(async () => {
  try {
    latest.value = await $fetch('/api/leaks/latest', { retry: 0 })
  }
  catch {
    readFailed.value = true
  }
})

async function runLive() {
  if (running.value)
    return
  running.value = true
  liveError.value = ''
  try {
    live.value = await $fetch('/api/leaks', { retry: 0 })
  }
  catch (error) {
    liveError.value = error instanceof Error && 'statusCode' in error && error.statusCode === 429
      ? 'Live checks are busy. Try again in a minute.'
      : 'Live checks could not run.'
  }
  finally {
    running.value = false
  }
}

function timestamp(iso: string) {
  return `${iso.slice(0, 10)} ${iso.slice(11, 19)} UTC`
}
</script>

<template>
  <section aria-labelledby="ship-log-leaks">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h3
        id="ship-log-leaks"
        class="text-base font-semibold text-highlighted"
      >
        Isolation checks
      </h3>
      <UButton
        label="Run live checks"
        icon="i-lucide-refresh-cw"
        color="neutral"
        variant="outline"
        size="sm"
        :aria-disabled="running"
        :aria-busy="running"
        :ui="{ leadingIcon: running ? 'animate-spin' : '' }"
        @click="runLive"
      />
    </div>
    <div
      class="mt-2 text-sm text-muted"
      aria-live="polite"
    >
      <p v-if="changedOwner">
        This page belongs to a previous owner. Reload to see the current port.
      </p>
      <template v-else-if="result">
        <p>
          {{ source }} · <time :datetime="result.checkedAt">{{ timestamp(result.checkedAt) }}</time>
        </p>
        <ul
          class="mt-2 grid gap-2 sm:grid-cols-2"
          data-testid="leak-report"
        >
          <li
            v-for="check in result.checks"
            :key="check.id"
            class="rounded-md border border-default"
            :data-check="check.id"
            :data-status="check.status"
          >
            <details>
              <summary class="cursor-pointer px-3 py-2 text-default">
                <UIcon
                  :name="LEAK_STATUS[check.status].icon"
                  :class="['mx-1 size-4 align-text-bottom', LEAK_STATUS[check.status].color]"
                />
                {{ LEAK_CHECKS[check.id].label }}
                <span class="sr-only">{{ LEAK_STATUS[check.status].label }}</span>
              </summary>
              <div class="space-y-2 px-3 pb-3 wrap-anywhere">
                <p>{{ check.detail }}</p>
                <a
                  :href="docsUrl(LEAK_CHECKS[check.id].guide)"
                  class="font-medium text-highlighted underline"
                  target="_blank"
                  rel="noopener"
                >{{ LEAK_CHECKS[check.id].title }}</a>
              </div>
            </details>
          </li>
        </ul>
      </template>
      <p v-else-if="readFailed">
        Could not read the last scheduled check.
      </p>
      <p v-else-if="latest?.status === 'missing'">
        No scheduled result yet for this host. Checks run every ten minutes.
      </p>
      <p v-else-if="latest?.status === 'previous-owner'">
        The last check belongs to a previous owner. This port is waiting for its first check.
      </p>
      <p v-else-if="latest?.status === 'outdated'">
        The result from <time :datetime="latest.checkedAt">{{ timestamp(latest.checkedAt) }}</time>
        is outdated. The next scheduled check will replace it.
      </p>
      <p v-else>
        Reading the last check…
      </p>
      <p
        v-if="liveError"
        class="text-error"
      >
        {{ liveError }}
      </p>
    </div>
  </section>
</template>
