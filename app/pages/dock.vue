<script setup lang="ts">
// `/dock` is a server route (`server/routes/dock.get.ts`), which answers every
// GET on a port. This page gives the path a match in the router, so the 404
// of `/dock` elsewhere, such as on the apex, renders without a "no match"
// warning that would write the ticket into the server's log. Anything that
// does reach it finds nothing.
throw createError({ status: 404, statusText: 'Page not found' })
</script>

<template>
  <div />
</template>
