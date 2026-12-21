<script setup lang="ts">
import type { PublicTenant } from '#tenancy'
import type { Captain } from '#shared/types/captains'
import type { SeaEvent } from '#shared/types/market'

const props = defineProps<{
  captain: Captain
  ports: PublicTenant[]
  event: SeaEvent | null
  loading: boolean
  disabled: boolean
  sailingTo: string | null
}>()
const emit = defineEmits<{ sail: [to: string] }>()

const remaining = computed(() => voyagesLeft(props.captain))
const destinations = computed(() => props.ports
  .filter(port => port.id !== props.captain.port && !port.public.founded)
  .map(port => ({ ...port, blockaded: isBlockaded(port.id, props.event) })))
// Founded ports may be many, so they are picked from a list. Events fall on
// seeded ports only, so none of them is blockaded.
const foundedDestinations = computed(() => props.ports
  .filter(port => port.id !== props.captain.port && port.public.founded)
  .map(port => ({ label: port.public.name, value: port.id })))
const foundedDestination = ref<string | undefined>()
const selectedName = computed(() => foundedDestinations.value.find(port => port.value === foundedDestination.value)?.label)
</script>

<template>
  <div>
    <USkeleton
      v-if="loading"
      class="h-24"
    />
    <p
      v-else-if="!ports.length"
      role="alert"
      class="text-error"
    >
      {{ $t('error.failed.text') }}
    </p>
    <template v-else>
      <p class="text-sm text-muted">
        <template v-if="remaining">
          {{ $t('captain.sailing') }}
        </template>
        <template v-else>
          {{ $t('captain.failures.sail.noVoyages') }}
        </template>
      </p>
      <ul class="mt-3 flex flex-wrap gap-2">
        <li
          v-for="destination in destinations"
          :key="destination.id"
        >
          <UButton
            :icon="destination.blockaded ? 'i-lucide-ban' : 'i-lucide-sailboat'"
            :label="destination.blockaded ? $t('captain.blockaded', { port: destination.public.name }) : $t('captain.sailTo', { port: destination.public.name })"
            :color="destination.blockaded ? 'neutral' : 'primary'"
            :variant="destination.blockaded ? 'outline' : 'solid'"
            :disabled="disabled || !remaining || destination.blockaded"
            :loading="sailingTo === destination.id"
            @click="emit('sail', destination.id)"
          />
        </li>
      </ul>
      <div
        v-if="foundedDestinations.length"
        class="mt-3 flex flex-wrap items-center gap-2"
        data-testid="founded-destinations"
      >
        <USelect
          v-model="foundedDestination"
          :items="foundedDestinations"
          :placeholder="$t('captain.foundedPort')"
          :aria-label="$t('captain.foundedPortLabel')"
          class="w-48 max-w-full"
          :disabled="disabled || !remaining"
        />
        <UButton
          v-if="selectedName"
          icon="i-lucide-sailboat"
          :label="$t('captain.sailTo', { port: selectedName })"
          :disabled="disabled || !remaining"
          :loading="sailingTo === foundedDestination"
          @click="foundedDestination && emit('sail', foundedDestination)"
        />
      </div>
    </template>
  </div>
</template>
