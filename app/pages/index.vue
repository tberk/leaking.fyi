<script setup lang="ts">
// The same path is the sea chart on the apex and the quay on a port.
const tenant = useTenant()
const tenancy = useTenancy()
</script>

<template>
  <SeaChart v-if="tenancy?.state === 'apex'" />
  <PortQuay
    v-else-if="tenant"
    :port="tenant"
  />
</template>
