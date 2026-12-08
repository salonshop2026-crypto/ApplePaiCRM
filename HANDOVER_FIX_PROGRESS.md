# Handover audit remediation

## First batch: staff expense persistence (local implementation)

Addresses audit A5 and the staff-expense portion of A6:

- Removed six sample expense records and automatic reseeding.
- Removed fallback/merging of browser-only expense records into database reports. Existing old browser storage is preserved for historical review, not silently deleted or uploaded.
- Reads require Supabase, use explicit branch/staff IDs and optional month bounds, fetch complete paginated results, and surface database errors. An empty saved history remains empty.
- Create, edit and delete await the database response and request the saved row/ID. Rejected or missing records do not emit a successful-save event.
- Updates/deletes include branch predicates. Branch ownership cannot be changed by an expense edit.
- Expense screens show load errors, clear stale results and guard late responses/unmounts with request identities. Callers pass the displayed branch explicitly for edit/delete.
- Validate saved staff IDs, amount precision and real calendar dates. Notifications run only after persistence confirmation.
- Add database realtime subscription support for staff expenses. Live publication membership is still a separate rollout requirement.

Verification: targeted service tests cover empty results, branch predicates, rejected reads/writes, no false success events, a delayed write, confirmed results, invalid dates/amounts and missing configuration. No real expense was created, edited or deleted by these tests. Targeted lint has zero errors; existing hook warnings remain. TypeScript verification is recorded in the task response when complete.

## Second batch: staff saves and credit transactions (local implementation)

- Staff create/update/delete now await a returned saved row/ID before changing displayed records. Database rejection is propagated to callers, which keep forms open and display an error.
- Explicit branch predicates, complete paginated reads, stale-load protection and staff realtime subscriptions replace retained cross-branch state. Publication membership still needs separate deployment.
- Remove fabricated password generation and local storage of employee records/passwords. Schedule explains that a staff record does not create a verified login account. Password changes use the account-authentication path only.
- Generic profile updates cannot write credit balances/history. A local migration, `20261111_atomic_staff_credit.sql`, adds revisioned staff credit operations, immutable client-inaccessible request records, permission checks and direct financial-field guards.
- Staff with a credit balance or history cannot be deleted through the prepared database guard; deactivate/archive their availability instead so financial evidence is retained.
- Credit grants, repayments and waivers update balance, history, revision and audit request in one database transaction. Overpayments, stale revisions, reused request IDs with different payloads, unauthorized actors and manager waivers are rejected. Historical balances are not automatically reconstructed.
- Requests retain their original ID, details and expected revision in tab session storage until acknowledged. Reload/retry uses the same ID; concurrent duplicate submissions share one pending operation. Do not clear browser session data to recover an uncertain financial outcome: inspect/retry the original request first.
- Successful retries return the current staff row, avoiding display rollback if later operations already occurred. The recorded actor is the authenticated database identity, not a client-supplied label.
- Credit forms and staff forms await the result; success appears afterward. The monthly payout screen awaits credit deduction before generating its summary. This is **not** a durable monthly payroll/payout ledger and does not establish that a salary was paid.

Verification: isolated SQL tests and frontend mocked persistence/reload/retry tests were added to the release runner. Real independent-connection contention, actual-role RLS and deployment acceptance remain staging work. The migration has **not** been applied live; this frontend must not be deployed independently of its required schema.

Final local verification for this batch: **49 release checks/suites passed, zero failed**, including TypeScript, source lint, production fixture build, bundle checks and regressions. The credit-specific suites contain 29 isolated SQL checks and 14 mocked frontend persistence checks. Logs are retained under `frontend/.release-final-check/`. Lint warnings and large-chunk warnings remain; this result does not certify the live environment.

## Third batch: homepage, staff privacy, realtime and API (local implementation)

- Homepage reset/reorder operations now use one database transaction and return saved UUIDs. Rejected operations retain the previous display; empty published collections remain empty. Hero saves wait for returned saved records. The legacy portal entry redirects to the current homepage.
- Prepared `20261112_homepage_privacy_realtime.sql`: admin-only homepage operations, private staff SELECT restrictions, a trigger-maintained public staff directory with a field whitelist, removal of anonymous direct inserts after checking booking/order/profile RPC prerequisites, and 21 RLS-enabled tables in the realtime publication.
- Public staff/catalog reads use the safe directory/count RPCs. Staff can also load their own private record; admins and assigned managers use scoped private reads. Availability resyncs on reconnect/focus and every 30 seconds while visible.
- Homepage, hero, notifications, services and attendance now refresh after relevant database changes. The shared refresh helper coalesces bursts and avoids overlapping reloads; reconnect/focus resync is included.
- Added native Vercel functions for authenticated account verification and admin/manager Cloudinary uploads, matching local development handlers, API JSON error responses, server-only image credentials, role/origin checks, upload validation, and routing that excludes `/api` from the HTML fallback. Both possible project roots have function entry points. API types are checked during normal builds and release checks.
- Added regression tests for homepage UUID persistence and failed resets, API authorization/upload/body handling, isolated homepage/privacy SQL and serialized realtime refresh. These use fixtures and mocked external providers.
- Read-only live branch reconciliation found **six active shops plus one inactive `Archived Demo Shop`**, with zero staff/customers/appointments on that archived record. Active branch selectors already filter inactive shops. No branch was deleted; other historical references were not exhaustively assessed.

Deployment instructions and real-environment acceptance checks: `VERCEL_API_ROLLOUT.md`. No migration or production deployment has been performed for these batches. Vercel server environment configuration, real authenticated uploads, streaming behavior and live policy compatibility still require acceptance checks.

Final local verification for the combined changes: **54 release checks/suites passed, zero failed**, including application/API types, production fixture build, lint, bundle safety/budget and all registered regression suites. The new suites include 22 isolated SQL checks, 20 mocked API checks and 15 homepage-reset persistence checks, plus realtime refresh lifecycle checks. Logs/results are under `frontend/.release-final-check/`. There are 73 lint warnings and the build still reports a large chunk warning. No live records, uploads or accounts were mutated by these tests.

## Outstanding audit work

The code and prepared migrations address the listed persistence, homepage, privacy, API and realtime defects locally. Live database prerequisites/publication/security changes, Vercel deployment/configuration, recovery readiness and full role-based end-to-end acceptance remain open. The seventh shop is an inactive archive rather than an extra active branch. A1–A12 are not all resolved in production by these batches.

No new migration, live record change, production deployment or push is performed by this batch. The existing handover audit remains the reference for the remaining work; local fixes are not production sign-off.
