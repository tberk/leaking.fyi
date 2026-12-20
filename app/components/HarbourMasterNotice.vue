<script setup lang="ts">
import type { PublicTenant } from '#tenancy'
import type { HarbourMasterResponse } from '#shared/types/harbour-office'

// Only the browser checks for an active harbour master session.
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
