<script setup lang="ts">
const props = defineProps<{ tide: TideObservation }>()
const current = ref<TideObservation | null>()
const failed = ref(false)

// Request just the public HTML on the browser's own origin. The JSON payload
// and scheduled checks can have different cache entries. Development host
// simulation needs the override cookie to resolve the same tenant.
onMounted(async () => {
  try {
    const body = await $fetch<string>('/tides', {
      responseType: 'text',
      cache: 'no-store',
      credentials: import.meta.dev ? 'same-origin' : 'omit',
      redirect: 'error',
      retry: 0,
    })
    const mark = readTideDocument(body)
    if (mark?.port === props.tide.port && mark.host === props.tide.host)
      current.value = mark
    else
      failed.value = true
  }
  catch {
    failed.value = true
  }
})
</script>

<template>
  <section
    aria-labelledby="ship-log-tide"
    class="space-y-2 rounded-lg bg-elevated p-3 text-sm wrap-anywhere"
  >
    <h3
      id="ship-log-tide"
      class="font-semibold text-highlighted"
    >
      Tide Report cache
    </h3>
    <p>
      Render ID
      <code
        class="block"
        data-testid="tide-render"
      >{{ tide.id }}</code>
    </p>
    <p role="status">
      <template v-if="failed">
        Could not verify the current render for this port.
      </template>
      <template v-else-if="!current">
        Comparing this page with the cache…
      </template>
      <template v-else-if="current.id === tide.id">
        The cache returned the same render.
      </template>
      <template v-else>
        The cache now returns <code>{{ current.id }}</code>. Reload for the latest report.
      </template>
    </p>
    <p class="text-muted">
      {{ tide.host }} · {{ tide.at.slice(11, 19) }} UTC · Fresh for {{ TIDE_SWR_SECONDS }} seconds.
      After expiry, the first request can still get this copy while Nitro refreshes it.
    </p>
  </section>
</template>
