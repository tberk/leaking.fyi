<script setup lang="ts">
/**
 * The social image of a host: the port's name on its flag, or the sea's on
 * the apex. Everything it shows comes from the request's site config, which
 * Nuxt Tenancy sets per port, so one template serves every host and the
 * image's cache must keep hosts apart.
 *
 * `flag` is only in the image's URL so that a new flag is a new image: the
 * image is cached by its URL, by this server and by browsers and Cloudflare.
 * It is one of the flag colours a port can have, never a visitor's text.
 */
const { flag = '' } = defineProps<{ flag?: string }>()

const site = useSiteConfig()
const host = computed(() => new URL(site.url).host)
const isSea = computed(() => site.name === SEA_SITE.name)
// Deep sea on the apex and the operator host, the flag on a port.
const background = computed(() => /^#[0-9a-f]{6}$/i.test(flag) ? flag : '#0c4a6e')
</script>

<template>
  <div
    class="flex h-full w-full flex-col justify-between p-[72px] text-white"
    :style="{ backgroundColor: background }"
  >
    <div class="flex items-center text-[36px] font-bold">
      <span>leaking.fyi</span>
    </div>
    <div class="flex flex-col">
      <h1
        class="m-0 font-bold leading-none"
        :class="isSea ? 'text-[120px]' : 'text-[148px]'"
      >
        {{ isSea ? 'Every ship leaks.' : site.name }}
      </h1>
      <p class="m-0 mt-6 text-[44px] opacity-90">
        {{ isSea ? 'No port does.' : host }}
      </p>
    </div>
    <p class="m-0 text-[30px] opacity-80">
      {{ isSea ? 'A trading game in which every port is a tenant.' : 'A port of leaking.fyi, a trading game in which every port is a tenant.' }}
    </p>
  </div>
</template>
