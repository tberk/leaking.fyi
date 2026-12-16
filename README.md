# leaking.fyi

A small trading game in which every port is a tenant. Captains sail from port to port, buying where a good is cheap and selling where it is dear, and every port is a host of its own.

It is the showcase of [Nuxt Tenancy](https://nuxt-tenancy.tberk.com): each feature of the module runs here on a real URL, in an app that installs the published package like any other.

> [!NOTE]
> Work in progress. The sea is being charted.

## The sea

| Where | What is there |
| --- | --- |
| `leaking.fyi`, `www.leaking.fyi` | The sea chart; `/found`, the harbour office; `/captains`, the captains' table; and `/leaks`: the leak report of every host, run every ten minutes |
| `saltwick`, `gullhaven`, `tidemoor`, `brinmouth`, `kelpford` and `foamwell.leaking.fyi` | The quay of a port, where a captain signs on and sets sail; `/market`, where a ship docked there trades; and `/dock`, where a ship comes in |
| `farisle.tberk.com` | The far island: a seeded port on a domain of its own, found by the `customDomain` resolver; `farisle.leaking.fyi` sends its pages there |
| `leaking.fyi/calmcove` | The capital's bay: a seeded port with no host of its own, below a path of the apex's, found by the `path` resolver; `calmcove.leaking.fyi` sends its pages there |
| `<name>.leaking.fyi` | A port founded at the harbour office, found by the lookup resolver; `/harbour-master`, where its founder takes office; and `/dashboard`, where its harbour master runs it |
| `harbourmaster.leaking.fyi` | The operator's view: every port, and how the lookup resolver's cache is doing |
| Any other subdomain | Uncharted waters, a 404 |

### How it maps to a SaaS

| In the game | In your app |
| --- | --- |
| A port, such as `saltwick.leaking.fyi` | A customer, on its own subdomain or domain |
| A captain | A user |
| The harbour master | The customer's admin |
| The sea chart on `leaking.fyi` | The marketing site on the apex |

## Playing

**Captains.** A captain signs on at a port's quay under a name from the word lists, and starts there with 100 coins, an empty hold and 12 voyages a day. Nothing else is kept. Each host holds its own signed session cookie, host-only and named `__Host-captain` in production (`__Secure-captain` below the bay's prefix), so a captain signed on at one port is a stranger on every other host.

**Sailing** is a handoff between hosts. "Set sail" asks the port for a docking ticket: signed, valid for a minute, bound to the captain, the port it was issued in and the exact destination host, and good for one docking. The browser takes it to the destination's `/dock`, which swaps it for a session cookie of its own, moves the ship there and charges the harbour fee. A ticket it turns away sends the browser on to a page that says why, at an address without the ticket. The voyage counts when the ticket is issued, and the ship is at sea from then on, so it is never in two ports.

**Trading.** Each port produces two goods, cheap there, and wants two, dear there. Prices are set per port and day from a secret seed, so the same day is the same puzzle for every captain, and one port a day has an event that the chart names: a festival, a storm that doubles the harbour fee, or a blockade that no ship may sail to. Only a ship docked at a port is told its prices, stock and fee: `/market` renders on the server from the port's own `/api/market`, which it fetches as the port with the captain's cookie. Each unit bought makes the next one dearer, each unit sold the next one cheaper, and every ten minutes a task moves every port's stock a third of the way back. Every trade goes into the port's ledger, which reads that port's trades and no other's; the trade and its move of the port's stock are written in one transaction, so neither is kept without the other.

**Scores.** The day's score is the coins at its end. A new day starts at midnight UTC with 100 coins, an empty hold and 12 voyages again, wherever the ship lies. `/captains` on the apex shows today's standings and yesterday's final table: the top 20 captains who sailed or traded that day, by their generated names and coins only, ties going to whoever reached the amount first. When a captain's day turns, its score is kept; an hourly task turns the day for every captain not seen since midnight and removes captains unseen for 30 days, with their scores.

## Founding a port

Anyone can found a port at the harbour office on the apex. Every setting is a pick: a name from the word lists (rerolled, never typed), a free anchorage on the chart, two goods it produces and two it wants, a flag colour, a language and a harbour fee of 1 to 10 coins.

The office inserts the port into the database and calls `invalidateTenant()` for its host, so a host that was uncharted waters a moment before is a port at once: the lookup resolver in `server/tenancy.ts`, which runs after the `subdomain` resolver of the seeded ports, finds it on its first request and caches it. The founder gets a founding ticket like a docking ticket (signed, valid for a minute, bound to the new host, good once), which the new host's `/harbour-master` swaps for a cookie of its own, `__Host-harbourmaster`, apart from any captain's.

Founded ports are sailed to and traded at like the seeded ones, with a smaller market: the seeded ports hold the sea's charter, a server-only field of their tenant data, and a founded port, which has no way to get one, starts each day with half the stock. Days' events and taverns' rumours stay among the seeded ports.

**The dashboard.** The harbour master runs the port from `/dashboard` on its host, which answers that cookie and no other: a captain, a stranger and the harbour master of another port are refused. There the harbour master:

- changes the harbour fee and the flag, each a pick again; every save calls `invalidateTenant()` for the port and drops the cached chart and quays, so the next request on its host, and the chart, see both;
- reads the fees ships have paid to dock there, which go to no captain, and the port's ledger, which holds its trades and no other port's;
- closes the port.

**Closing.** A closed port goes with its ledger and stock, its host is uncharted waters from the next request on, and its name rests for 30 days, as long as any cookie of the old port lives, before a port of that name is founded again; the word lists make 3,072 names. A captain is a cookie of each host, so a ship lying at a port that goes moves to the port it last sailed from, where its captain is known, or to the nearest seeded port if it signed on there; ships bound there turn back to where they left, with their voyage unspent.

A founded port where no ship trades for 24 hours, counted from its founding until the first trade and from each trade after, is abandoned: a task that runs every ten minutes, `ports:abandon`, removes it the same way, and the dashboard says when that will be. Seeded ports are never abandoned.

## Limits

| What | Limit |
| --- | --- |
| Signing on | 10 captains per address an hour |
| Docking tickets | 30 per captain a minute |
| Trades | 60 per captain a minute |
| Founding | 3 ports per address an hour |
| Founded ports | 200 at once in the sea |

## Hosts beyond the subdomain

**The far island.** Farisle is a seeded port like the others, served on `farisle.tberk.com`, outside the sea's root domain: `customDomains` maps that host to it, and the `customDomain` resolver runs ahead of the `subdomain` one. Its subdomain, `farisle.leaking.fyi`, still resolves to it, and with `redirectToPrimaryHost` its pages are sent on to the domain its site URL names, while API calls are answered where they are made.

Every link to a port, every docking ticket's destination and every host the leak report checks come from one helper (`portHost`, `portPlace` and `portBase` in `shared/utils/hosts.ts`), which names the island's domain under `leaking.fyi`, and `farisle.localhost` in development, where its domain does not lead.

**The capital's bay.** Calmcove has no host of its own: it lives at `leaking.fyi/calmcove`, where the `path` resolver finds it, and the app sees its requests without the prefix, so it is served by the same pages and routes as every other port. Links, redirects and fetches stay below the prefix, and docking tickets are bound to the host and the prefix together.

It shares its origin with the apex, and the browser keeps the paths of one origin apart only by `Path`, so its session cookie is `__Secure-captain` with `Path=/calmcove` (`__Host-` requires `Path=/`): the apex's pages never get it, and its signature names the port, so another port's cookie is refused there. Its sitemap is at `leaking.fyi/calmcove/sitemap.xml`, which the apex's `robots.txt` names, as crawlers read only that one.

Being in `tenants`, every seeded port also resolves in the path, and the bay's port on its subdomain: their pages are sent to their home (`leaking.fyi/saltwick` to `saltwick.leaking.fyi`, `calmcove.leaking.fyi` to the bay), and everything else there is a 404.

**The operator host.** `harbourmaster.leaking.fyi` is in `reservedSubdomains`: it resolves to the apex state marked `reserved`, so it is never a port and no resolver is asked about it, and it is served neither the apex's pages and routes nor a port's, only those with no scope. Its `/` lists every port, seeded and founded, by public data only, with the lookup resolver's cache: lookups, resolver calls, hit rate and the hosts it holds. `/api/operator`, which the page reads in the browser, has no scope either, and turns every other host away itself.

The numbers are Nuxt Tenancy's own, read with `getTenantCacheStats()` and counted on each server since it started: a lookup is one question to the cache about a host (every host that is no seeded port, the root domain included, and once more for an error page), a call is the resolver running on a miss, and the rest were answered from the cache. They hold no host and no port.

## Languages

Every port speaks a language of its own, as it flies a flag of its own:

| Language | Ports |
| --- | --- |
| English | Saltwick, Brinmouth, Farisle, Calmcove |
| German | Kelpford |
| French | Tidemoor |
| Spanish | Foamwell |
| Dutch | Gullhaven |
| Picked at the harbour office | A founded port |

The language is public tenant data, and `@nuxtjs/i18n` takes the locale from the port alone (`app/plugins/port-language.ts`), not from the path, the browser or a cookie. So a port's quay, market, tavern, dashboard and turned-away and error pages render in its language on the server, with `<html lang>` to match, and hydrate in it; the cached quay stays one entry per host (and per prefix in the bay), and sailing to another port is also sailing into its language. Goods, events and refusals travel from the API as ids and are told in the page's language where they are shown. The apex, the operator host and uncharted waters speak English, and so does every ship's log, which is for developers.

## Search engines and social images

Every host has a site config of its own, set through Nuxt Tenancy's integration with `nuxt-site-config`:

- A port's URL is the origin it was requested on (the far island's is its own domain, on every host), and its name and description come from its tenant's `site` field, which the lookup resolver gives a founded port too, with `indexable: false`.
- The apex and the operator host name the origin of the host they were resolved from, which Nuxt Tenancy sets too, never from `X-Forwarded-Host`. A server middleware adds the rest: `www` names the apex, the operator host has a name of its own and is kept out of search engines, and so is an unknown host, which names itself.

So each host's canonical URL, `sitemap.xml` (`@nuxtjs/sitemap`) and `robots.txt` (`@nuxtjs/robots`) name that host only. Each sitemap lists only the pages its host serves, as the module's 404 takes the pages of the other side away; a founded port's `robots.txt` and pages keep search engines out. Each host's social image is drawn by `nuxt-og-image` from that host's site config, with a port's flag, so one template serves every host and the image's cache keeps one entry per host.

## The ship's log

Every page has a ship's log: how the request was resolved, and a live leak report that checks that:

- the cached page belongs to this host;
- no server-only data of any port reaches the browser;
- the session cookie is scoped to this host;
- the ledger holds this port's trades only;
- the sitemap and `robots.txt` name this host's site only;
- the social image is this host's own: requested twice on this host it is the same image, and the same URL requested on another host is another.

The server sits behind a proxy that ends TLS, so `trustForwardedProto` is on: a cached page keeps one entry per scheme as well as per host, and the report, whose requests never leave the server, names `https` as the proxy would (`tenantFetchAs()`), so it reads the entries that visitors are handed.

For the cookie and ledger checks the report signs on a captain of its own, sends the cookie to the apex, the operator host, every seeded port, the far island's subdomain, the bay's subdomain and the bay on `www`, and three founded ports drawn at random, reads the ledger as that captain, checks that a stranger is told no prices, and removes the captain again.

## Development

Requires Node.js 24 and pnpm (the version is pinned in `package.json`).

```bash
pnpm install
pnpm dev
```

Open `http://localhost:3000` for the apex and `http://saltwick.localhost:3000` for a port. Browsers resolve `*.localhost` to your machine, so no hosts-file entries are needed.

The database is SQLite, at `.data/leaking.db` in development. Migrations are committed in `server/database/migrations` and applied when the server starts; after a change to `server/database/schema.ts`, run `pnpm db:generate`.

### Tests

```bash
# Lint and typecheck
pnpm lint
pnpm typecheck

# Vitest: unit tests, and end-to-end tests against a built server
pnpm test

# Playwright, against the production build, on a server of its own at
# port 3100 (PLAYWRIGHT_PORT moves it), with its data in memory
pnpm build
pnpm exec playwright install chromium
pnpm test:e2e
```

Run one file with `pnpm test test/e2e/market.test.ts`. Vitest builds only the Nuxt configurations the selected suites need. Each `setupApp()` starts a fresh server. Use `runtimeConfig` for per-server settings and add a named build in `test/e2e/setup.ts` for changes to modules or routes. Builds expire at the end of the run and before each watch rerun.

### The economy

Every number of the economy, from base prices to the festival's markup, is in `server/utils/economy.ts`. The simulation plays greedy and random captains through a year of days with that code and a fixed seed, and reports the spread of their scores and the best route of each day. Run it after changing a number:

```bash
pnpm simulate
pnpm simulate --days 30 --from 2027-06-01 --seed another-seed
pnpm simulate --json
```

CI runs it with the Vitest suites (`test/e2e/simulation.test.ts`). It fails when:

- random captains keep up with greedy ones;
- one route is the best on half the days or more;
- the best route sails to the festival on half its days or more;
- the greedy captain's median day ends outside 400–625 coins: a good day is meant to end near 500 from 100.

## Configuration

| Variable | What it is |
| --- | --- |
| `NUXT_SEA_SECRET` | At least 32 characters. The keys that sign session cookies and docking tickets, and the seed of each day's prices and event, are derived from it, one for each. Without it, captains cannot sign on, sail or trade. Development has one of its own. Unless `NUXT_APP_SECRET` is set, it is also Nuxt's own secret, from which Nuxt derives the key that signs the URLs of the social images, so no visitor can make an image of their own. |
| `NUXT_DATABASE_PATH` | The SQLite database, which also keeps each port's stock and tavern rumour of the day, so they outlast a restart. Defaults to `data/leaking.db`, which is `/app/data/leaking.db` in the Docker image, a persistent volume. `:memory:` keeps it as long as the server runs. |
| `NUXT_LEAK_RUNS_DIR` | Where the runs of the leak report across the sea are kept. Defaults to `data/leaks`; `:memory:` keeps them as long as the server runs. A run made by an earlier build is never shown as the latest. |
| `NUXT_HARBOUR_OFFICE_CLOSED` | `true` closes the harbour office. |
| `NUXT_SEA_EVENT` | For tests: pins the event of every day, as `<festival\|storm\|blockade>:<port>`, or `none` for days without one. Unset, each day's event is drawn from the secret seed. |

## License

[MIT](LICENSE)
