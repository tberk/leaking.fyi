<script setup lang="ts">
import type { GoodId } from '#shared/utils/goods'

/**
 * Picks a few goods by toggling them. Picking one more than `max` lets go of
 * the one picked first, so the pick is always whole. Goods in `unavailable`,
 * such as those picked for the other side of a port's trade, cannot be picked.
 */
const props = defineProps<{
  label: string
  max: number
  unavailable?: GoodId[]
}>()

const picked = defineModel<GoodId[]>({ required: true })

const labelId = useId()
const goods = Object.entries(GOODS) as [GoodId, (typeof GOODS)[GoodId]][]

function toggle(good: GoodId) {
  if (picked.value.includes(good))
    picked.value = picked.value.filter(other => other !== good)
  else
    picked.value = [...picked.value, good].slice(-props.max)
}
</script>

<template>
  <div
    role="group"
    :aria-labelledby="labelId"
  >
    <p
      :id="labelId"
      class="text-sm font-medium text-highlighted"
    >
      {{ label }}
    </p>
    <ul class="mt-2 flex flex-wrap gap-2">
      <li
        v-for="[good, { icon }] in goods"
        :key="good"
      >
        <UButton
          :icon="icon"
          :label="$t(`goods.${good}`)"
          :aria-pressed="picked.includes(good)"
          :color="picked.includes(good) ? 'primary' : 'neutral'"
          :variant="picked.includes(good) ? 'solid' : 'outline'"
          :disabled="unavailable?.includes(good)"
          :data-good="good"
          @click="toggle(good)"
        />
      </li>
    </ul>
  </div>
</template>
