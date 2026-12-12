# leaking.fyi

A small trading game in which every port is a tenant. Captains sail from port to port, buying where a good is cheap and selling where it is dear, and every port is a host of its own.

It is the showcase of [Nuxt Tenancy](https://nuxt-tenancy.tberk.com): each feature of the module runs here on a real URL, in an app that installs the published package like any other.

> [!NOTE]
> Work in progress. The sea is being charted.

## The sea

| Where | What is there |
| --- | --- |
| `leaking.fyi`, `www.leaking.fyi` | The sea chart, and `/leaks`: the leak report of every host, run every ten minutes |
| `saltwick.leaking.fyi`, `gullhaven.leaking.fyi`, `tidemoor.leaking.fyi` | The quay of a port |
| Any other subdomain | Uncharted waters, a 404 |

Every page has a ship's log: how the request was resolved, and a live leak report that checks that the cached page belongs to this host and that no server-only data of any port reaches the browser.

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

## License

[MIT](LICENSE)
