<script setup lang="ts">
const tenant = useTenant()
const tenancy = useTenancy()

useSeoMeta({
  title: () => tenant.value ? `${tenant.value.id} · leaking.fyi` : 'leaking.fyi',
  description: 'A trading game in which every port is a tenant.',
})
</script>

<template>
  <UContainer class="py-24">
    <h1 class="text-4xl font-bold">
      {{ tenant ? tenant.id : 'leaking.fyi' }}
    </h1>
    <p class="mt-4 text-muted">
      A trading game in which every port is a tenant. The sea is being charted.
    </p>
    <p
      class="mt-8 font-mono text-sm text-dimmed"
      data-testid="tenancy"
    >
      {{ tenancy?.state }} · {{ tenancy?.host }}
    </p>
  </UContainer>
</template>
