<script setup lang="ts">
// Only the original ports have permanent IDs. New settlements share a
// waterfront and fly the current harbour master's colours.
defineProps<{ port?: string }>()
</script>

<template>
  <svg
    viewBox="0 0 360 156"
    aria-hidden="true"
    data-testid="quay-scene"
    class="pointer-events-none fill-sky-900 dark:fill-slate-950"
  >
    <!-- A low sun by day, a crescent and navigation stars by night. -->
    <circle
      cx="134"
      cy="71"
      r="58"
      class="fill-[#ffcd75] dark:fill-sky-900"
    />
    <path
      d="M113 28A18 18 0 1 0 137 51A22 22 0 0 1 113 28Z"
      class="hidden fill-amber-100 dark:block"
    />
    <g
      stroke-linecap="round"
      fill="none"
    >
      <path
        d="M84 23V31M80 27H88M310 37V47M305 42H315M55 56V60M53 58H57M171 7V13M168 10H174"
        stroke-width="2"
        class="hidden stroke-sky-200 dark:block"
      />
      <path
        d="M38 43Q47 42 51 49Q54 41 62 40M74 32Q81 31 84 36Q88 29 94 30M94 51Q101 51 104 56Q106 50 113 49"
        stroke-width="2.5"
        class="stroke-sky-800 dark:hidden"
      />
    </g>
    <path
      d="M25 108L64 88L94 92L157 63L185 68L243 92L283 72L334 105Z"
      class="fill-sky-100 dark:fill-sky-800"
    />
    <path
      d="M15 110L42 97L70 101L99 89L156 100L212 74L245 83L303 90L347 112Z"
      class="fill-sky-200 dark:fill-sky-700"
    />
    <path
      d="M3 109Q76 105 145 109T357 110L315 118L341 122L269 132L295 136L171 152L68 139L114 134L22 123L59 117Z"
      class="fill-[#5ebec4] dark:fill-sky-800"
    />
    <image
      v-if="port"
      :href="`/art/${port}.webp`"
      x="120"
      y="-4"
      width="215"
      height="141"
    />

    <g v-else>
      <path
        d="M163 101V72L198 49L232 72V101ZM239 101V80L268 56L297 80V101Z"
        fill="#ffedd5"
      />
      <path
        d="M152 72L198 42L242 72ZM230 80L268 50L307 80ZM213 19L246 27L213 34Z"
        class="fill-(--flag)"
      />
      <path d="M212 55V17H215V55ZM180 102V78H199V102ZM207 78H220V89H207ZM247 86H259V96H247ZM271 86H283V96H271Z" />
    </g>

    <g class="fishing">
      <FishingBoat transform="translate(-20 -17) scale(1.2)" />
    </g>
    <g
      stroke-width="2.5"
      stroke-linecap="round"
      fill="none"
    >
      <path
        d="M61 125H82M101 130H129M151 119H176M177 143H200M225 124H263M276 118H303M136 136H160"
        class="stroke-sky-50 dark:stroke-sky-400"
      />
      <path
        d="M92 124H109M164 131H182M191 118H203M212 136H238M273 128H286"
        class="stroke-sky-600 dark:stroke-sky-950"
      />
    </g>
  </svg>
</template>

<style scoped>
.fishing {
  transform-origin: 87px 118px;
  animation: rock 2.4s ease-in-out 2 alternate;
}

@keyframes rock {
  0%, 100% { transform: rotate(0); }
  50% { transform: translateY(3px) rotate(5deg); }
}
</style>
