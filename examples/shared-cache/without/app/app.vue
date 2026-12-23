<script setup lang="ts">
const tenantId = useState('tenant', () => useRequestEvent()?.context.tenantId)
</script>

<template>
  <h1>{{ tenantId ?? 'apex' }}</h1>
</template>
