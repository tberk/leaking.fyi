# Single-instance deployment and rollback

## Production configuration

Run **one server process**. Jobs, locks and lookup caches are local to it. Stop the old instance before starting another against the same volume.

Set runtime variables when starting the server. Keep secrets out of build arguments and image layers. The [Docker image](../Dockerfile) listens on port 3000. Mount a volume at `/app/data` to persist data.

The [HTTPS proxy](proxy.md) must preserve `Host`, remove **every** `X-Forwarded-Host` and set one `X-Forwarded-Proto: https`. Check XML through the proxy as well as in the report.

| Variable | Purpose and production default |
| --- | --- |
| `NUXT_SEA_SECRET` | Supply at least 32 characters for sessions, tickets and daily prices and events. Also serves as Nuxt’s signing secret unless you set `NUXT_APP_SECRET`. |
| `NUXT_DATABASE_PATH` | SQLite file, defaults to `data/ports.db`. |
| `NUXT_DATABASE_REQUIRE_PREPARED` | Set to `true` for a pre-migrated file. Missing files, empty or incompatible journals and unreadable tables fail health checks. Defaults to `false` for automatic creation and migration. |
| `NUXT_JOBS_ENABLE_FILE` | Optional path to a regular file. When configured, all four [scheduled tasks](../server/utils/jobs.ts) pause while it is absent. Leave unset for normal scheduling. |
| `NUXT_LEAK_RUNS_DIR` | Leak reports, defaults to `data/leak-runs`. |
| `NUXT_HARBOUR_OFFICE_CLOSED` | Set to `true` to stop new ports from opening. Existing ports stay open. |

For tests, leave prepared mode off and set either storage path to `:memory:`. Use `NUXT_SEA_SEED_DAY=YYYY-MM-DD` to repeat prices, events and rumours. Set `NUXT_SEA_EVENT` to `none` or pin a festival, storm or blockade with a value like `blockade:foamwell`.

## Starting with a fresh database

For a new installation, supply a runtime secret, mount persistent storage and leave the other defaults in place. The server creates and migrates the database on startup. The eight seeded ports come from [configuration](../server/data/sea.ts). No preparation command or jobs marker is needed.

## Routine upgrades

Check for schema changes before restarting in prepared mode. It never applies migrations. Drain work and stop the sole writer before backing up the database, sidecars and reports. Keep the matching image, settings and secret with the backup. Verify the mount and database after startup, even when `/healthz` passes.

## Reset from 0.6 to 0.7

The server refuses databases that used port names as IDs. This one-time reset drops accounts, ownership, scores and gameplay. Only unexpired name reservations carry over. The server rejects 0.6 sessions and tickets even if the secret stays the same. Players must sign on again and found new ports for dashboard access.

### Before the maintenance window

- Obtain approval for the reset, downtime and rollback criteria. Disable automatic deployments before merging a release. Verify the queue is empty and the approved commit has passed checks. Keep rolling updates off. Two instances would share SQLite while running separate schedulers, locks and lookup caches.
- Protect the previous image, runtime settings, secret, volume, proxy configuration and matching deployment files as one recovery set. Treat old image history as sensitive. Audit access, remove secrets from builds and rotate to a fresh runtime-only secret for 0.7. Rehearse restoring the exact old image with a disposable copy of its database.
- Verify [HTTPS ingress](proxy.md), origin restrictions, both zones’ cache controls and scoped purge access. Test a maintenance rule **before cache lookup** covering all methods and paths on the apex, wildcard and custom domain. Verify denial from a second client and retain internal health access. The office switch covers only founding. GET requests can redeem tickets, create rumours and trigger reports.
- Prepare an isolated checkout of the exact candidate with Node 24 and `pnpm install --frozen-lockfile`. The runtime image omits the importer. Verify the named mount, free space and ownership independently. A missing volume may be silently recreated.

### Freeze and prepare

1. Close public traffic, drain requests, background fills and jobs, and allow more than 60 seconds after the last ticket issuance. Verify the last report finished. Stop 0.6 gracefully and confirm no writer or deployment retry remains. Its scheduler runs whenever the process is up.
2. Record the server’s UTC time with milliseconds and `Z` after stop. Protect a complete stopped copy including SQLite sidecars and reports. Use the SQLite backup API on a working copy to produce a standalone backup. Keep an independent verified copy. Check integrity, foreign keys, the eight ordered migration hashes and times against the 0.6 release, and counts.
3. Run the [preparation script](../scripts/prepare-database.ts) from the candidate checkout. Set `backup` and `new` to absolute paths for the standalone backup and a new destination. Set `cutover` to the recorded UTC instant with whole seconds or three fractional digits, for example `2026-12-19T13:00:00.123Z`.

   ```sh
   pnpm db:prepare "$backup" "$new" "$cutover"
   ```

   The script opens the backup read-only and checks the hashes and timestamps of all eight migrations along with the name reservations in one read transaction. Use synchronized clocks. Cutover must be at or after every founding and retirement and no later than the preparation clock. The script rejects invalid dates, names and conflicting reservations. It refuses existing destination files and SQLite sidecars.
4. Independently compare every reservation in the closed result. Active names expire 30 days (2,592,000,000 ms) after cutover. Retired names keep that same interval from retirement, excluding expiries at or before cutover. All reasons should be `reset`. Check integrity, foreign keys, the single initial migration, and empty ports, captains, trades, scores and storage. Save a pristine copy. Install into a fresh release directory without overwriting anything, with no sidecars, empty reports and **no jobs marker**. Verify checksum and write access for UID/GID 1000.

### Start and accept

For example, set these runtime values alongside the new secret.

```dotenv
NUXT_DATABASE_PATH=/app/data/v07/ports.db
NUXT_DATABASE_REQUIRE_PREPARED=true
NUXT_LEAK_RUNS_DIR=/app/data/v07/leak-runs
NUXT_JOBS_ENABLE_FILE=/app/data/v07/jobs-enabled
```

1. Start one instance behind the gate. Check the effective settings, image, mount and open file. Expect IPv4 `/healthz` to return 200. Prepared mode requires the complete bundled journal and checks that every application table can be read. It never creates or migrates a database. On failure the process can still listen and health returns 503. Stop and investigate. A different valid 0.7 file can pass, so verify reservations and reset counts again before exercising the app.
2. Confirm eight seeded ports and zero owners. Purge old redirects and cached content in both zones. Verify Calmcove’s subdomain before releasing the legacy paths. Check the apex and www redirects, both Farisle addresses, unknown hosts, the operator and [edge acceptance checks](proxy.md). Exercise sign-on, sailing, cookie isolation, sign-off and the full report privately. Verify no leftover captains. Keep founding, closure and trades on disposable copies.
3. With public traffic still blocked, run the following in the verified container as the app user.

   ```sh
   touch /app/data/v07/jobs-enabled
   ```

   All four tasks check for a regular file at each invocation. Missing files, directories, symlinks and filesystem errors leave them paused. The marker survives restarts on the volume. Enabling waits for the next scheduled invocation. Missed ticks are skipped. Verify a new passing report in `leak-runs/latest` at the next ten-minute boundary without requesting one. Check restock and abandonment, then release traffic and observe the next hourly rollover. Record release evidence without secrets. Keep automatic deployments off.

## Pause or roll back

For a routine rollback, stop new traffic, drain work and stop the writer. Preserve current writes and obtain approval before discarding any. Restore the matching image, settings, secret, database and reports together. Verify the mount, health, harbour office, [public routes](proxy.md#verify-through-the-public-edge) and scheduled checks.

### Reversing the 0.6 reset

1. Close traffic again. In the verified 0.7 container remove the marker and verify its absence.

   ```sh
   rm -f /app/data/v07/jobs-enabled
   ```

   Removing the environment variable enables normal scheduling. Keep it configured. Wait for in-flight tasks and requests to finish. Stop 0.7 and confirm no writers remain. Preserve its state and sidecars separately.
2. After public reopening, restoring 0.6 can lose writes and strand sessions. Obtain an explicit recovery decision and reconcile active and retired names before reopening founding. Prefer a forward fix when possible.
3. Restore the exact 0.6 image, secret, configuration, database and reports together. Remove 0.7 overrides. Verify the old mount and migration history before starting one instance. The old server can pass health with the wrong database and starts jobs immediately.
4. Restore compatible proxy rules, purge redirects in both directions and test health **and the harbour office**, sessions, old Calmcove routing, Farisle, sitemaps and scheduled reports before reopening. A retry requires a new freeze, timestamp, backup and destination.
