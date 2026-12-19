<script setup lang="ts">
// The canonical URL of every page names the site of its host: a port's own
// origin, or the apex's for the apex and `www`, as site config sets them per
// request. The error page has none, as it renders in place of this.
const site = useSiteConfig()
const route = useRoute()
const siteUrl = withSiteUrl(computed(() => route.path), { canonical: true })
const canonical = computed(() => canonicalUrl(siteUrl.value))

useHead({
  link: [{ rel: 'canonical', href: canonical }],
})
useSeoMeta({
  ogType: 'website',
  ogUrl: canonical,
  ogSiteName: () => site.name,
  ogTitle: () => site.name,
  ogDescription: () => site.description,
})
</script>

<template>
  <UApp>
    <SiteFrame>
      <NuxtPage />
    </SiteFrame>
  </UApp>
</template>
