[![leaking.fyi — One sea. Many markets. A trading game in which every port is a tenant.](docs/images/cover.png)](https://leaking.fyi/)

# leaking.fyi

[Take the one-minute tour](https://leaking.fyi/how-it-works) · [Play the game](https://leaking.fyi) · [Read the leak report](https://leaking.fyi/leaks)

One Nuxt app serves every port in this trading game. Each port is a tenant with its own market, language and ledger.

Choose **Play at Saltwick** and sign on to start with 100 coins. Open the market, buy cargo and choose **Sail** to see where you can take it. You have 12 voyages each day to grow your balance.

Pick a port on the illustrated map or switch to **List** to compare goods and addresses. On small screens, use **Enlarge map** to read the chart and pan between ports.

## Run locally

Use Node.js 24.x (minimum 24.15.0) and the pnpm version pinned in [package.json](package.json). Run these commands from the repository root.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open the [sea chart](http://localhost:3000) or [local tour](http://localhost:3000/how-it-works). If Nuxt picks another port, replace `3000` in both links with the port printed by `pnpm dev`.

Development supplies a secret and runs migrations on `.data/ports.db` at startup. You can skip pnpm’s approval request for optional `skills` and decline Nuxt’s telemetry prompt.

## Serve two tenants from one page

**Optional example.** Use a fresh Nuxt 4 starter in a separate directory. The game already includes Nuxt Tenancy.

In the starter, run `npm install nuxt-tenancy@0.7` and replace these two files. Each string in `tenants` registers both a subdomain and a tenant ID.

`nuxt.config.ts`

```ts
export default defineNuxtConfig({
  modules: ['nuxt-tenancy'],
  tenancy: {
    rootDomains: ['localhost'],
    tenants: ['saltwick', 'gullhaven'],
  },
})
```

`app/app.vue`

```vue
<script setup lang="ts">
const tenant = useTenant()
</script>

<template>
  <h1>{{ tenant?.id ?? 'apex' }}</h1>
</template>
```

Run `npm run dev` in the starter. Use the port it prints in the URLs below. If the game is already running on 3000, the starter may use 3001.

| Open | Expected result |
| --- | --- |
| `http://saltwick.localhost:3000/` | `saltwick` |
| `http://gullhaven.localhost:3000/` | `gullhaven` |
| `http://localhost:3000/` | `apex` |
| `http://missing.localhost:3000/` | `404` |

Nuxt Tenancy matches the host and supplies the tenant through `useTenant()`. The root domain has no tenant, so the heading falls back to `apex`.

## How Nuxt Tenancy works here

The game’s [configuration](nuxt.config.ts) registers [port records](server/data/sea.ts) with public fields like language and private fields like harbour fees. [Saltwick](https://saltwick.leaking.fyi) and [Gullhaven](https://gullhaven.leaking.fyi) both match these records without a database lookup. Open **Ship’s log** in each header and compare the tenant IDs. The flag changes and the quay switches from English to Dutch.

The [homepage](app/pages/index.vue) passes the tenant to the quay. With no tenant, the `state` from `useTenancy()` distinguishes the [sea chart](https://leaking.fyi) (`apex`) from the operator’s [Harbour authority](https://harbourmaster.leaking.fyi) view (`reserved`).

The [Tide Report](app/pages/tides.vue) requires a tenant, so [the apex returns 404](https://leaking.fyi/tides). Compare the logs on [Saltwick tides](https://saltwick.leaking.fyi/tides) and [Gullhaven tides](https://gullhaven.leaking.fyi/tides) without signing on. The render IDs differ. Reload one report within 60 seconds of its observation and the ID repeats.

[Nuxt Tenancy](https://nuxt-tenancy.tberk.com) resolves hosts, enforces route scopes and separates tenant storage and cache entries. The game provisions ports, queries SQLite, authenticates captains and checks where each ship is docked before allowing a trade.

## Artwork and motion

The [homepage](app/components/SeaChart.vue) pairs an [animated seascape](app/components/SeaHero.vue) with the [interactive chart](app/components/SeaMap.vue). The chart, founding form and ship positions share the same coordinates. Port names and links come from the directory. The pause button stops the gulls, glints and passing boat. The site also respects reduced motion preferences.

The [illustrations](public/art) were created with ImageGen and packaged as WebP files. The chart and quays share one illustration per seeded port. Player-founded ports use their own flag on a shared waterfront. Fontsource bundles Fraunces and DM Sans locally.

The [build](nuxt.config.ts) fingerprints the [social image template](app/components/OgImage/Sea.takumi.vue) and [schooner illustration](public/art/schooner.webp). Changing either gives each site a new signed image URL. When the homepage artwork changes, refresh the [README cover](docs/images/cover.png) from the homepage’s `og:image` as well.

## Source guide

| Start here | What to follow |
| --- | --- |
| [Configuration](nuxt.config.ts) | `tenancy.tenants` registers the [seeded ports](server/data/sea.ts). `routeRules` scopes and caches `/tides`. |
| [Homepage](app/pages/index.vue) | `useTenant()` and `useTenancy()` select the sea chart, a quay or the operator view. |
| [Tide Report](app/pages/tides.vue) | A tenant-only page reads `useRequiredTenant()` and records the host, port ID and render ID. |
| [Language plugin](app/plugins/port-language.ts) | The public tenant language sets the locale before the first render. |
| [Resolver](server/tenancy.ts) | A newly founded port’s subdomain maps to a durable ID in SQLite. |
| [Market page](app/pages/market.vue) | A tab keeps the port ID it opened with and offers a reload if the hostname changes hands. |
| [Market services](server/utils/market.ts) | `requireTenant(event)` scopes the ledger, stock and cached daily prices. |
| [Restock task](server/tasks/market/restock.ts) | `runWithTenant()` gives a scheduled job the same storage and prices outside a request. |

Trace a request through the [architecture](docs/architecture.md), inspect the [six isolation checks](docs/isolation.md) or see [Contributing](CONTRIBUTING.md#checks) to run the CI checks locally.

For [your first voyage](docs/gameplay.md#your-first-voyage), buy salt at Saltwick and choose **Sail** in the market. You can also [read the tide](docs/gameplay.md#read-the-tide) or [found a port](docs/gameplay.md#found-a-port) with the suggested settings.

## Configuration

Each build has one root. Use `pnpm build:local` for `localhost` and `pnpm build` for `leaking.fyi`. Both write to `.output`.

Run one server process behind an [HTTPS proxy](docs/proxy.md). Keep direct access closed so [request limits](docs/proxy.md#request-limits) use the visitor address supplied by Cloudflare. See the [deployment guide](docs/deployment.md) for runtime settings, [upgrades](docs/deployment.md#routine-upgrades) and [rollback](docs/deployment.md#pause-or-roll-back).

## License

[MIT](LICENSE)
