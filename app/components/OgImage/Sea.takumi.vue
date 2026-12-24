<script setup lang="ts">
/**
 * The social image of a host: the port's name above its flag, or four ports on
 * one waterline on the apex. Nuxt Tenancy sets the site name and URL. The
 * image hook in server/plugins/port-images.ts checks the flag against the
 * current owner.
 *
 * The artwork revision, port flag and durable ID are part of the signed URL
 * cached by browsers and Cloudflare. Only the flag determines the colour.
 */
const { flag = '' } = defineProps<{ revision: string, flag?: string, portId?: string }>()

const site = useSiteConfig()
const host = computed(() => new URL(site.url).host)
const isSea = computed(() => site.name === SEA_SITE.name)
// Deep sea on the operator host, the flag on a port.
const background = computed(() => /^#[0-9a-f]{6}$/i.test(flag) ? flag : '#102f44')

// Four built-in ports on leaking.fyi, each with its flag under a matching sky.
const quays = [
  { slug: 'coral', flag: '#c2410c', sky: 'linear-gradient(#f7b267, #ffe0ad)' },
  { slug: 'kelp', flag: '#1d4ed8', sky: 'linear-gradient(#5fb0d3, #cfeaf0)' },
  { slug: 'reef', flag: '#7c3aed', sky: 'linear-gradient(#a98bd0, #ecd9ee)' },
  { slug: 'gull', flag: '#0f766e', sky: 'linear-gradient(#6cc0a6, #d6f0dc)' },
]
</script>

<template>
  <div
    v-if="isSea"
    class="relative flex h-full w-full text-[#102f44]"
    style="font-family: 'Social Sans'; background: linear-gradient(#1b7f8c 74%, #0d4a5e)"
  >
    <div
      v-for="(quay, index) in quays"
      :key="quay.slug"
      class="absolute top-0 flex h-[470px] w-[300px]"
      :style="{ left: `${index * 300}px`, backgroundImage: quay.sky }"
    >
      <div class="absolute top-[28px] left-[16px] flex h-[44px] w-[268px] items-center rounded-full bg-[#fffbf1] pl-[14px] text-[23px]">
        <div
          class="mr-[10px] h-[14px] w-[14px] rounded-full"
          :style="{ backgroundColor: quay.flag }"
        />
        {{ quay.slug }}.leaking.fyi
      </div>
      <img
        :src="`/art/${quay.slug}.webp`"
        width="290"
        height="190"
        class="absolute top-[298px] left-[5px]"
        alt=""
      >
    </div>
    <h1
      class="absolute top-[112px] left-0 m-0 flex w-full justify-center text-[114px] leading-none"
      style="font-family: 'Social Display'; font-weight: 400; letter-spacing: -0.028em; word-spacing: 0.06em"
    >
      One app. Many ports.
    </h1>
    <div class="absolute top-[510px] left-[56px] flex h-[60px] w-[1088px] items-center justify-between text-[29px] text-[#fffbf1]">
      <div
        class="flex items-center text-[36px]"
        style="font-family: 'Social Display'"
      >
        <img
          src="/compass.svg"
          width="44"
          height="44"
          class="mr-[12px]"
          alt=""
        >
        leaking.fyi
      </div>
      An example app for Nuxt Tenancy
    </div>
  </div>
  <div
    v-else
    class="flex h-full w-full flex-col text-white"
    style="font-family: Inter"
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
          :class="(site.name?.length ?? 0) > 10 ? 'text-[52px]' : 'text-[82px]'"
        >
          {{ site.name }}
        </h1>
        <p class="m-0 mt-2 text-[28px] text-[#07626b]">
          {{ host }}
        </p>
      </div>
    </div>
    <div class="flex h-[200px] items-center px-[56px] text-[38px] font-bold">
      A Nuxt Tenancy example. Each port is a tenant.
    </div>
  </div>
</template>
