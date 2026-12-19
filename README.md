# leaking.fyi

A trading game built with [Nuxt Tenancy](https://nuxt-tenancy.tberk.com). Every port is a tenant with its own market, language and ledger.

[Play leaking.fyi](https://leaking.fyi) · [See the leak report](https://leaking.fyi/leaks) · [Run locally](#run-locally)

## Your first voyage

1. **Sign on** at [Saltwick](https://saltwick.leaking.fyi) with a generated name. You start with 100 coins, an empty hold and 12 voyages.
2. **Buy salt** at the market. Saltwick produces it and Gullhaven wants it. Buying pushes the price up, so watch the total as you fill your hold.
3. **Sail to Gullhaven** and sell your salt. Can you bring back enough timber to cover both harbour fees?

Check the sea chart before you sail. A festival raises prices for goods a port wants, a storm doubles its harbour fee and a blockade prevents arrivals.

Your coin balance at midnight UTC is your score. Your coins, cargo and voyages reset each day. Your ship stays put. The [captains’ table](https://leaking.fyi/captains) shows today’s and yesterday’s top 20.

## Found a port

Visit the [harbour office](https://leaking.fyi/found) to pick a generated name, anchorage, goods, flag, language and fee. As harbour master, use `/dashboard` on your new subdomain to change the fee or flag, inspect trades and fees, or close the port.

A founded port has a permanent ID and a reusable address. For example, the [resolver](server/tenancy.ts) looks up `mistholm.leaking.fyi` by the slug `mistholm`. Each founding gets a new ID, even at the same address. Sessions, tickets, voyages, market data and ledgers follow that ID.

The sea can hold 200 player-founded ports at a time. Each closes after 24 hours without a trade, and its name stays unavailable for 30 days. The server also [limits how often you can found a port](server/utils/rate-limits.ts).

## How Nuxt Tenancy works here

One Nuxt app serves the whole game with [Nuxt Tenancy 0.7.0](nuxt.config.ts). In SaaS terms, each port is a customer, its harbour master is the admin and captains are users.

| Address | What to look for |
| --- | --- |
| [leaking.fyi](https://leaking.fyi) and `www` | The shared sea chart, harbour office, standings and leak report. |
| [saltwick.leaking.fyi](https://saltwick.leaking.fyi) | A subdomain selects one of the [built-in ports](server/data/sea.ts). |
| [farisle.tberk.com](https://farisle.tberk.com) | The primary address. Its serving alias `farisle.leaking.fyi` redirects only quay and market documents. APIs and ticket handlers stay on the requested host. |
| [calmcove.leaking.fyi](https://calmcove.leaking.fyi) | A regular subdomain. Old quay and market links under `/calmcove` on the apex and `www` redirect here. |
| `<name>.leaking.fyi` | The [lookup resolver](server/tenancy.ts) finds player-founded ports in SQLite. Unknown subdomains return 404. |
| [harbourmaster.leaking.fyi](https://harbourmaster.leaking.fyi) | A reserved subdomain shows all ports and lookup cache statistics. |

**Try the same page on two hosts.** Compare [Saltwick](https://saltwick.leaking.fyi) and [Gullhaven](https://gullhaven.leaking.fyi). Both serve `/` from the same code. The chart and quays render fresh so changes appear immediately. Saltwick renders in English and Gullhaven in Dutch because [the port sets the language](app/plugins/port-language.ts).

**Follow a link.** The server calls `getTenantUrl` with a configured port or a current SQLite row. The [directory](server/utils/ports.ts) returns the URL, ID and public fields. Fees, demand, charter and leak canaries stay under `private`. [Redirects](server/middleware/port-homes.ts) accept only HTML GET and HEAD requests, discard queries and leave ticket requests alone. Farisle’s alias uses `getVerifiedPrimaryUrl` to check ownership first.

**Follow a session.** Each port issues its own [host-only signed cookie](server/utils/captain-session.ts) bound to its hostname and durable ID. When you sail, the browser carries a [single-use ticket](server/utils/docking-tickets.ts) to the destination’s `/dock`. That port has one minute to exchange it for a local session. Only docked captains can see market prices and stock. The [server-rendered market](server/plugins/port-market.ts) uses `tenantFetch` for the same port’s API. The [restock task](server/tasks/market/restock.ts) uses `runWithTenant` to work with the same storage and cached daily prices outside a request.

**Watch a new port appear.** If someone visits an unclaimed subdomain, the resolver caches the miss. The [harbour office](server/api/harbour-office/index.post.ts) calls `invalidateTenantLookup({ host })` when it creates the port so the next request finds it immediately. Edits and closures invalidate by ID. The cache is local to one server process.

**Check for leaks.** Open the ship’s log to see how Nuxt Tenancy resolved the request and run live checks. Every ten minutes, the [scheduled report](server/utils/sea-leaks.ts) uses an allowlisted in-process probe and its own test sessions to check page ownership, private tenant data, cookies, trade ledgers, sitemaps, `robots.txt` and social images for leaks between ports.

## Run locally

Use Node.js 24 and the pnpm version pinned in [package.json](package.json).

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open [the chart](http://localhost:3000), [Saltwick](http://saltwick.localhost:3000) or [Farisle](http://farisle.localhost:3000). Development supplies a secret and stores SQLite data in `.data/ports.db`. Migrations run at startup.

Each build has one root. `pnpm dev` and `pnpm build:local` use `localhost`, including `calmcove.localhost` and `farisle.localhost`. `pnpm build` uses `leaking.fyi` and Farisle’s custom domain. Both build commands write to `.output`. The browser test command builds the localhost version before running Playwright.

See [Contributing](CONTRIBUTING.md) for tests, migrations and the economy simulation.

## Configuration

Set these variables at runtime. The [Docker image](Dockerfile) listens on port 3000. Mount a volume at `/app/data` to persist data. The proxy must preserve `Host`, strip untrusted `X-Forwarded-Host` and overwrite `X-Forwarded-Proto` because [the app trusts the forwarded scheme](nuxt.config.ts).

| Variable | Purpose and production default |
| --- | --- |
| `NUXT_SEA_SECRET` | Supply at least 32 characters for sessions, tickets and daily prices and events. Also serves as Nuxt’s signing secret unless you set `NUXT_APP_SECRET`. |
| `NUXT_DATABASE_PATH` | SQLite file, defaults to `data/ports.db`. |
| `NUXT_LEAK_RUNS_DIR` | Leak reports, defaults to `data/leak-runs`. |
| `NUXT_HARBOUR_OFFICE_CLOSED` | Set to `true` to stop new ports from opening. Existing ports stay open. |

For tests, set either storage path to `:memory:`. Use `NUXT_SEA_SEED_DAY=YYYY-MM-DD` to repeat prices, events and rumours. Set `NUXT_SEA_EVENT` to `none` or pin a festival, storm or blockade with a value like `blockade:foamwell`.

## Starting with a fresh database

This schema starts with the eight seeded ports. The server refuses databases that used port names as IDs. Keep that file, its application image and its leak reports together for rollback.

For a reset, stop writes and jobs and take a consistent SQLite backup. From a checkout with dependencies installed, run the following command with the backup path, a **new** file path and the UTC cutover time. The timestamp below is an example.

```sh
pnpm db:prepare .data/backup.db .data/ports.db 2026-12-19T13:00:00Z
```

The [preparation script](scripts/prepare-database.ts) reads the backup in read-only mode. Active names rest for 30 days from cutover. Retired names keep their original expiry. Only unexpired reservations carry over. The command refuses to overwrite an existing destination.

Before starting the server, point `NUXT_DATABASE_PATH` at the prepared file and `NUXT_LEAK_RUNS_DIR` at a fresh directory. The server rejects all 0.6 sessions and tickets even if the secret stays the same. Players must sign on again and found new ports to get dashboard access.

## License

[MIT](LICENSE)
