# How a request reaches a port

In a SaaS app, a port would be a customer workspace, its harbour master the administrator and a captain a user. The [live tour](https://leaking.fyi/how-it-works) pairs each example with code and a Nuxt Tenancy guide.

## From hostname to tenant

The [Nuxt Tenancy configuration](../nuxt.config.ts) registers eight [seeded ports](../server/data/sea.ts) and reserves a subdomain for the operator. The [homepage](../app/pages/index.vue) uses `useTenancy()` to distinguish hosts and `useTenant()` to read the port when there is one.

| Address | What happens |
| --- | --- |
| [leaking.fyi](https://leaking.fyi) and `www` | Both serve the sea chart and apex pages such as the harbour office, tour, standings and leak report. |
| [coral.leaking.fyi](https://coral.leaking.fyi) | A static entry selects Coral. The lookup resolver never runs. |
| [farisle.tberk.com](https://farisle.tberk.com) | Isle’s primary address. Its alias `isle.leaking.fyi` serves the same tenant and redirects quay and market documents to the primary address. |
| [cove.leaking.fyi](https://cove.leaking.fyi) | A seeded subdomain. Old quay and market links under `/calmcove` on the apex and `www` redirect here. |
| `<name>.leaking.fyi` | The [lookup resolver](../server/tenancy.ts) looks up a player-founded port by slug in SQLite. Unknown names get a 404 with `no-store`. |
| [harbourmaster.leaking.fyi](https://harbourmaster.leaking.fyi) | The reserved **Harbour authority** shows ports and lookup cache statistics. It has no tenant and cannot serve apex-only or tenant-only routes. |

The [directory](../server/utils/ports.ts) calls `getTenantUrl` with a configured tenant or a current SQLite row and returns the URL, ID and public fields. The [redirect middleware](../server/middleware/port-homes.ts) recognises HTML GET and HEAD requests for the quay, `/market` and `/market/`. It discards queries and excludes requests carrying a ticket. Isle’s alias verifies ownership with `getVerifiedPrimaryUrl` first. Its APIs and ticket handlers stay on the requested host.

## Public fields and route scopes

Compare [Coral](https://coral.leaking.fyi) and [Gull](https://gull.leaking.fyi). In **Ship’s log**, expand **Public tenant data** and **Resolver and canonical site**. Compare their flags and goods. All eight built-in ports use English. To try another language, [found a port](gameplay.md#found-a-port) and choose a language under **Customize your port**. Its public language field drives both the [first render](../app/plugins/port-language.ts) and the [site’s default locale](../shared/utils/site.ts), independently of browser settings and cookies.

Nuxt serializes the whole public tenant into pages. The resolver keeps editable flags out of that snapshot so a cached report cannot preserve an old flag. Fresh pages read flags from the directory. Fees, demand, charter and leak canaries live under `private` on the server. The game decides which details to return to an authorised caller.

On a tenant-only page, pair `definePageMeta({ tenancy: 'tenant' })` with `useRequiredTenant()` as in the [Tide Report](../app/pages/tides.vue). On the apex and operator host, the scope returns 404 before the page runs. The [market](../app/pages/market.vue) and [dashboard](../app/pages/dashboard.vue) also require a tenant. Their APIs check the caller’s permissions separately.

## Sessions and market data

Each port issues a [signed host-only cookie](../server/utils/captain-session.ts) bound to its hostname and durable ID. When a captain sails, the browser carries a [single-use ticket](../server/utils/docking-tickets.ts) to the destination’s [dock](../server/routes/dock.get.ts). The destination has one minute to exchange it for its own session. A founder similarly exchanges a ticket at [the new port](../server/routes/harbour-master.get.ts) for a harbour master’s cookie.

The [market page](../app/pages/market.vue) and its prices must belong to the same port. During server rendering, a separate `useFetch('/api/market')` could resolve the hostname again after it changes hands. The [`tenancy:resolved` hook](../server/plugins/port-market.ts) gives each tenant request a [`loadMarket` function](../shared/types/market-context.d.ts) that closes over the original event. This keeps `tenantFetch` in Nitro, where the server auto-import is available.

The page calls that function inside `useAsyncData` during server rendering. `tenantFetch` reuses the page’s tenant and forwards the captain’s cookie. [`/api/market`](../server/api/market/index.get.ts) still checks its own route scope, session and docking permissions. Nuxt reuses the result during hydration. The page and API use `no-store`.

A market tab can outlive a port. If another tab signs in after the hostname changes hands, both tabs share the new cookie. Browser refreshes, [trades](../server/api/market/trade.post.ts) and [voyages](../server/api/voyage.post.ts) send the page’s durable port ID in `X-Port-Id`. The [server](../server/utils/captain-session.ts) compares it with the tenant resolved from the host. A mismatch returns 409 before the request can read prices, trade or spend a voyage. The two POST routes require the header and return 400 without it. Direct market GETs without a page ID still check the current session and docking permissions.

A successful trade returns the updated market. After a failed trade or voyage, the [browser refresh](../e2e/market.spec.ts) calls the API directly. An expired session clears the old prices. If the refresh returns 409 or a successful response names a different port, the page hides the board and offers a full reload. Reloading gets the current port’s identity, language and market together.

The quay and market [share the voyage request](../app/composables/useSailing.ts). A signed-in quay loads the directory for its map and destinations. An open market waits until the captain chooses **Sail**. Both send the destination ID in the body. The server resolves it again before issuing a ticket.

After a settings change, `PATCH /api/dashboard` invalidates the tenant lookup and returns `204 No Content`. The browser reloads the [dashboard](../app/pages/dashboard.vue) to get the new flag and ledger together.

The [market services](../server/utils/market.ts) use the tenant ID for the trade ledger, `useTenantStorage` for stock and rumours, and `defineTenantCachedFunction` for daily base prices. The [storage plugin](../server/plugins/port-storage.ts) persists stock and rumours in SQLite. Two examples use `runWithTenant()` to choose a context explicitly.

- The [restock task](../server/tasks/market/restock.ts) runs every ten minutes without a request. It passes each tenant object, including founded ports that have no static entry.
- The [tavern](../server/utils/tavern.ts) reads one price at another seeded port and saves the observation in the local tavern. The rumour can go stale as trades move the price.

## When a name changes hands

The address `mistmoor.leaking.fyi` selects a port by slug. Every [founding](../server/api/harbour-office/index.post.ts) gets a new ID, even after the 30-day reservation expires. Ownership, sessions, tickets, voyages, markets and ledgers follow that ID. A visit before founding can cache a miss, so the harbour office calls `invalidateTenantLookup({ host })`. Edits and closures invalidate by ID. Lookup caches are local to one process.

The [handover test](../test/e2e/port-identity.test.ts) lets a previous owner’s request finish after another port claims the name. The new ID selects fresh [Tide Report entries](isolation.md#compare-two-cache-entries) even while the old payload is warm. During a real handover, drain outstanding work, invalidate lookups on every instance and purge external caches. A CDN cannot see a change in port ID.

## Sitemaps and social images

The game [filters each sitemap](../server/plugins/sitemap-scope.ts) per request with sitemap caching and automatic locale maps disabled. The apex and `www` list chart pages on the apex. Ports list only `/` and `/tides` on their primary address. Founded ports and the operator still serve XML but block indexing through their pages, headers and `robots.txt`.

A quay’s signed image URL includes its flag and durable ID. On founded ports the [image hook](../server/plugins/port-images.ts) checks both before cache access. The origin rejects an old image after a flag change or handover. It keeps its checked image cache and sends `no-store` on hits, misses and `robots.txt`. Purge older external copies and [verify cache bypass](proxy.md#external-caching).

The [social template](../app/components/OgImage/Sea.takumi.vue) draws four ports for the homepage and the schooner for each quay. The template and [the files it uses](../shared/utils/site.ts) determine the signed image revision. When the homepage image changes, refresh the [README cover](images/cover.png) from its `og:image` in a production build. The illustrations were created with ImageGen. Fraunces and DM Sans are bundled locally through Fontsource. The social image uses [static subsets](../public/fonts/LICENSE.txt) of both.

## Local development

After [starting the app](../README.md#run-locally), try [Coral](http://coral.localhost:3000), [Cove](http://cove.localhost:3000) and [Isle](http://isle.localhost:3000). Development and `pnpm build:local` use `localhost` with one subdomain for Isle. The production build adds Isle’s custom domain.

In development, Nuxt Tenancy keeps the [requested host and port](../test/e2e/development.test.ts) for sitemap and image previews. Open [the sitemap on www](http://www.localhost:3000/sitemap.xml) to see links on `www.localhost`. Add [`?canonical`](http://www.localhost:3000/sitemap.xml?canonical) for apex links. Both builds publish canonical links and images.

[Simulate Gull](http://localhost:3000/__tenancy/override?host=gull.localhost&to=/tides) and [clear the override](http://localhost:3000/__tenancy/override?clear). Simulation uses the browser’s real origin. Test XML on real hosts because simulated sitemap requests return 404.
