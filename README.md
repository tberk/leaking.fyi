# leaking.fyi

A small trading game in which every port is a tenant. Captains sail from port to port, buying where a good is cheap and selling where it is dear, and every port is a host of its own.

It is the showcase of [Nuxt Tenancy](https://nuxt-tenancy.tberk.com): each feature of the module runs here on a real URL, in an app that installs the published package like any other.

> [!NOTE]
> Work in progress. The sea is being charted.

## The sea

| Where | What is there |
| --- | --- |
| `leaking.fyi`, `www.leaking.fyi` | The sea chart, and `/leaks`: the leak report of every host, run every ten minutes |
| `saltwick.leaking.fyi`, `gullhaven.leaking.fyi`, `tidemoor.leaking.fyi` | The quay of a port, where a captain signs on and sets sail, and `/dock`, where a ship comes in |
| Any other subdomain | Uncharted waters, a 404 |

A captain signs on at a port's quay under a name from the word lists, and starts there with 100 coins, an empty hold and 12 voyages a day. Nothing else is kept. Each host holds its own signed session cookie, host-only and named `__Host-captain` in production, so a captain signed on at one port is a stranger on every other host.

Sailing is a handoff between hosts. "Set sail" asks the port for a docking ticket: signed, valid for a minute, bound to the captain, the port it was issued in and the exact destination host, and good for one docking. The browser takes it to the destination's `/dock`, which swaps it for a session cookie of its own, moves the ship there and charges the harbour fee. The voyage counts when the ticket is issued, and the ship is at sea from then on, so it is never in two ports. Signing on is limited to 10 captains per address an hour, and tickets to 30 per captain a minute.

Every page has a ship's log: how the request was resolved, and a live leak report that checks that the cached page belongs to this host, that no server-only data of any port reaches the browser, and that the session cookie is scoped to this host. For that last check the report signs on a captain of its own, sends the cookie to every other host, and removes the captain again.

## How it maps to a SaaS

| In the game | In your app |
| --- | --- |
| A port, such as `saltwick.leaking.fyi` | A customer, on its own subdomain or domain |
| A captain | A user |
| The harbour master | The customer's admin |
| The sea chart on `leaking.fyi` | The marketing site on the apex |

## Development

Requires Node.js 24 and pnpm (the version is pinned in `package.json`).

```bash
pnpm install
pnpm dev
```

The database is SQLite, at `.data/leaking.db` in development. Migrations are committed in `server/database/migrations` and applied when the server starts; after a change to `server/database/schema.ts`, run `pnpm db:generate`.

Open `http://localhost:3000` for the apex and `http://saltwick.localhost:3000` for a port. Browsers resolve `*.localhost` to your machine, so no hosts-file entries are needed.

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

## Configuration

| Variable | What it is |
| --- | --- |
| `NUXT_SEA_SECRET` | At least 32 characters. The keys that sign session cookies and docking tickets are derived from it, one for each. Without it, captains cannot sign on or sail. Development has one of its own. |
| `NUXT_DATABASE_PATH` | The SQLite database. Defaults to `data/leaking.db`, which is `/app/data/leaking.db` in the Docker image, a persistent volume. `:memory:` keeps it as long as the server runs. |
| `NUXT_LEAK_RUNS_DIR` | Where the runs of the leak report across the sea are kept. Defaults to `data/leaks`; `:memory:` keeps them as long as the server runs. A run made by an earlier build is never shown as the latest. |

## License

[MIT](LICENSE)
