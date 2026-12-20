# leaking.fyi

A trading game built with [Nuxt Tenancy](https://nuxt-tenancy.tberk.com). Every port is a tenant with its own market, language and ledger.

[Play leaking.fyi](https://leaking.fyi) · [See the leak report](https://leaking.fyi/leaks) · [Run locally](#run-locally)

## Your first voyage

Choose **Play at Saltwick** on the [sea chart](https://leaking.fyi) or pick any port on the map.

1. **Sign on** at [Saltwick](https://saltwick.leaking.fyi) with a generated name. You start with 100 coins, an empty hold and 12 voyages.
2. **Buy salt** at the market. Saltwick produces it and Gullhaven wants it. Buying pushes the price up, so watch the total as you fill your hold.
3. **Sail to Gullhaven** and sell your salt. Can you bring back enough timber to cover both harbour fees?

Check the sea chart before you sail. A festival raises prices for goods a port wants, a storm doubles its harbour fee and a blockade prevents arrivals.

Your coin balance at midnight UTC is your score. Your coins, cargo and voyages reset each day. Your ship stays put. The [captains’ table](https://leaking.fyi/captains) shows today’s and yesterday’s top 20.

## Read the tide

Open **Tide Report** from any quay, even before signing on. The watch reports the water level, current and next high tide in the port’s language. The dot on the curve marks the observation in UTC. The [simulation](shared/utils/tides.ts) uses the port ID and time. Tides never change a price, fee or voyage.

<details>
<summary>Saltwick’s report on desktop and mobile</summary>

| Light | Dark |
| --- | --- |
| ![Desktop, light](docs/tides/desktop-light.png) | ![Desktop, dark](docs/tides/desktop-dark.png) |
| ![Mobile, light](docs/tides/mobile-light.png) | ![Mobile, dark](docs/tides/mobile-dark.png) |

</details>

## Found a port

Visit the [harbour office](https://leaking.fyi/found) to pick a generated name, anchorage, goods, flag, language and fee. As harbour master, use `/dashboard` on your new subdomain to change the fee or flag, inspect trades and fees, or close the port.

A founded port has a permanent ID and a reusable address. For example, the [resolver](server/tenancy.ts) looks up `mistholm.leaking.fyi` by the slug `mistholm`. Each founding gets a new ID, even at the same address. Sessions, tickets, voyages, market data and ledgers follow that ID.

The sea can hold 200 player-founded ports at a time. Each closes after 24 hours without a trade, and its name stays unavailable for 30 days. The server also [limits how often you can found a port](server/utils/rate-limits.ts).

## How Nuxt Tenancy works here

Take the [one-minute tour](http://localhost:3000/how-it-works) from the sea chart after [starting the app](#run-locally). The [walkthrough](app/pages/how-it-works.vue) pairs live links with code and module guides. Compare two quays and their Tide Reports without signing on.

One Nuxt app serves the whole game with [Nuxt Tenancy 0.7.0](nuxt.config.ts). In SaaS terms, each port is a customer, its harbour master is the admin and captains are users.

| Address | What to look for |
| --- | --- |
| [leaking.fyi](https://leaking.fyi) and `www` | The shared sea chart, harbour office, standings and leak report. |
| [saltwick.leaking.fyi](https://saltwick.leaking.fyi) | A subdomain selects one of the [built-in ports](server/data/sea.ts). |
| [farisle.tberk.com](https://farisle.tberk.com) | The primary address. Its serving alias `farisle.leaking.fyi` redirects only quay and market documents. APIs and ticket handlers stay on the requested host. |
| [calmcove.leaking.fyi](https://calmcove.leaking.fyi) | A regular subdomain. Old quay and market links under `/calmcove` on the apex and `www` redirect here. |
| `<name>.leaking.fyi` | The [lookup resolver](server/tenancy.ts) finds player-founded ports in SQLite. Unknown subdomains return 404. |
| [harbourmaster.leaking.fyi](https://harbourmaster.leaking.fyi) | The **Harbour authority** operator view shows all ports and lookup cache statistics on a reserved subdomain. |

**Try the same page on two hosts.** Compare [Saltwick](https://saltwick.leaking.fyi) and [Gullhaven](https://gullhaven.leaking.fyi). Both serve `/` from the same code. The chart and quays render fresh so changes appear immediately. Saltwick renders in English and Gullhaven in Dutch because [the port sets the language](app/plugins/port-language.ts).

**Compare the metadata.** Open **Ship’s log** in the header to compare hosts, tenant IDs, resolution sources, languages and route scopes. Expand **Resolver and canonical site** or **Public tenant data** for details. The [tenant’s site config](shared/utils/site.ts) takes its default locale from the same public field as the interface. A port speaks one language, regardless of browser settings or cookies. Quay and Tide Report descriptions use that language.

[Sitemap filtering](server/plugins/sitemap-scope.ts) runs per request. Sitemap caching and automatic locale maps are disabled. The apex and `www` list chart pages on the apex. Ports list only `/` and `/tides` on their primary address. Founded ports and the operator still serve XML, but block indexing in their pages, headers and `robots.txt`.

A quay’s signed image URL includes its flag and durable ID. The [image hook](server/plugins/port-images.ts) checks both against the current founding before a cache hit. The origin refuses an old image after a flag change or hostname handover. On founded ports the origin keeps its checked image cache and sends `Cache-Control: no-store` on image hits, misses and `robots.txt`. Purge older external copies and [verify cache bypass](docs/proxy.md).

**Watch a cache hit.** Open [Saltwick’s local report](http://saltwick.localhost:3000/tides) and the ship’s log. Reload within 60 seconds of the observation. The render ID stays the same. After expiry, the first reader can still see that copy while Nitro refreshes it. Each time you open the log, it requests the public HTML once on the same origin and compares the host, tenant ID and render ID with the open document. Compare [Gullhaven](http://gullhaven.localhost:3000/tides) for a different owner. In the production build, both Farisle addresses share one port ID and have separate render IDs.

The [tenant-only rule](nuxt.config.ts) applies to `/tides` and Nuxt’s generated `/tides/_payload.json`. [Nuxt Tenancy](https://nuxt-tenancy.tberk.com/guide/caching) separates entries by owner, requested host and scheme. HTML and JSON refresh independently, so the document hydrates from its own inline observation. The [resolver](server/tenancy.ts) keeps editable flags out of the public snapshot and fresh pages publish them separately. Only the public report uses SWR. The full probe checks both responses for the expected owner, warm hits and eventual refresh when it sees stale data.

The [handover test](test/e2e/port-identity.test.ts) lets a previous owner’s request finish after a new port claims the same name. The new ID selects fresh entries, even with the old payload still warm. In a real handover, drain outstanding work, invalidate lookups on every instance and purge external caches. A CDN cannot see a change in the port ID.

**Follow a link.** The server calls `getTenantUrl` with a configured port or a current SQLite row. The [directory](server/utils/ports.ts) returns the URL, ID and public fields. Fees, demand, charter and leak canaries stay under `private`. [Redirects](server/middleware/port-homes.ts) apply only to HTML GET and HEAD requests. They accept both `/market` and `/market/`, discard queries and exclude ticket requests. Farisle’s alias uses `getVerifiedPrimaryUrl` to check ownership first.

**Follow a session.** Each port issues its own [host-only signed cookie](server/utils/captain-session.ts) bound to its hostname and durable ID. When you sail, the browser carries a [single-use ticket](server/utils/docking-tickets.ts) to the destination’s `/dock`. That port has one minute to exchange it for a local session. Only docked captains can see market prices and stock. The [server-rendered market](server/plugins/port-market.ts) uses `tenantFetch` for the same port’s API. The [restock task](server/tasks/market/restock.ts) uses `runWithTenant` to work with the same storage and cached daily prices outside a request.

**Watch a new port appear.** If someone visits an unclaimed subdomain, the resolver caches the miss. The [harbour office](server/api/harbour-office/index.post.ts) calls `invalidateTenantLookup({ host })` when it creates the port so the next request finds it immediately. Edits and closures invalidate by ID. The cache is local to one server process.

**Check for leaks.** Opening the log [reads the last result](server/api/leaks/latest.get.ts) for the current host and tenant ID. It never starts a probe. The log flags missing results, previous owners, older builds and checks at least 20 minutes old. Expand a check for diagnostics. Choose **Run live checks** to test this host with an isolated session. A live check leaves the stored report untouched.

Every ten minutes, the [scheduled report](server/utils/sea-leaks.ts) uses an allowlisted in-process probe and its own test sessions to check page ownership, private tenant data, cookies, trade ledgers, sitemaps, `robots.txt` and social images for leaks between ports. Opening the [full report](app/pages/leaks.vue) before the first run of a build starts a sea-wide check. The log labels that result separately from scheduled checks.

## Run locally

Use Node.js 24 and the pnpm version pinned in [package.json](package.json).

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open [the chart](http://localhost:3000), [Saltwick](http://saltwick.localhost:3000) or [Farisle](http://farisle.localhost:3000). Development supplies a secret and stores SQLite data in `.data/ports.db`. Migrations run at startup.

Each build has one root. `pnpm dev` and `pnpm build:local` use `localhost`, including `calmcove.localhost` and `farisle.localhost`. `pnpm build` uses `leaking.fyi` and Farisle’s custom domain. Both build commands write to `.output`. The browser test command builds the localhost version before running Playwright.

In development, open [the sitemap on www](http://www.localhost:3000/sitemap.xml) to see preview links on the requested host. Add [`?canonical`](http://www.localhost:3000/sitemap.xml?canonical) for the apex links. Development image previews also use the requested host. Both builds publish canonical links and images. The [development hook](server/plugins/dev-origin.ts) keeps bare `localhost` and its actual port when Site Config would substitute the dev listener.

[Simulate Gullhaven](http://localhost:3000/__tenancy/override?host=gullhaven.localhost&to=/tides) and [clear the override](http://localhost:3000/__tenancy/override?clear). Simulation uses the browser’s real origin. Test XML on real hosts because simulated sitemap requests return 404.

See [Contributing](CONTRIBUTING.md) for tests, migrations and the economy simulation.

## Configuration

Run **one server process**. Jobs, locks and lookup caches are local to it. Stop the old instance before starting another against the same volume. See the [deployment runbook](docs/deployment.md) for a staged reset and rollback.

Set these variables at runtime. Keep secrets out of build arguments and image layers. The [Docker image](Dockerfile) listens on port 3000. Mount a volume at `/app/data` to persist data. The [leak checks](server/utils/sea-leaks.ts) send the same HTTPS scheme as a production visitor so they exercise the same entries. The [HTTPS proxy](docs/proxy.md) must preserve `Host`, remove **every** `X-Forwarded-Host` and set one `X-Forwarded-Proto: https`. Check XML through the proxy as well as in the report.

| Variable | Purpose and production default |
| --- | --- |
| `NUXT_SEA_SECRET` | Supply at least 32 characters for sessions, tickets and daily prices and events. Also serves as Nuxt’s signing secret unless you set `NUXT_APP_SECRET`. |
| `NUXT_DATABASE_PATH` | SQLite file, defaults to `data/ports.db`. |
| `NUXT_DATABASE_REQUIRE_PREPARED` | Set to `true` for a pre-migrated file. Missing files, empty or incompatible journals and unreadable tables fail health checks. Defaults to `false` for automatic creation and migration. |
| `NUXT_JOBS_ENABLE_FILE` | Optional path to a regular file. When configured, all four [scheduled tasks](server/utils/jobs.ts) pause while it is absent. Leave unset for normal scheduling. |
| `NUXT_LEAK_RUNS_DIR` | Leak reports, defaults to `data/leak-runs`. |
| `NUXT_HARBOUR_OFFICE_CLOSED` | Set to `true` to stop new ports from opening. Existing ports stay open. |

For tests, leave prepared mode off and set either storage path to `:memory:`. Use `NUXT_SEA_SEED_DAY=YYYY-MM-DD` to repeat prices, events and rumours. Set `NUXT_SEA_EVENT` to `none` or pin a festival, storm or blockade with a value like `blockade:foamwell`.

## Starting with a fresh database

This schema starts with the eight seeded ports. The server refuses databases that used port names as IDs. Keep that file, its application image and its leak reports together for rollback.

For a new installation, start with the defaults and a runtime secret. No preparation command or marker is needed.

For a 0.6 reset, block all traffic, drain work, stop the old server and take a consistent SQLite backup. From a checkout with dependencies installed, run the following command with the backup path, a **new** file path and the UTC cutover time. The timestamp below is an example.

```sh
pnpm db:prepare .data/backup.db .data/ports.db 2026-12-19T13:00:00.123Z
```

The [preparation script](scripts/prepare-database.ts) opens the backup read-only and checks all eight migration hashes and times. Use a UTC timestamp ending in `Z` with whole seconds or three fractional digits. It must be at or after every founding and retirement and no later than the preparation clock. Active names rest for 30 days from cutover. Retired names keep their original expiry. Only unexpired reservations carry over. The command refuses to overwrite an existing destination.

Before starting the server, set `NUXT_DATABASE_REQUIRE_PREPARED=true`, point `NUXT_DATABASE_PATH` at the prepared file and `NUXT_LEAK_RUNS_DIR` at a fresh directory. Set `NUXT_JOBS_ENABLE_FILE` to an absent path on the volume until acceptance. HTTP requests and tasks already in progress can still write while the scheduler is paused. The server rejects all 0.6 sessions and tickets even if the secret stays the same. Players must sign on again and found new ports to get dashboard access.

## License

[MIT](LICENSE)
