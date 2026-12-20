# Single-instance deployment and rollback

Use this procedure for the 0.6 to 0.7 reset. New installations can follow the [README](../README.md#configuration). The reset drops accounts, ownership, scores and gameplay. Only unexpired name reservations carry over.

## Before the maintenance window

- Obtain approval for the reset, downtime and rollback criteria. Disable automatic deployments before merging a release. Verify the queue is empty and the approved commit has passed checks. Keep rolling updates off. Two instances would share SQLite while running separate schedulers, locks and lookup caches.
- Protect the previous image, runtime settings, secret, volume, proxy configuration and matching deployment files as one recovery set. Treat old image history as sensitive. Audit access, remove secrets from builds and rotate to a fresh runtime-only secret for 0.7. Rehearse restoring the exact old image with a disposable copy of its database.
- Verify [HTTPS ingress](proxy.md), origin restrictions, both zones’ cache controls and scoped purge access. Test a maintenance rule **before cache lookup** covering all methods and paths on the apex, wildcard and custom domain. Verify denial from a second client and retain internal health access. The office switch covers only founding. GET requests can redeem tickets, create rumours and trigger reports.
- Prepare an isolated checkout of the exact candidate with Node 24 and `pnpm install --frozen-lockfile`. The runtime image omits the importer. Verify the named mount, free space and ownership independently. A missing volume may be silently recreated.

## Freeze and prepare

1. Close public traffic, drain requests, background fills and jobs, and allow more than 60 seconds after the last ticket issuance. Verify the last report finished. Stop 0.6 gracefully and confirm no writer or deployment retry remains. Its scheduler runs whenever the process is up.
2. Record the server’s UTC time with milliseconds and `Z` after stop. Protect a complete stopped copy including SQLite sidecars and reports. Use the SQLite backup API on a working copy to produce a standalone backup. Keep an independent verified copy. Check integrity, foreign keys, the eight ordered migration hashes and times against the 0.6 release, and counts.
3. Run `pnpm db:prepare "$backup" "$new" "$cutover"` with absolute paths and a new destination. The importer validates history and reservations in one read transaction. Use synchronized clocks. It rejects future cutovers, dates normalized by the parser, invalid names or timestamps and conflicting reservations. It refuses existing destination files and SQLite sidecars.
4. Independently compare every reservation in the closed result. Active names expire 2,592,000,000 ms after cutover. Retired names keep that same interval from retirement, excluding expiries at or before cutover. All reasons should be `reset`. Check integrity, foreign keys, the single initial migration, and empty ports, captains, trades, scores and storage. Save a pristine copy. Install into a fresh release directory without overwriting anything, with no sidecars, empty reports and **no jobs marker**. Verify checksum and write access for UID/GID 1000.

## Start and accept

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

1. Close traffic again. In the verified 0.7 container remove the marker and verify its absence.

   ```sh
   rm -f /app/data/v07/jobs-enabled
   ```

   Removing the environment variable enables normal scheduling. Keep it configured. Wait for in-flight tasks and requests to finish. Stop 0.7 and confirm no writers remain. Preserve its state and sidecars separately.
2. After public reopening, restoring 0.6 can lose writes and strand sessions. Obtain an explicit recovery decision and reconcile active and retired names before reopening founding. Prefer a forward fix when possible.
3. Restore the exact 0.6 image, secret, configuration, database and reports together. Remove 0.7 overrides. Verify the old mount and migration history before starting one instance. The old server can pass health with the wrong database and starts jobs immediately.
4. Restore compatible proxy rules, purge redirects in both directions and test health **and the harbour office**, sessions, old Calmcove routing, Farisle, sitemaps and scheduled reports before reopening. A retry requires a new freeze, timestamp, backup and destination.
