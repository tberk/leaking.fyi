# Contributing to leaking.fyi

Follow the [local setup](README.md#run-locally). Keep changes focused and add tests for the behaviour you change. For tenant isolation, exercise the same route on two ports and check what each can see.

## Checks

For a quick check without building the app, run `pnpm test test/unit/hosts.test.ts`.

[GitHub Actions](.github/workflows/ci.yml) runs on pushes to `main` and pull requests targeting `main`. The `lint` job checks lint, types, migrations and the production build. The `test` job runs Vitest, and `browser` builds the localhost app and runs Playwright in Chromium. Use the commands below to reproduce the checks locally.

### Lint, types and tests

```sh
pnpm lint
pnpm typecheck
pnpm test
```

The full Vitest suite builds both deployment roots. To run one [server integration suite](test/e2e/), use `pnpm test test/e2e/market.test.ts`.

### Migrations

If you edit the [schema](server/database/schema.ts), run `pnpm db:generate`, review the [generated migrations](server/database/migrations) and commit them with the schema.

Run the following check with a clean migrations directory. Git reports staged files too, so run it **after committing** any intended migrations. Regenerating should leave `git status` empty.

```sh
pnpm db:generate
git status --porcelain server/database/migrations
test -z "$(git status --porcelain server/database/migrations)"
```

### Production build and browser tests

The [browser tests](e2e/) use Chromium’s headless shell. On Linux, use `pnpm exec playwright install --with-deps --only-shell chromium` for the install step to include system dependencies. This may require administrator privileges.

```sh
pnpm build
pnpm exec playwright install --only-shell chromium
pnpm test:e2e
```

`pnpm build` checks the production build. `pnpm test:e2e` builds the localhost version and starts it on port 3100. Set `PLAYWRIGHT_PORT` to use another port.

### Dependency updates

Run `pnpm audit` after updating dependencies. Review the build-tool overrides in [pnpm-workspace.yaml](pnpm-workspace.yaml) when updating their parent packages. Keep [workflow actions](.github/workflows/ci.yml) pinned to the full commit from the upstream repository and update the version comment alongside each pin.

### Economy changes

`pnpm test` already checks [a year of scores and trade routes](test/e2e/simulation.test.ts). If you change the [economy](server/utils/economy.ts), also run `pnpm simulate` locally to see the full report. Summarize how greedy and random captains performed in your PR.

## Commits and pull requests

- Use Conventional Commits for commit messages and PR titles, for example `fix: keep market prices private until docking`.
- Describe what changed and how you tested it. Omit AI co-author trailers and “Generated with” lines from commits and PR descriptions.
- Write “Nuxt Tenancy” in prose, `nuxt-tenancy` in code and “leaking.fyi” for the game.
