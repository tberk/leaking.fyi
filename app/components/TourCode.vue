<script setup lang="ts">
defineProps<{
  file: string
  code: string
}>()
</script>

<template>
  <figure class="overflow-hidden rounded-lg border border-default bg-elevated">
    <figcaption class="border-b border-default px-4 py-2 font-mono text-xs wrap-anywhere text-muted">
      {{ file }}
    </figcaption>
    <pre class="p-4 text-sm wrap-anywhere whitespace-pre-wrap"><code>{{ code }}</code></pre>
  </figure>
</template>
