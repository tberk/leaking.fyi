# Contributing to leaking.fyi

Follow the [local setup](README.md#run-locally). Keep changes focused and add tests for the behaviour you change. For tenant isolation, exercise the same route on two ports and check what each can see.

## Checks

```sh
pnpm lint
pnpm typecheck
pnpm test
```

Run a single Vitest suite with `pnpm test test/e2e/market.test.ts`. Vitest builds both deployment roots. `pnpm test:e2e` builds the localhost version and starts it on port 3100. Set `PLAYWRIGHT_PORT` to use another port.

```sh
pnpm build
pnpm exec playwright install chromium
pnpm test:e2e
```

- After editing the [schema](server/database/schema.ts), run `pnpm db:generate` and commit the [migrations](server/database/migrations) with it.
- After changing the [economy](server/utils/economy.ts), run `pnpm simulate` to compare greedy and random captains over a year.

## Commits and pull requests

- Use Conventional Commits for commit messages and PR titles, for example `fix: keep market prices private until docking`.
- Describe what changed and how you tested it. Omit AI co-author trailers and “Generated with” lines from commits and PR descriptions.
- Write “Nuxt Tenancy” in prose, `nuxt-tenancy` in code and “leaking.fyi” for the game.
