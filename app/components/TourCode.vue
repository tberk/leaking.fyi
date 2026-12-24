<script setup lang="ts">
defineProps<{
  file: string
  code: string
  /** The file's path in this repository. Leave it out for code that isn't in it. */
  source?: string
}>()
</script>

<template>
  <figure class="overflow-hidden rounded-lg border border-default bg-elevated">
    <figcaption class="border-b border-default px-4 py-2 font-mono text-xs wrap-anywhere text-muted">
      <a
        v-if="source"
        :href="sourceUrl(source)"
        class="underline underline-offset-4 hover:text-highlighted"
        target="_blank"
        rel="noopener"
      >{{ file }}</a>
      <template v-else>
        {{ file }}
      </template>
    </figcaption>
    <pre class="p-4 text-sm wrap-anywhere whitespace-pre-wrap"><code>{{ code }}</code></pre>
  </figure>
</template>
