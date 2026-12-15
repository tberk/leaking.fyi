<script setup lang="ts">
// The same path is the sea chart on the apex, the quay on a port, and the
// operator's view on the operator host, a reserved subdomain of the apex.
const tenant = useTenant()
const tenancy = useTenancy()
</script>

<template>
  <OperatorView v-if="isOperatorHost(tenancy)" />
  <SeaChart v-else-if="tenancy?.state === 'apex'" />
  <PortQuay
    v-else-if="tenant"
    :port="tenant"
  />
</template>
