# leaking.fyi

[Take the one-minute tour](https://leaking.fyi/how-it-works) · [Play the game](https://leaking.fyi) · [Read the leak report](https://leaking.fyi/leaks)

One Nuxt app serves every port in this trading game. Each port is a tenant with its own market, language and ledger.

## How Nuxt Tenancy works here

Open [Saltwick](https://saltwick.leaking.fyi) and [Gullhaven](https://gullhaven.leaking.fyi). Both serve `/`. Open **Ship’s log** in each header and compare the tenant IDs. The host selects the port, so the flag changes and the quay switches from English to Dutch.

Open each port’s **Tide Report**. The logs show different render IDs. Reload one report within 60 seconds of its observation and the ID repeats. You can try both comparisons without signing on.

[Nuxt Tenancy](https://nuxt-tenancy.tberk.com) resolves hosts, enforces route scopes and separates tenant storage and cache entries. The game provisions ports, queries SQLite, authenticates captains and checks where each ship is docked before allowing a trade.

## Run locally

Use Node.js 24.x (minimum 24.15.0) and the pnpm version pinned in [package.json](package.json).

```sh
pnpm install --frozen-lockfile
pnpm dev
```

You can skip pnpm’s approval request for optional `skills` and decline Nuxt’s telemetry prompt on first startup.

Open the [local tour](http://localhost:3000/how-it-works) or [sea chart](http://localhost:3000). Development supplies a secret and runs migrations on `.data/ports.db` at startup.

## Source guide

| Start here | What to follow |
| --- | --- |
| [Homepage](app/pages/index.vue) | `useTenant()` and `useTenancy()` select the sea chart, a quay or the operator view. |
| [Resolver](server/tenancy.ts) | A new port’s subdomain maps to a durable ID in SQLite. |
| [Language plugin](app/plugins/port-language.ts) | The public tenant language sets the locale before the first render. |
| [Tide Report](app/pages/tides.vue) | A tenant-only page reads `useRequiredTenant()` and records the host, port ID and render ID. |
| [Market services](server/utils/market.ts) | `requireTenant(event)` scopes the ledger, stock and cached daily prices. |
| [Restock task](server/tasks/market/restock.ts) | `runWithTenant()` gives a scheduled job the same storage and prices outside a request. |

Trace a request through the [architecture](docs/architecture.md), inspect the [six isolation checks](docs/isolation.md) or see [Contributing](CONTRIBUTING.md) for tests and migrations.

<a name="your-first-voyage"></a><a name="read-the-tide"></a><a name="found-a-port"></a>
To play, [sail your first voyage](docs/gameplay.md#your-first-voyage), [read the tide](docs/gameplay.md#read-the-tide) or [found a port](docs/gameplay.md#found-a-port).

## Configuration

Each build has one root. Use `pnpm build:local` for `localhost` and `pnpm build` for `leaking.fyi`. Both write to `.output`.

Run one server process. Review the [production settings](docs/deployment.md#production-configuration) and [HTTPS proxy requirements](docs/proxy.md).

<a name="starting-with-a-fresh-database"></a>
The deployment guide covers [new installations](docs/deployment.md#starting-with-a-fresh-database), the [0.6 reset](docs/deployment.md#reset-from-06-to-07) and [recovery](docs/deployment.md#pause-or-roll-back).

## License

[MIT](LICENSE)
