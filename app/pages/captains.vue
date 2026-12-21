<script setup lang="ts">
// The apex only: a port gets the 404.
definePageMeta({ tenancy: 'apex' })

useSeoMeta({
  title: 'Captains',
  description: 'Today\'s standings and yesterday\'s final table of the captains of leaking.fyi.',
})

const { data: tables, error } = await useFetch('/api/captains')
</script>

<template>
  <UContainer class="sea-width py-12 sm:py-16">
    <ChapterIntro illustration="captains">
      <h1 class="text-3xl font-bold text-highlighted sm:text-4xl">
        Captains
      </h1>
      <p class="mt-4 max-w-2xl text-lg text-muted">
        Every captain starts the day with 100 coins and an empty hold, and the day's score is the coins at its end.
        Days turn at midnight UTC. A captain is on the table once they sail or trade, and of two with as many coins,
        the one who got there first ranks higher.
      </p>
    </ChapterIntro>

    <UAlert
      v-if="error || !tables"
      class="mt-10"
      color="error"
      variant="subtle"
      icon="i-lucide-circle-x"
      title="The captains' table could not be read."
    />

    <div
      v-else
      class="mt-10 grid gap-10 lg:grid-cols-2 lg:gap-12"
    >
      <StandingsTable
        :table="tables.today"
        title="Today's standings"
        empty="No captain has sailed or traded yet today."
        data-testid="standings-today"
      />
      <StandingsTable
        :table="tables.yesterday"
        title="Yesterday's final table"
        empty="No captain sailed or traded yesterday."
        data-testid="standings-yesterday"
      />
    </div>
  </UContainer>
</template>
