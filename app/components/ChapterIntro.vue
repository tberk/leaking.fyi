<script setup lang="ts">
defineProps<{ illustration: 'captains' | 'charter' | 'leaks' | 'instruments' }>()
</script>

<template>
  <div class="flex items-center justify-between gap-6">
    <div class="min-w-0">
      <slot />
    </div>
    <img
      :src="`/art/${illustration}.webp`"
      alt=""
      width="544"
      height="340"
      class="hidden w-1/4 max-w-80 shrink-0 md:block"
    >
  </div>
</template>

<style scoped>
img { animation: settle 550ms ease-out; }
@keyframes settle {
  from { transform: translateY(8px) rotate(3deg); opacity: 0.45; }
}
</style>
