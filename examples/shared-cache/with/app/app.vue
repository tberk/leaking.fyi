<script setup lang="ts">
const tenant = useTenant()
</script>

<template>
  <h1>{{ tenant?.id ?? 'apex' }}</h1>
</template>
