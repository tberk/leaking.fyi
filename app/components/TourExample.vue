<script setup lang="ts">
defineProps<{
  title: string
  links: { label: string, href: string | null }[]
  file: string
  code: string
  guide: `/${string}`
  guideTitle: string
}>()
</script>

<template>
  <section class="grid items-start gap-5 border-t border-default py-7 lg:grid-cols-2 lg:gap-10">
    <div>
      <h2 class="text-xl font-semibold text-highlighted">
        {{ title }}
      </h2>
      <p class="mt-2 text-muted">
        <slot />
      </p>
      <div class="mt-4 flex flex-wrap gap-2">
        <template
          v-for="link in links"
          :key="link.label"
        >
          <UButton
            v-if="link.href"
            :to="link.href"
            external
            target="_blank"
            trailing-icon="i-lucide-arrow-up-right"
            :label="link.label"
            color="neutral"
            variant="outline"
          />
        </template>
      </div>
    </div>
    <div class="min-w-0">
      <figure class="overflow-hidden rounded-lg border border-default bg-elevated">
        <figcaption class="border-b border-default px-4 py-2 font-mono text-xs wrap-anywhere text-muted">
          {{ file }}
        </figcaption>
        <pre class="p-4 text-sm wrap-anywhere whitespace-pre-wrap"><code>{{ code }}</code></pre>
      </figure>
      <a
        :href="docsUrl(guide)"
        class="mt-3 inline-flex items-center gap-2 text-sm font-medium text-sky-700 hover:underline dark:text-primary"
        target="_blank"
        rel="noopener"
      >
        <UIcon name="i-lucide-book-open" />
        {{ guideTitle }}
      </a>
    </div>
  </section>
</template>
