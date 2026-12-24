<script setup lang="ts">
// Show the files the test builds, so the code and its results cannot drift.
import withoutConfig from '~~/examples/shared-cache/without/nuxt.config.ts?raw'
import withoutMiddleware from '~~/examples/shared-cache/without/server/middleware/tenant.ts?raw'
import withoutApp from '~~/examples/shared-cache/without/app/app.vue?raw'
import withConfig from '~~/examples/shared-cache/with/nuxt.config.ts?raw'
import withApp from '~~/examples/shared-cache/with/app/app.vue?raw'

const apps = [
  {
    name: 'Plain Nuxt',
    root: 'examples/shared-cache/without',
    files: [
      { path: 'nuxt.config.ts', code: withoutConfig },
      { path: 'server/middleware/tenant.ts', code: withoutMiddleware },
      { path: 'app/app.vue', code: withoutApp },
    ],
  },
  {
    name: 'Nuxt Tenancy',
    root: 'examples/shared-cache/with',
    files: [
      { path: 'nuxt.config.ts', code: withConfig },
      { path: 'app/app.vue', code: withApp },
    ],
  },
]
</script>

<template>
  <details class="border-y border-default py-4">
    <summary class="font-semibold text-highlighted">
      Compare the code
    </summary>
    <p class="mt-3 max-w-2xl text-muted">
      The project’s tests build both apps and check the results above.
      You can also fix plain Nuxt with <code>cache: { swr: true, maxAge: 60, varies: ['host'] }</code>,
      as long as you remember it on every cached rule.
    </p>
    <div class="mt-5 grid items-start gap-6 lg:grid-cols-2 lg:gap-10">
      <section
        v-for="app in apps"
        :key="app.name"
        :aria-label="app.name"
        class="min-w-0 space-y-4"
      >
        <h3 class="font-semibold text-highlighted">
          {{ app.name }}
        </h3>
        <TourCode
          v-for="file in app.files"
          :key="file.path"
          :file="file.path"
          :source="`${app.root}/${file.path}`"
          :code="file.code.trim()"
        />
      </section>
    </div>
    <a
      :href="docsUrl('/guide/caching')"
      class="mt-4 inline-flex items-center gap-2 text-sm font-medium text-sky-700 hover:underline dark:text-primary"
      target="_blank"
      rel="noopener"
    >
      <UIcon name="i-lucide-book-open" />
      Caching by tenant and host
    </a>
  </details>
</template>
