<script setup lang="ts">
/** Picks a port's flag from the harbour office's colours, each named for screen readers. */
defineProps<{ legend: string }>()

const flag = defineModel<string>({ required: true })
const name = useId()
</script>

<template>
  <fieldset>
    <legend class="text-sm font-medium text-highlighted">
      {{ legend }}
    </legend>
    <div class="mt-2 flex flex-wrap gap-2">
      <label
        v-for="(colourId, colour) in FLAG_COLOURS"
        :key="colour"
        class="relative cursor-pointer"
      >
        <input
          v-model="flag"
          type="radio"
          :name="name"
          :value="colour"
          class="peer sr-only"
          :aria-label="$t(`flags.${colourId}`)"
        >
        <span
          class="block size-8 rounded-md ring-offset-2 ring-offset-default peer-checked:ring-2 peer-checked:ring-inverted peer-focus-visible:outline-2 peer-focus-visible:outline-primary"
          :style="{ backgroundColor: colour }"
        />
      </label>
    </div>
  </fieldset>
</template>
