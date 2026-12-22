# leaking.fyi

leaking.fyi is an example app for Nuxt Tenancy. Each port in the trading game is a tenant with its own market and ledger. The eight built-in ports use English. Visitors can choose a language when founding a port.

- [nuxt.config.ts](nuxt.config.ts) registers seeded ports and route scopes. [server/tenancy.ts](server/tenancy.ts) resolves player-founded ports from SQLite.
- [app/pages/index.vue](app/pages/index.vue) selects the sea chart, port quay or operator view based on the host.
- [server/utils/market.ts](server/utils/market.ts) scopes stock, prices and trades to the current port. Use the port ID for persistent data because names can change hands.
- [test/e2e/](test/e2e/) covers server behaviour with Vitest. [e2e/](e2e/) covers browser flows with Playwright.

See [README.md](README.md#run-locally) for setup, [docs/architecture.md](docs/architecture.md) for request flow and [CONTRIBUTING.md](CONTRIBUTING.md) for checks and conventions.

Keep the README current. For isolation changes, test the same route on two ports and verify what each can see.
