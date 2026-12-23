# leaking.fyi

**An example app for the [Nuxt Tenancy](https://nuxt-tenancy.tberk.com/) module.** One Nuxt app serves a trading game across several domains. Each port is a tenant with its own market, ledger and cache.

[Try the interactive guide](https://leaking.fyi/#compare) · [Take the code tour](https://leaking.fyi/how-it-works) · [See the isolation checks](https://leaking.fyi/leaks)

[![One app. Many ports. A Nuxt Tenancy example.](docs/images/cover.png)](https://leaking.fyi/)

## See tenancy in action

Switch hosts in the [guide](https://leaking.fyi/#compare) to preview the public data for each port. On the root domain, `useTenant().value` is `null`.

Open [Saltwick](https://saltwick.leaking.fyi/) and [Gullhaven](https://gullhaven.leaking.fyi/) in separate tabs. You can do all three checks without signing on.

1. Open **Ship’s log** in each tab. The same [page](app/pages/index.vue) renders both ports. The hostname determines the tenant ID, flag and goods.
2. Open **Tide Report** in both ports. Compare the render IDs in the logs. Each port has its own cached response. Reload within 60 seconds of the observation to see the same ID again.
3. Try [the same route on the root domain](https://leaking.fyi/tides). It returns 404 because the route requires a tenant.

To see what can go wrong without it, [compare two small apps](https://leaking.fyi/leaks#cache-leak) that cache the same page. Plain Nuxt serves one tenant’s page to every host by default. You can [run both](examples/shared-cache/README.md) yourself.

To play, open the [sea chart](https://leaking.fyi/#chart), sign on at Saltwick, buy salt and sail to Gullhaven to sell it. All eight built-in ports use English. Visitors can [found a port](docs/gameplay.md#found-a-port) in another language.

## Run locally

Use Node.js 24.15 or later in the 24.x line and the pnpm version in [package.json](package.json).

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open [the guide](http://localhost:3000/), [Saltwick](http://saltwick.localhost:3000/) or [Gullhaven](http://gullhaven.localhost:3000/). Use the port Nuxt prints if it differs from 3000. Development sets a local secret and creates the SQLite database at `.data/ports.db`.

For a smaller example, the [two-file starter](https://leaking.fyi/how-it-works#starter) shows how to use the module in a fresh Nuxt app.

## Where to look in the code

| Nuxt Tenancy feature | Example |
| --- | --- |
| Host resolution | [Configuration](nuxt.config.ts) registers the [eight ports](server/data/sea.ts). A [lookup resolver](server/tenancy.ts) finds visitor-created ports in SQLite. |
| Tenant context | [The homepage](app/pages/index.vue) uses `useTenant()` and `useTenancy()` to select the guide, a port or the operator view. |
| Route scope and caching | [The Tide Report](app/pages/tides.vue) uses `useRequiredTenant()` on a tenant-only route with a 60-second cache. |
| Tenant storage | [The market](server/utils/market.ts) reads stock and prices for the current tenant. [Restocking](server/tasks/market/restock.ts) uses `runWithTenant()` outside a request. |

The module resolves tenants and isolates their storage and caches. The example app handles sign-on, permissions and SQL queries. Follow a [request through the app](docs/architecture.md) or inspect the [isolation tests](docs/isolation.md).

[Gameplay](docs/gameplay.md) · [Contributing](CONTRIBUTING.md) · [Deployment](docs/deployment.md) · [MIT license](LICENSE)
