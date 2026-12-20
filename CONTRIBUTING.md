# Contributing to leaking.fyi

Follow the [local setup](README.md#run-locally). Keep changes focused and add tests for the behaviour you change. For tenant isolation, exercise the same route on two ports and check what each can see.

## Checks

For a quick check without building the app, run `pnpm test test/unit/hosts.test.ts`.

Run these checks locally to match [CI](.github/workflows/ci.yml). The migration check fails if generation leaves changed or untracked files.

```sh
pnpm lint
pnpm typecheck
pnpm db:generate
git status --porcelain server/database/migrations
test -z "$(git status --porcelain server/database/migrations)"
pnpm test
```

The full Vitest suite builds both deployment roots. Run a single integration suite with `pnpm test test/e2e/market.test.ts`.

The browser tests use Chromium’s headless shell. On Linux, use `pnpm exec playwright install --with-deps --only-shell chromium` for the install step to include system dependencies. This may require administrator privileges.

```sh
pnpm build
pnpm exec playwright install --only-shell chromium
pnpm test:e2e
```

`pnpm build` checks the production build. `pnpm test:e2e` builds the localhost version and starts it on port 3100. Set `PLAYWRIGHT_PORT` to use another port.

- After editing the [schema](server/database/schema.ts), run `pnpm db:generate` and commit the [migrations](server/database/migrations) with it.
- After changing the [economy](server/utils/economy.ts), run `pnpm simulate` to compare greedy and random captains over a year.

## Commits and pull requests

- Use Conventional Commits for commit messages and PR titles, for example `fix: keep market prices private until docking`.
- Describe what changed and how you tested it. Omit AI co-author trailers and “Generated with” lines from commits and PR descriptions.
- Write “Nuxt Tenancy” in prose, `nuxt-tenancy` in code and “leaking.fyi” for the game.
