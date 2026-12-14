<script setup lang="ts">
import type { NuxtError } from '#app'

const props = defineProps<{ error: NuxtError }>()

const tenancy = useTenancy()
const { chartUrl } = useSeaLinks()

// An unknown host is a subdomain that is no port: uncharted waters.
const uncharted = computed(() => props.error.status === 404 && tenancy.value?.state === 'unknown')
const notFound = computed(() => props.error.status === 404)

useSeoMeta({
  title: () => uncharted.value ? 'Uncharted waters' : notFound.value ? 'Not found' : 'Something went wrong',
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
        <p
          v-if="chartUrl"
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
