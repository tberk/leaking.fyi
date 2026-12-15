<script setup lang="ts">
// `/harbour-master` is a server route (`server/routes/harbour-master.get.ts`),
// which answers every GET on a port. As with `/dock`, this page gives the path
// a match in the router, so its 404 elsewhere renders without a "no match"
// warning that would write the ticket into the server's log.
throw createError({ status: 404, statusText: 'Page not found' })
</script>

<template>
  <div />
</template>
