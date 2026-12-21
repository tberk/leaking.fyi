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
  blockaded: boolean
}>()

const { t } = useI18n()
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
        tabindex="-1"
        class="flex items-center gap-2 font-semibold text-highlighted"
      >
        <UIcon
          name="i-lucide-beer"
          class="size-5 text-(--flag)"
          aria-hidden="true"
        />
        {{ $t('tavern.title') }}
      </h2>
      <UBadge
        v-if="rumour"
        :label="rumourAge(t, rumour.ageMinutes)"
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
        {{ rumourText(t, rumour) }}
      </p>
      <p
        v-if="blockaded"
        class="mt-2 flex items-start gap-2 text-sm font-medium text-highlighted"
      >
        <UIcon
          name="i-lucide-ban"
          class="mt-0.5 size-4 shrink-0"
          aria-hidden="true"
        />
        {{ $t('events.blockade.title', { port: rumour.name }) }}
      </p>
      <p class="mt-2 text-sm text-muted">
        {{ $t('tavern.note') }}
      </p>
      <details class="mt-2 text-sm">
        <summary class="cursor-pointer font-medium text-primary">
          {{ $t('tavern.howLink') }}
        </summary>
        <i18n-t
          tag="p"
          class="my-2 text-muted"
          keypath="tavern.how"
          scope="global"
        >
          <template #port>
            {{ rumour.name }}
          </template>
          <template #code>
            <code class="font-mono text-xs">runWithTenant()</code>
          </template>
        </i18n-t>
        <ULink
          :to="docsUrl('/guide/tenant-context#code-outside-a-request')"
          target="_blank"
          class="text-primary underline underline-offset-4"
        >
          {{ $t('tavern.guide') }}
        </ULink>
      </details>
    </template>
    <p
      v-else
      class="mt-3 text-muted"
      data-testid="rumour-none"
    >
      {{ $t('tavern.quiet') }}
    </p>
  </section>
</template>
