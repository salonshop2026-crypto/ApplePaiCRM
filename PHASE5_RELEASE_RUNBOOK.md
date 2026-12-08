# Phase 5: release and recovery runbook

Local automation is separate from client acceptance. A green local check does not certify the live database, backups, actual device performance or years of future maintenance.

## Repeatable local verification

Use Node 22.14 or later. From `frontend`, install the locked dependencies with `npm ci --ignore-scripts`, then run `npm run release:check`.

The runner checks TypeScript, frontend source lint, a production-style **fixture build**, generated admin/manager/staff/public HTML, compiled bundle safety, startup JavaScript size, all scripts in `scripts/release-tests.json`, isolated PostgreSQL suites, network-failure guards, pagination and a 100,000-visit calculation benchmark. It writes logs and `results.json` under `.release-check`. Failed checks return a failing exit code. Concurrent runs in the same report directory are rejected.

**Never deploy the fixture build.** It uses an inert test URL/key and its result explicitly keeps `productionReady: false`. Build the real release separately with `npm run build`, using the intended deployment environment. The build rejects missing configuration, non-HTTPS database URLs and private/service-role keys exposed as the public frontend key.

The GitHub workflow `.github/workflows/release-check.yml` runs the same checks from a clean checkout and retains logs. It does not apply SQL, seed databases, upload assets or deploy. No secrets are required for the fixture job. The isolated database engine is pinned in the project's development dependencies; a separate temporary installation is no longer required. Existing `PAYMENT_TEST_ENGINE` overrides remain available for troubleshooting.

## Changes made for release safety

- Load route pages independently, show a loading state, and provide an explicit reload action after a page/chunk failure. The reload message asks users to check a saved financial record before starting another transaction.
- Reuse a branch-scoped customer index and repeated calendar-date conversions when aggregating visit history, rather than rebuilding the full customer index for every appointment.
- Page through complete customer/appointment/receipt/store history instead of assuming the database's first page contains all records. Incomplete/changing pages and a deliberate upper safety bound fail with an error instead of returning a successful truncated history. This is not an atomic multi-query snapshot: retry after changes; future high-volume reporting should use server-side period aggregates rather than download years of raw records.
- Optional browser-cache failures cannot invalidate a confirmed database save. Preserve original historical material evidence before clearing browser storage. Caches are not backups.
- Missing database configuration and upload failures fail closed. Remove browser-only API/demo success paths. The image upload test now uses mocks and never attempts a live upload.
- Public homepage services, bestsellers, product details and saved favourites use the saved catalog only. Missing/empty catalogs do not substitute sample prices, products or invented stock; draft product detail URLs are rejected.
- Qualify appointment customer, phone, service and staff lookups by branch and remove routine customer-name booking logs.
- Add the assigned-staff booking overlap migration, retain booked duration snapshots, and reject overlapping assignments/reschedules at the database under staff resource locks. Cancellation frees a slot; adjoining appointments are allowed; overnight overlaps count. Public requests with no assigned staff stay queued and do not reserve a stylist.

## Migration order and review

The later staff-persistence remediation also requires `20261111_atomic_staff_credit.sql` after the existing canonical prerequisites. Coordinate staff-credit clients and the database guard: older clients that directly edit credit fields will be rejected. Review existing balances/history rather than rebuilding or guessing them. `HANDOVER_FIX_PROGRESS.md` records the local staff fix and verification; no live application of this migration is implied.

The homepage/privacy/realtime remediation additionally requires `20261112_homepage_privacy_realtime.sql`. It checks existing secure public booking/profile/order RPCs and RLS before changing grants/publication. Deploy the matching directory clients and homepage RPC callers together. `VERCEL_API_ROLLOUT.md` covers the native API functions, server configuration and actual preview acceptance checks.

Apply all outstanding canonical migrations in order to **staging first**, including the Phase 2 payment, Phase 3 inventory, Phase 4 collection-date and `20261110_assigned_booking_overlap_guard.sql` migrations. Do not run demo seed files. Do not assume a clean fixture proves compatibility with custom production views, policies, triggers or invalid historical data.

The booking migration preserves existing appointments and does not delete overlaps. Existing duration snapshots are initialized using the current branch service catalog, or the existing 30-minute fallback when there are no matching services. Verify future legacy bookings and their durations against original records before reopening booking. Later catalog duration edits do not silently change saved appointment durations. Unassigned requests need a separate operational capacity/assignment review.

Follow `PAYMENT_RELEASE_CHECKLIST.md`, `INVENTORY_RELEASE_CHECKLIST.md`, `REPORTING_RELEASE_CHECKLIST.md` and `STAGING_AUTHORIZATION_CHECKLIST.md`. Historical payment, receipt, stock and collection-date reviews are mandatory. Existing legacy MySQL/Express and backend folders are not validated by the Supabase frontend release check; do not expose an unused legacy API as part of this deployment without a separate backend review.

## Staging acceptance: record evidence, not assumptions

| Gate | Required evidence | Current status |
| --- | --- | --- |
| Identity | Real admin/manager/staff/customer/anonymous sessions; deactivation; cross-branch reads and writes; Storage RLS | Not performed in staging |
| Exposed credentials | Previously exposed administrator password rotated and sessions revoked by the account owner | Owner confirmation required |
| Simultaneous booking | Two independent connections book overlapping staff slots; exactly one succeeds; check reschedules, cancellation, adjacency and overnight appointments | Isolated cases only; real connections required |
| Simultaneous financial writes | Two sessions collect/pay/receive/transfer/complete orders; no duplicate money or stock; test opposing transfers | Isolated cases only; real connections required |
| Lost responses | Disconnect after commit, retry the same action, reload and verify exactly one receipt/movement | Provider and SQL cases tested locally; device exercise required |
| Scale | Actual database row cap exceeded; representative 15–20-year volumes; query plans and server-side reporting strategy | Local pagination and computation tested; deployed queries/device measurements required |
| Devices | Entry-level Android, iPhone PWA, laptop; slow network; cold/warm route load; blocked chunk; reconnect | Not measured on physical devices |
| Documents | Open actual staging CSV/PDF exports and reconcile totals/dates to original receipts | Data tests only; visual client acceptance required |
| Deployment | All role domains/rewrite rules, cached PWA refresh, correct environment, no stale clients performing old writes | Not deployed |
| Backup and restore | A verified backup restored to a separate target, with row/receipt/ledger totals and files reconciled | Not performed |

Isolated PGlite executes on one embedded connection. Promise-based stale-writer tests do not establish true multi-connection lock behavior. No live backup or restore was performed, and no restore should overwrite production during testing.

## Backup and recovery drill

1. Name the release owner, recovery owner, staging project and isolated restore target. Agree acceptable data loss and recovery time before client handover.
2. Preserve a pre-migration database backup containing data and schema/policies/functions. Confirm retention and access with the project owner. Separately preserve required Auth/project configuration and Storage/Cloudinary assets; a database backup alone does not establish that those files can be restored.
3. Restore to the separate target. Verify six expected branches, staff assignments, customer ownership, appointment balances, receipt totals, invoice payment/receipt markers, stock balances, ledger requests and public assets. Use row counts and monetary/stock totals; test real sign-in and RLS separately.
4. Time the restore and write down the backup identifier, restore target, operator, start/end times, totals checked, discrepancies and recovery decisions. Never include passwords or private keys in the evidence file.
5. Rehearse a failed rollout: pause new writes, retain journal/ledger and error evidence, and fix forward or restore the verified recovery point. Do not clear payment request IDs, inventory receipt markers or audit rows to make retries succeed.
6. Coordinate frontend and database versions. An old payment/stock frontend is incompatible with the new guarded schema. Keep static assets from the previous deployment available during the agreed cache transition where hosting supports it; otherwise the route error screen allows an explicit refresh. Do not silently replay an interrupted payment after a reload.

## Maintenance after handover

Monitor failed transactions, report load time, database/storage size and restore health. Schedule dependency review, backup restore drills, access reviews and device regression tests with an accountable owner. Keep the release checks required for changes. A 15–20-year service life requires ongoing maintenance; a one-time test run cannot establish bug-free operation over that period.

## Local evidence versus handover

Final local release run on 29 October 2026: **44 checks/suites passed, zero failed**, including TypeScript, lint, fixture production build, role entry pages, bundle checks and all listed regressions. The retained report is `frontend/.release-final-check/results.json`, with individual logs alongside it. It explicitly records `productionReady: false`. Bootstrap JavaScript is 292,164 gzip bytes across 32 lazy page entries (about 65% below the measured original ~828,690-byte bootstrap); route downloads are additional. Both production-only and full dependency audits reported zero known advisories.

Local browser smoke checks used the inert fixture build on 127.0.0.1 only: public home displayed unavailable-catalog states without sample prices/cards; a former sample-product URL displayed Product Not Found; admin, manager and staff routes each displayed their appropriate sign-in screen. No credentials were entered and no booking, order or payment was submitted. The temporary browser tab and local preview server were closed afterward. These checks do not establish authenticated-role behavior or physical-device performance.

Source lint has zero errors and 71 existing warnings, primarily hook dependencies and Fast Refresh exports. Those warnings remain a maintenance backlog; do not describe the codebase as warning-free. Vite still reports large individual chunks; the enforced startup budget and separate lazy pages reduce startup transfer, but deployed route timings still need measurement.

The security review is recorded in `DEPENDENCY_SECURITY_REVIEW.md`. Actual runtime compatibility tests cover the updated Zod schemas/resolver and PDF/table generation. The large-data benchmark is a computation guard, not an end-to-end latency claim. The startup budget measures the static bootstrap import graph; visiting a route also downloads that route's lazy chunks.

This workspace's restricted tool environment could not create the updated compiler's required private user cache. The final release command was rerun with ordinary user-cache access; the compiler's cache security checks were retained. This environment detail is not a production database permission change.
