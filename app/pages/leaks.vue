<script setup lang="ts">
import type { SeaLeakRun } from '#shared/types/leaks'

definePageMeta({ tenancy: 'apex' })

useSeoMeta({
  title: 'Leak report',
  description: 'Six isolation checks for every host on leaking.fyi, updated every ten minutes.',
})

const { data: summary, error } = await useFetch('/api/leaks/sea')

function failures(run: SeaLeakRun) {
  return run.hosts.flatMap(report => report.checks
    .filter(check => check.status === 'fail')
    .map(check => ({ host: report.host, ...check })))
}

// A pass from hours ago is no evidence about the site now. Never show it as one.
const verdict = computed(() => {
  const { latest, outdated } = summary.value ?? {}
  if (!latest)
    return null
  const checked = `${latest.hosts.length} hosts at ${formatTime(latest.finishedAt)}`
  if (outdated) {
    return {
      color: latest.passed ? 'warning' as const : 'error' as const,
      icon: 'i-lucide-clock-alert',
      title: 'These results are out of date',
      description: `The last run checked ${checked} and ${latest.passed ? 'passed' : 'failed'}. Scheduled checks may have stopped.`,
    }
  }
  return latest.passed
    ? { color: 'success' as const, icon: 'i-lucide-circle-check', title: 'All isolation checks passed', description: `Checked ${checked}.` }
    : { color: 'error' as const, icon: 'i-lucide-circle-x', title: 'One or more isolation checks failed', description: `Checked ${checked}.` }
})

function formatTime(iso: string): string {
  return `${iso.slice(0, 10)} ${iso.slice(11, 19)} UTC`
}
</script>

<template>
  <UContainer class="sea-width py-12 sm:py-16">
    <ChapterIntro illustration="leaks">
      <h1 class="text-3xl font-bold text-highlighted sm:text-4xl">
        Leak report
      </h1>
      <p class="mt-4 max-w-2xl text-lg text-muted">
        Can one tenant see another tenant’s data? Every ten minutes, the server tests each host.
        Open any result to see what it found. A failed check can also mean a route was unavailable.
      </p>

      <p class="mt-3 max-w-2xl text-muted">
        Each port has a private marker called a canary. The server searches responses for these markers
        and tests a temporary session on other hosts, including up to three randomly selected founded ports.
        The cache check compares render IDs on repeated reads of the Tide Report page and payload.
        Both have a {{ TIDE_SWR_SECONDS }}-second cache lifetime.
      </p>
    </ChapterIntro>

    <CacheLeak class="mt-10" />
    <CacheLeakCode class="mt-6" />

    <h2 class="mt-12 text-2xl font-bold text-highlighted">
      Checks on this site
    </h2>

    <UAlert
      v-if="error || !summary?.latest || !verdict"
      class="mt-4"
      color="error"
      variant="subtle"
      icon="i-lucide-circle-x"
      title="The leak report could not be read."
    />

    <template v-else>
      <UAlert
        class="mt-4"
        :color="verdict.color"
        variant="subtle"
        :icon="verdict.icon"
        :title="verdict.title"
        :description="verdict.description"
        data-testid="leaks-verdict"
      />

      <!-- Relative, so the scroll box also clips the cells' absolutely
           positioned screen-reader labels, which would otherwise widen the page. -->
      <div class="paper-panel relative mt-8 overflow-x-auto p-4 sm:p-6">
        <table class="w-full min-w-xl text-left text-sm">
          <thead class="border-b border-default text-muted">
            <tr>
              <th
                scope="col"
                class="py-2 pr-4 font-medium"
              >
                Host
              </th>
              <th
                v-for="(check, id) in LEAK_CHECKS"
                :key="id"
                scope="col"
                class="px-2 py-2 font-medium"
              >
                <a
                  :href="docsUrl(check.guide)"
                  class="hover:text-highlighted hover:underline"
                  target="_blank"
                  rel="noopener"
                >{{ check.label }}</a>
              </th>
            </tr>
          </thead>
          <tbody class="divide-y divide-default">
            <tr
              v-for="report in summary.latest.hosts"
              :key="report.host"
              :data-host="report.host"
            >
              <th
                scope="row"
                class="py-3 pr-4 font-mono font-normal"
              >
                {{ report.host }}
              </th>
              <td
                v-for="check in report.checks"
                :key="check.id"
                class="px-2 py-3 align-top"
                :data-check="check.id"
                :data-status="check.status"
              >
                <details class="max-w-64">
                  <summary class="cursor-pointer whitespace-nowrap">
                    <UIcon
                      :name="LEAK_STATUS[check.status].icon"
                      :class="['size-5 align-middle', LEAK_STATUS[check.status].color]"
                    />
                    <span class="sr-only">{{ LEAK_CHECKS[check.id].label }} {{ LEAK_STATUS[check.status].label }}</span>
                    <span
                      v-if="check.tideRenderId"
                      class="text-success"
                    >Hit <span class="font-mono">{{ check.tideRenderId.slice(0, 8) }}</span></span>
                  </summary>
                  <p class="mt-2 w-52 text-xs wrap-anywhere text-muted">
                    {{ check.detail }}
                  </p>
                </details>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <section
        class="mt-12 max-w-2xl"
        aria-labelledby="leaks-last-failure"
      >
        <h2
          id="leaks-last-failure"
          class="font-semibold text-highlighted"
        >
          The last failure
        </h2>
        <template v-if="summary.lastFailure">
          <p class="mt-2 text-muted">
            The run at {{ formatTime(summary.lastFailure.finishedAt) }} failed:
          </p>
          <ul class="mt-3 space-y-2 text-sm">
            <li
              v-for="failure in failures(summary.lastFailure)"
              :key="`${failure.host}-${failure.id}`"
            >
              <span class="font-mono">{{ failure.host }}</span>:
              {{ LEAK_CHECKS[failure.id].title.toLowerCase() }}. {{ failure.detail }}
            </li>
          </ul>
        </template>
        <p
          v-else
          class="mt-2 text-muted"
        >
          No run has failed since the records began.
        </p>
      </section>
    </template>
  </UContainer>
</template>
