<script setup lang="ts">
/**
 * The social image of a host: the port's name above its flag, or the sea's on
 * the apex. Nuxt Tenancy sets the site name and URL. The image hook in
 * server/plugins/port-images.ts checks the flag against the current owner.
 *
 * The artwork revision, port flag and durable ID are part of the signed URL
 * cached by browsers and Cloudflare. Only the flag determines the colour.
 */
const { flag = '' } = defineProps<{ revision: string, flag?: string, portId?: string }>()

const site = useSiteConfig()
const host = computed(() => new URL(site.url).host)
const isSea = computed(() => site.name === SEA_SITE.name)
// Deep sea on the apex and the operator host, the flag on a port.
const background = computed(() => /^#[0-9a-f]{6}$/i.test(flag) ? flag : '#102f44')
</script>

<template>
  <div
    class="flex h-full w-full flex-col text-white"
    :style="{ backgroundColor: background }"
  >
    <div class="relative flex h-[400px] w-full flex-col justify-center bg-[#ffedc8] pl-[56px] text-[#102f44]">
      <img
        src="/art/schooner.webp"
        width="1200"
        height="400"
        class="absolute top-0 left-0"
        alt=""
      >
      <div class="relative flex flex-col">
        <span class="text-[32px] font-bold">leaking.fyi</span>
        <h1
          class="m-0 mt-6 font-bold leading-none"
          :class="!isSea && (site.name?.length ?? 0) > 10 ? 'text-[52px]' : 'text-[82px]'"
        >
          {{ isSea ? 'One sea.' : site.name }}
        </h1>
        <p
          class="m-0 mt-2 text-[#07626b]"
          :class="isSea ? 'text-[64px] font-bold' : 'text-[28px]'"
        >
          {{ isSea ? 'Many markets.' : host }}
        </p>
      </div>
    </div>
    <div class="flex h-[200px] items-center px-[56px] text-[38px] font-bold">
      A trading game in which every port is a tenant.
    </div>
  </div>
</template>
