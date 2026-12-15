<script setup lang="ts">
import type { PublicTenant } from '#tenancy'
import type { HarbourMasterResponse } from '#shared/types/harbour-office'

// The harbour master's cookie belongs to this host, so whether this browser
// holds it is asked in the browser only: the quay is cached per host, not per
// cookie.
defineProps<{ port: PublicTenant }>()

const { data } = useFetch<HarbourMasterResponse>('/api/harbour-master', { server: false })
</script>

<template>
  <UAlert
    v-if="data?.harbourMaster"
    color="primary"
    variant="subtle"
    icon="i-lucide-flag"
    :title="$t('harbourMaster.title', { port: port.public.name })"
    :description="$t('harbourMaster.text')"
    :actions="[{ label: $t('harbourMaster.open'), to: '/dashboard', icon: 'i-lucide-gauge', color: 'primary', variant: 'solid', size: 'sm' }]"
    data-testid="harbour-master"
  />
</template>
