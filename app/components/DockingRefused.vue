<script setup lang="ts">
import type { DockingRefusal, DockingRefusalNotice, FoundingTicketRefusal } from '#shared/types/captains'

/**
 * What `/dock` says when it turns a docking ticket away, or `/harbour-master`
 * a founding ticket, and the way back.
 */
const props = defineProps<{ refusal: DockingRefusalNotice }>()

const { data: ports } = await useFetch('/api/ports', { key: 'ports', default: () => [] })
const { portUrl, chartUrl } = useSeaLinks()

const from = computed(() => {
  const port = ports.value.find(candidate => candidate.id === props.refusal.from)
  const url = port && portUrl(port.id)
  return port && url ? { name: port.public.name, url } : null
})

const REASONS: Record<DockingRefusal, string> = {
  'invalid': 'This is no docking ticket of the harbour, or it was changed on the way.',
  'elsewhere': 'This ticket is for another port: a ticket docks only at the host it names.',
  'expired': 'A docking ticket holds for a minute, and this one ran out. The port the ship left hands out another, and the voyage counts once.',
  'used': 'This ticket has docked already, and a ticket docks once.',
  'no-captain': 'The captain this ticket was for has left the sea.',
  'closed': 'The harbour takes no ships at the moment. The ship stays at sea, and the port it left hands out another ticket later.',
}

const FOUNDING_REASONS: Record<FoundingTicketRefusal, string> = {
  invalid: 'This is no ticket of the harbour office, or it was changed on the way.',
  elsewhere: 'This ticket makes the harbour master of another port: a ticket counts only at the host it names.',
  expired: 'A founding ticket holds for a minute, and this one ran out. The port stands, without a harbour master on this browser.',
  used: 'This ticket has made a harbour master already, and a port has one.',
  closed: 'The harbour office hands over no port at the moment.',
}

const reason = computed(() => props.refusal.founding ? FOUNDING_REASONS[props.refusal.docking] : REASONS[props.refusal.docking])
</script>

<template>
  <div data-testid="docking-refused">
    <h1
      class="mt-2 text-3xl font-bold text-highlighted sm:text-4xl"
      data-testid="error-title"
    >
      The harbour turned the ticket away
    </h1>
    <p
      class="mt-4 max-w-xl text-lg text-muted"
      :data-reason="refusal.docking"
      :data-founding="refusal.founding ? '' : undefined"
    >
      {{ reason }}
    </p>
    <div class="mt-8 flex flex-wrap gap-3">
      <UButton
        v-if="from"
        :to="from.url"
        external
        icon="i-lucide-arrow-left"
        :label="`Back to ${from.name}`"
      />
      <UButton
        v-if="chartUrl"
        :to="chartUrl"
        external
        icon="i-lucide-map"
        label="To the sea chart"
        :color="from ? 'neutral' : 'primary'"
        :variant="from ? 'outline' : 'solid'"
      />
    </div>
  </div>
</template>
