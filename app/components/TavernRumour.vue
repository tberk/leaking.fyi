<script setup lang="ts">
import type { TavernRumour } from '#shared/types/market'

/**
 * The port's tavern: today's rumour of another port's price for one good, and
 * how long ago it was heard. The server read that price as the other port,
 * with `runWithTenant()`: the one place where a port's data crosses to another,
 * on purpose.
 */
defineProps<{
  rumour: TavernRumour | null
}>()
</script>

<template>
  <section
    class="rounded-lg border border-default bg-elevated/50 p-4"
    aria-labelledby="market-tavern"
    data-testid="tavern"
  >
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h2
        id="market-tavern"
        class="flex items-center gap-2 font-semibold text-highlighted"
      >
        <UIcon
          name="i-lucide-beer"
          class="size-5 text-(--flag)"
          aria-hidden="true"
        />
        The tavern
      </h2>
      <UBadge
        v-if="rumour"
        :label="rumourAge(rumour.ageMinutes)"
        icon="i-lucide-clock"
        color="neutral"
        variant="soft"
        data-testid="rumour-age"
      />
    </div>

    <template v-if="rumour">
      <p
        class="mt-3 text-lg text-highlighted"
        data-testid="rumour"
        :data-rumour-port="rumour.port"
        :data-rumour-good="rumour.good"
        :data-rumour-side="rumour.side"
        :data-rumour-price="rumour.price ?? ''"
      >
        <UIcon
          :name="GOODS[rumour.good].icon"
          class="mr-1 size-4 align-[-0.125em] text-muted"
          aria-hidden="true"
        />
        {{ rumourText(rumour) }}
      </p>
      <p class="mt-2 text-sm text-muted">
        One rumour a day, and the price may have moved since it was heard. The server read it from
        {{ rumour.name }}'s own market with <code class="font-mono text-xs">runWithTenant()</code>: the one place
        where a port's data crosses to another, on purpose.
        <ULink
          :to="docsUrl('/guide/tenant-context#code-outside-a-request')"
          target="_blank"
          class="whitespace-nowrap text-primary"
        >
          How it works
        </ULink>
      </p>
    </template>
    <p
      v-else
      class="mt-3 text-muted"
      data-testid="rumour-none"
    >
      The tavern is quiet today: no rumour has reached it.
    </p>
  </section>
</template>
