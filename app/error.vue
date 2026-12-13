<script setup lang="ts">
import type { NuxtError } from '#app'
import type { DockingErrorData } from '#shared/types/captains'

const props = defineProps<{ error: NuxtError }>()

const tenancy = useTenancy()
const { chartUrl } = useSeaLinks()

// An unknown host is a subdomain that is no port: uncharted waters.
const uncharted = computed(() => props.error.status === 404 && tenancy.value?.state === 'unknown')
const notFound = computed(() => props.error.status === 404)

const DOCKING_REFUSALS = new Set(['invalid', 'elsewhere', 'expired', 'used', 'no-captain'])

/** A docking ticket that `/dock` turned away, with the reason it gave. */
const docking = computed((): DockingErrorData | null => {
  let data: unknown = props.error.data
  // The data of an error from a server route reaches the error page as JSON text.
  if (typeof data === 'string') {
    try {
      data = JSON.parse(data)
    }
    catch {
      return null
    }
  }
  const value = data as Partial<DockingErrorData> | null
  return value && typeof value === 'object' && typeof value.docking === 'string' && DOCKING_REFUSALS.has(value.docking)
    ? { docking: value.docking, ...(typeof value.from === 'string' && { from: value.from }) }
    : null
})

useSeoMeta({
  title: () => docking.value ? 'Ticket turned away' : uncharted.value ? 'Uncharted waters' : notFound.value ? 'Not found' : 'Something went wrong',
  robots: 'noindex',
})
</script>

<template>
  <UApp>
    <SiteFrame>
      <UContainer class="py-24">
        <p class="font-mono text-sm text-muted">
          {{ error.status }}
        </p>
        <DockingRefused
          v-if="docking"
          :refusal="docking"
        />
        <template v-else>
          <h1
            class="mt-2 text-3xl font-bold text-highlighted sm:text-4xl"
            data-testid="error-title"
          >
            {{ uncharted ? 'Uncharted waters' : notFound ? 'Nothing moored here' : 'Something went wrong' }}
          </h1>
          <p class="mt-4 max-w-xl text-lg text-muted">
            <template v-if="uncharted">
              No port has been founded at {{ tenancy?.host }}. The sea chart shows the ports there are.
            </template>
            <template v-else-if="notFound">
              There is no page at this address.
            </template>
            <template v-else>
              The server could not answer. Try again in a moment.
            </template>
          </p>
        </template>
        <p
          v-if="chartUrl && !docking"
          class="mt-8"
        >
          <UButton
            :to="chartUrl"
            external
            icon="i-lucide-map"
            label="To the sea chart"
          />
        </p>
      </UContainer>
    </SiteFrame>
  </UApp>
</template>
