<script setup lang="ts">
import type { NuxtError } from '#app'

const props = defineProps<{ error: NuxtError }>()

const tenancy = useTenancy()
const { chartUrl } = useSeaLinks()
const { t } = useI18n()

// An unknown host is a subdomain that is no port: uncharted waters.
const uncharted = computed(() => props.error.status === 404 && tenancy.value?.state === 'unknown')
const notFound = computed(() => props.error.status === 404)

useSeoMeta({
  title: () => uncharted.value ? t('error.uncharted.title') : notFound.value ? t('error.notFound.tab') : t('error.failed.title'),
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
          {{ uncharted ? $t('error.uncharted.title') : notFound ? $t('error.notFound.title') : $t('error.failed.title') }}
        </h1>
        <p class="mt-4 max-w-xl text-lg text-muted">
          <template v-if="uncharted">
            {{ $t('error.uncharted.text', { host: tenancy?.host }) }}
          </template>
          <template v-else-if="notFound">
            {{ $t('error.notFound.text') }}
          </template>
          <template v-else>
            {{ $t('error.failed.text') }}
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
            :label="$t('common.toChart')"
          />
        </p>
      </UContainer>
    </SiteFrame>
  </UApp>
</template>
