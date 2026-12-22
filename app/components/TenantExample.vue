<script setup lang="ts">
import type { PublicTenant } from '#tenancy'

const props = defineProps<{ ports: (PublicTenant & { url: string })[] }>()
const root = new URL(originFor(useRequestURL(), useAppConfig().seaRoot))

// Preview public directory data. Only visiting the link changes the request host.
const examples = computed(() => props.ports.filter(port => port.id === 'saltwick' || port.id === 'gullhaven'))
const selected = ref<string | null>('saltwick')
const port = computed(() => examples.value.find(port => port.id === selected.value))
const address = computed(() => port.value ? new URL(port.value.url) : root)
</script>

<template>
  <section
    id="compare"
    aria-labelledby="example-title"
    class="border-b border-default"
  >
    <UContainer class="sea-width grid items-center gap-6 py-8 md:grid-cols-2 md:gap-x-8 lg:gap-x-16 lg:py-10">
      <div>
        <h2
          id="example-title"
          class="text-[clamp(1.55rem,7vw,1.875rem)] font-bold text-highlighted lg:text-4xl"
        >
          Change the hostname
        </h2>
        <p class="mt-3 max-w-lg text-muted lg:text-lg">
          All three sites use the same page. Pick one to preview
          the data <code>useTenant()</code> returns for that host.
        </p>
        <div
          v-if="examples.length === 2"
          role="group"
          aria-label="Preview a host"
          class="mt-5 grid grid-cols-3 gap-2 sm:gap-3"
        >
          <button
            v-for="example in [...examples, null]"
            :key="example?.id ?? 'apex'"
            type="button"
            :aria-pressed="selected === (example?.id ?? null)"
            class="choice"
            @click="selected = example?.id ?? null"
          >
            <img
              :src="`/art/${example?.id ?? 'capital'}.webp`"
              alt=""
              width="96"
              height="63"
            >
            {{ example?.public.name ?? 'Root domain' }}
          </button>
        </div>
        <p
          v-else
          class="mt-4 text-error"
        >
          Port previews are unavailable. Reload to try again.
        </p>
      </div>
      <div v-if="examples.length === 2">
        <div
          class="overflow-hidden rounded-2xl bg-(--navy) text-white shadow-md dark:ring dark:ring-default"
          aria-live="polite"
          aria-atomic="true"
        >
          <a
            :href="address.href"
            target="_blank"
            rel="noopener"
            class="flex items-center gap-2.5 bg-white/10 px-4 py-3 font-mono text-xs wrap-anywhere hover:underline min-[370px]:text-sm focus-visible:-outline-offset-4 focus-visible:outline-white sm:px-6"
          >
            <UIcon
              name="i-lucide-globe"
              class="size-4 shrink-0 text-cyan-100"
            />
            {{ address.host }}/
            <UIcon
              name="i-lucide-arrow-up-right"
              class="ml-auto size-5 shrink-0"
            />
          </a>
          <div class="space-y-3 p-4 font-mono text-xs leading-relaxed wrap-anywhere sm:p-6 sm:text-sm lg:text-base">
            <code class="block border-b border-white/15 pb-3"><span class="text-orange-200">const</span> tenant = <span class="text-teal-200">useTenant</span>()</code>
            <dl v-if="port">
              <div>
                <dt>tenant.value.id</dt>
                <dd>'{{ port.id }}'</dd>
              </div>
              <div>
                <dt>tenant.value.public.produces</dt>
                <dd>[{{ port.public.produces.map(good => `'${good}'`).join(', ') }}]</dd>
              </div>
            </dl>
            <template v-else>
              <dl>
                <div>
                  <dt>tenant.value</dt>
                  <dd>null</dd>
                </div>
              </dl>
              <p class="font-sans text-cyan-100">
                The root domain serves this guide. It has no tenant.
              </p>
            </template>
          </div>
        </div>
        <p class="mt-3 text-sm text-muted">
          <template v-if="port">
            Open the address above. In <strong>Ship’s log</strong>, look for the tenant ID
            <code>{{ port.id }}</code>.
          </template>
          <template v-else>
            Open <strong>Ship’s log</strong> on this page. The tenant ID is <strong>None</strong>.
          </template>
        </p>
      </div>
      <div class="flex flex-wrap items-center gap-x-5 gap-y-3 text-sm font-semibold sm:text-base text-primary md:col-span-2">
        <NuxtLink
          to="/how-it-works"
          class="inline-flex items-center gap-2 hover:underline"
        >
          Take the tour
          <UIcon name="i-lucide-arrow-right" />
        </NuxtLink>
        <a
          :href="docsUrl('/')"
          class="inline-flex items-center gap-2 hover:underline"
        >
          Nuxt Tenancy docs
          <UIcon name="i-lucide-arrow-up-right" />
        </a>
      </div>
    </UContainer>
  </section>
</template>

<style scoped>
.choice {
  display: grid;
  justify-items: center;
  gap: 0.3rem;
  padding: 0.65rem 0.2rem;
  color: var(--ui-text-highlighted);
  font-size: 0.75rem;
  font-weight: 650;
  border: 1px solid var(--ui-border-accented);
  border-radius: 0.8rem;
}

@media (420px <= width < 768px) or (width >= 900px) {
  .choice { font-size: 0.94rem; }
}

.choice img { width: min(85%, 6rem); height: 3.6rem; object-fit: contain; }
.choice:hover { background: var(--ui-bg-muted); }
.choice[aria-pressed="true"] {
  border-color: var(--ui-primary);
  box-shadow: inset 0 0 0 1px var(--ui-primary);
  background: color-mix(in srgb, var(--ui-primary) 9%, transparent);
}

dl > div { display: flex; flex-wrap: wrap; column-gap: 1rem; justify-content: space-between; }
dl > div + div { margin-top: 0.5rem; }
dd { color: #99f6e4; }
</style>
