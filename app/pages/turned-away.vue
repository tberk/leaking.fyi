<script setup lang="ts">
// Where `/dock` sends a ticket it turned away. Its address holds why, and
// never the ticket, so neither this page nor a log of it can give one away.
definePageMeta({ tenancy: 'tenant' })

const route = useRoute()
const refusal = readTurnedAway(route.query)
if (!refusal)
  throw createError({ status: 404, statusText: 'Page not found' })

// The status the refusal would have had as an error of `/dock`.
const status = DOCKING_REFUSAL_STATUS[refusal.docking]
setResponseStatus(status)

const { t } = useI18n()

useSeoMeta({
  title: () => t('turnedAway.tab'),
  robots: 'noindex',
})
</script>

<template>
  <UContainer class="py-24">
    <p class="font-mono text-sm text-muted">
      {{ status }}
    </p>
    <DockingRefused :refusal="refusal" />
  </UContainer>
</template>
