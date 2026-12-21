<script setup lang="ts">
import type { GoodId } from '#shared/utils/goods'

defineProps<{ good: GoodId }>()
</script>

<template>
  <img
    :src="`/art/goods/${good}.webp`"
    class="shrink-0 object-contain"
    width="48"
    height="48"
    alt=""
  >
</template>
