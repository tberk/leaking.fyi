<script setup lang="ts">
import type { SeaLeakRun } from '#shared/types/leaks'

definePageMeta({ tenancy: 'apex' })

useSeoMeta({
  title: 'Leaks',
  description: 'The leak report of every port on leaking.fyi, checked every ten minutes.',
})

const { data: summary, error } = await useFetch('/api/leaks/sea')

function failures(run: SeaLeakRun) {
  return run.hosts.flatMap(report => report.checks
    .filter(check => check.status === 'fail')
    .map(check => ({ host: report.host, ...check })))
}

function formatTime(iso: string): string {
  return `${iso.slice(0, 10)} ${iso.slice(11, 19)} UTC`
}
</script>

<template>
  <UContainer class="py-12 sm:py-16">
    <h1 class="text-3xl font-bold text-highlighted sm:text-4xl">
      Leaks
    </h1>
    <p class="mt-4 max-w-2xl text-lg text-muted">
      Every ten minutes, the server runs the leak report against every host of the sea, one after another,
      and shows the result here, failures included.
    </p>

    <p class="mt-3 max-w-2xl text-muted">
      Inspect a port’s cache check to compare Tide Report render IDs. Each host keeps its own page and payload
      for {{ TIDE_SWR_SECONDS }} seconds. The check repeats both requests and follows stale copies through revalidation.
    </p>

    <UAlert
      v-if="error || !summary?.latest"
      class="mt-10"
      color="error"
      variant="subtle"
      icon="i-lucide-circle-x"
      title="The leak report could not be read."
    />

    <template v-else>
      <UAlert
        class="mt-10"
        :color="summary.latest.passed ? 'success' : 'error'"
        variant="subtle"
        :icon="summary.latest.passed ? 'i-lucide-circle-check' : 'i-lucide-circle-x'"
        :title="summary.latest.passed ? 'Nothing leaks.' : 'Something leaks.'"
        :description="`Checked ${summary.latest.hosts.length} hosts at ${formatTime(summary.latest.finishedAt)}.`"
        data-testid="leaks-verdict"
      />

      <div class="mt-8 overflow-x-auto">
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
                >{{ check.title }}</a>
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
                <details
                  v-if="check.tideRenderId"
                  class="max-w-64"
                >
                  <summary class="cursor-pointer whitespace-nowrap text-success">
                    Hit <span class="font-mono">{{ check.tideRenderId.slice(0, 8) }}</span>
                  </summary>
                  <p class="mt-2 text-xs wrap-anywhere text-muted">
                    {{ check.detail }}
                  </p>
                </details>
                <UTooltip
                  v-else
                  :text="check.detail"
                >
                  <UIcon
                    :name="LEAK_STATUS[check.status].icon"
                    :class="['size-5', LEAK_STATUS[check.status].color]"
                    :aria-label="`${LEAK_STATUS[check.status].label}: ${check.detail}`"
                  />
                </UTooltip>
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
