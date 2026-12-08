# Release hardening phases

## Phase 1 — Authentication security

Implemented locally:
- Remove embedded privileged login credentials, alias conversion and demo shortcuts.
- Resolve CRM identity through Supabase identity verification and active database profiles.
- Recheck manager/staff branch assignments on restoration and periodic revalidation.
- Reject cached-role and editable-metadata privilege escalation for uploads.
- Require the current password when changing a CRM password.
- Use registered-email login and test rejection and logout-race scenarios.

Release gates still required:
- Account owner rotates the previously exposed administrator password and revokes existing sessions.
- Verify actual admin, manager and staff sign-in, recovery, role changes and deactivation in staging.
- Verify database and Storage permissions independently; frontend checks do not replace RLS.
- Restrict anonymous operational staff access to an intentional public directory view.

## Phase 2 — Payments
Implemented locally:
- Transactional appointment receipts and balances linked by appointment and branch IDs.
- Stable request IDs, expected-balance checks, overpayment rejection and immutable posted receipts.
- Remove date/time-only matching, completion-as-payment inference and browser-only payment restoration.
- Explicit partial-payment entry and manual UPI receipt recording without simulated transaction references.
- Administrator review of historical receipts, with an audit note and no invented revenue.
- Recalculate customer outstanding balances only when historical appointments have all been reviewed.
- Isolated PostgreSQL transaction/permission/rollback tests and frontend payment tests.

Release gates still required:
- Apply `supabase/migrations/20261107_atomic_appointment_payments.sql` to staging before deploying this frontend.
- Follow `PAYMENT_RELEASE_CHECKLIST.md`, review historical records and test real-role access against the deployed schema.
- Exercise true simultaneous connections and lost-response retries in staging.
- Coordinate the database migration and frontend/PWA rollout; old payment clients must not keep operating.
- No live database migration or production payment was performed during implementation.

## Phase 3 — Inventory and purchases

Status: local implementation and verification complete; production rollout remains gated below.

Implemented locally:
- Transactional purchases, payments and stock receipts, with server-calculated totals and one receipt on full payment.
- Branch locks, repeat-safe request IDs, stale-version checks and durable stock/operation audit history.
- Actual material quantities and available/opened stock sources; delta-only corrections prevent double restoration.
- Atomic opened stock operations and administrator branch transfers.
- Verified inventory publishing and linked store stock synchronization under the shared transaction lock.
- Explicit administrator review of historical physical stock, purchase receipt state and appointment usage.
- Awaited frontend saves, branch-switch isolation and regression tests for failure/retry behavior.
- Final verification: 87 isolated database checks, 38 frontend checks, TypeScript and Vite production build passed. Related payment/auth/revenue/store/booking/recovery regressions passed.

Release gates still required:
- Follow INVENTORY_RELEASE_CHECKLIST.md and apply the Phase 3 migration to staging before deploying this frontend.
- Review existing physical balances, invoice receipt state and historical material entries using original records.
- Exercise true multi-connection concurrency, lost-response retries, real-role RLS and cached-client replacement in staging.
- No production migration, stock movement, purchase or deployment was performed during implementation.

## Phase 4 — Reporting and customer isolation

Status: local implementation and verification complete; production rollout remains gated below.

Implemented locally:
- Explicit branch identity for customer matching, snapshots and staff/customer filters; no retained demo/deleted customers.
- New registrations, completed-visit repeat rates and actual visit intervals replace misleading last-visit and synthetic figures.
- Shared India collection dates and paid-receipt reporting across dashboard, Analytics, Expenses and downloads.
- Store collection timestamp migration and direct-edit guards; historical unknown dates remain explicit review work.
- Receipt-based averages and partial-payment service allocations using recorded snapshots.
- Correct daily expense month, recorded amounts/dates and historical material costs; incomplete expense exports are blocked.
- Actual small/empty/zero-price branch service catalogs replace runtime default substitution.
- Remove the unsupported fixed staff commission and quote/neutralize user data in CSV rows.
- Verification: 46 reporting/customer checks, 14 provider isolation checks and 11 isolated SQL checks passed; final TypeScript, production build and related regressions passed.

Release gates:
- Follow REPORTING_RELEASE_CHECKLIST.md; apply the new migration and verify real branch/role data in staging.
- Reconcile original historical collection evidence, expense records and customer visit history.
- Inspect actual CSV/PDF outputs and exercise simultaneous devices, RLS and cached-client rollout.
- No live migration, data rewrite, push or deployment was performed during implementation.

## Phase 5 — Release and operations

Status: local implementation completed; verification evidence is recorded in PHASE5_RELEASE_RUNBOOK.md. Production acceptance remains gated.

Implemented locally:
- Automated offline release runner and GitHub workflow with types, source lint, role builds, bundle safety/size checks and regression suites; explicit fixture-only output.
- Route code splitting and recoverable page-load error screen; significantly smaller startup JavaScript.
- Complete paginated history reads, stable ordering and incomplete-page detection; optional browser cache errors do not invalidate confirmed saves.
- Indexed customer reporting and large-history computation benchmark.
- Assigned staff overlap protection and saved booking-duration migration, including branch moves, cancellation, adjacency and overnight cases.
- Configuration/upload failures return errors; sample public catalog fallbacks removed, including details and favourites.
- Dependency upgrades with runtime password/PDF compatibility tests; full dependency audit reports zero known advisories at verification time.
- Correct development/release instructions and staging, migration, backup/restore and rollback runbook.

Release gates still required:
- Follow PHASE5_RELEASE_RUNBOOK.md and all earlier checklists using the intended staging database and real roles.
- Test true independent-connection concurrency and lost-response retries; the isolated SQL engine uses one embedded connection.
- Measure real devices, slow networks, deployed database queries, installed PWA upgrades and actual exported documents.
- Restore a verified backup to a separate target and reconcile branch, financial, stock and asset records.
- No live migration, data rewrite, push or deployment was performed.

Do not consider a phase production-complete until its release gates are verified.
