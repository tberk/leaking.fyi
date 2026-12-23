<script setup lang="ts">
const columns = [
  { key: 'without', label: 'Plain Nuxt' },
  { key: 'own', label: 'Nuxt Tenancy' },
] as const
</script>

<template>
  <section
    id="cache-leak"
    aria-labelledby="cache-leak-title"
    class="grid items-center gap-6 md:grid-cols-2 md:gap-x-8 lg:gap-x-16"
  >
    <div>
      <h2
        id="cache-leak-title"
        class="text-[clamp(1.55rem,7vw,1.875rem)] font-bold text-highlighted lg:text-4xl"
      >
        See a tenant leak
      </h2>
      <p class="mt-3 max-w-lg text-muted lg:text-lg">
        Two test apps, separate from this site, cache <code>/</code> for 60 seconds.
        Saltwick visits first. In plain Nuxt, every other host then gets Saltwick’s page.
      </p>
      <p class="mt-3 max-w-lg text-muted">
        By default, Nitro’s route cache ignores the hostname.
        Nuxt Tenancy adds the host and tenant ID to the key of every cached route rule.
      </p>
      <slot />
    </div>
    <div class="paper-panel min-w-0 px-3 py-4 sm:p-6">
      <table class="w-full text-left text-sm sm:text-base">
        <caption class="sr-only">
          Page served to each host, in order of request
        </caption>
        <thead class="border-b border-default text-muted">
          <tr>
            <th
              scope="col"
              class="py-2 pr-2 font-medium"
            >
              Visitor
            </th>
            <th
              v-for="column in columns"
              :key="column.key"
              scope="col"
              class="px-2 py-2 font-medium"
            >
              {{ column.label }}
            </th>
          </tr>
        </thead>
        <tbody class="divide-y divide-default">
          <tr
            v-for="(visit, index) in CACHE_LEAK"
            :key="visit.host"
          >
            <th
              scope="row"
              class="py-3 pr-2 font-semibold text-highlighted"
            >
              {{ index + 1 }}. {{ visit.name }}
            </th>
            <td
              v-for="column in columns"
              :key="column.key"
              class="px-2 py-3"
            >
              <span :class="['flex flex-wrap items-center gap-x-1.5 font-mono text-xs sm:text-sm', visit[column.key] === visit.own ? 'text-success' : 'font-semibold text-error']">
                <UIcon
                  :name="visit[column.key] === visit.own ? 'i-lucide-circle-check' : 'i-lucide-circle-x'"
                  class="hidden size-4 shrink-0 min-[440px]:block"
                />
                {{ visit[column.key] }}
                <span
                  v-if="visit[column.key] !== visit.own"
                  class="font-sans"
                >Leaked</span>
              </span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>
