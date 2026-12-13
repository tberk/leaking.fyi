# leaking.fyi

A small trading game in which every port is a tenant. Captains sail from port to port, buying where a good is cheap and selling where it is dear, and every port is a host of its own.

It is the showcase of [Nuxt Tenancy](https://nuxt-tenancy.tberk.com): each feature of the module runs here on a real URL, in an app that installs the published package like any other.

> [!NOTE]
> Work in progress. The sea is being charted.

## The sea

| Where | What is there |
| --- | --- |
| `leaking.fyi`, `www.leaking.fyi` | The sea chart, and `/leaks`: the leak report of every host, run every ten minutes |
| `saltwick.leaking.fyi`, `gullhaven.leaking.fyi`, `tidemoor.leaking.fyi` | The quay of a port, where a captain signs on |
| Any other subdomain | Uncharted waters, a 404 |

A captain signs on at a port's quay under a name from the word lists, and starts there with 100 coins and an empty hold. Nothing else is kept. Each host holds its own signed session cookie, host-only and named `__Host-captain` in production, so a captain signed on at one port is a stranger on every other host.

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

# Playwright, against the production build
pnpm build
pnpm exec playwright install chromium
pnpm test:e2e
```

## Configuration

| Variable | What it is |
| --- | --- |
| `NUXT_SEA_SECRET` | At least 32 characters. The keys that sign session cookies are derived from it. Without it, captains cannot sign on. Development has one of its own. |
| `NUXT_DATABASE_PATH` | The SQLite database. Defaults to `data/leaking.db`, which is `/app/data/leaking.db` in the Docker image, a persistent volume. |

## License

[MIT](LICENSE)
