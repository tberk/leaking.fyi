<script setup lang="ts">
// The same path is the guide and chart on the apex, the quay on a port, and the
// operator's view on the operator host, a reserved subdomain of the apex.
const tenant = useTenant()
const tenancy = useTenancy()
</script>

<template>
  <LazyOperatorView v-if="isOperatorHost(tenancy)" />
  <LazySeaChart v-else-if="tenancy?.state === 'apex'" />
  <LazyPortQuay
    v-else-if="tenant"
    :port="tenant"
  />
</template>
