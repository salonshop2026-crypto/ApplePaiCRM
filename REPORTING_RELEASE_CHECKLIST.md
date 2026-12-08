# Phase 4: reporting and branch customer release checklist

Status: local implementation; production rollout requires the checks below. No live customer records, catalogs, receipts, expenses or orders were changed during this work.

## Reporting definitions

- **Branch:** metrics and matching require an explicit branch ID. Missing branch ownership is excluded rather than assigned to branch 1. An administrator's explicit All Branches customer directory remains available, with separate customer profiles retained when the same phone appears in different branches.
- **New customers:** registrations whose `created_at` falls on the selected India business date. A later visit does not make an existing customer new again.
- **Repeat visit rate / retention:** returning registered customers with at least two completed visits divided by registered customers with at least one completed visit in that branch. Cancelled appointments and booking counts do not prove a visit. Dashboard figures stop at the selected date; the retention widget uses available completed history. Missing history is not replaced with the editable customer `visit_count` field.
- **Average visit interval:** actual gaps between completed visit dates. No recorded intervals shows an unavailable value, not a synthetic `365 / visitCount` estimate.
- **Collections:** confirmed appointment receipts plus paid, non-cancelled store orders. Unpaid appointments/orders and appointment completion by itself contribute no collections. Store totals are the recorded gross totals, including recorded taxes/fees.
- **Collection dates:** appointment receipt payment dates, falling back to the receipt's own entry date; store `payment_collected_at`, falling back to the existing inventory completion marker. Order creation date does not determine when a store payment appears in collections. Calendar dates remain dates, and timestamp instants use `Asia/Kolkata`.
- **Undated historical paid store orders:** excluded from collection totals until their original collection date can be established. Do not infer it from order creation. Old completion markers populated by earlier schema repair may themselves be estimates: verify those against original receipts before accepting historical daily/monthly figures.
- **Average transaction value:** total collections divided by the number of collected receipts, including store payments. Partial payments are separate receipts. This is an average receipt, not the average full appointment bill.
- **Service collections:** allocate each actual receipt across its recorded service prices, with rounding that preserves its exact total. A partial payment never adds the whole current service menu price. This is a collection allocation, not a claim that a particular service was paid first. Staff collection counts are labelled receipts.
- **Expenses:** stored operational expense amounts for their recorded dates. The daily report loads the selected day's month, not the separate monthly selector. It does not spread unrelated miscellaneous expenses across days, invent daily amounts or reprice historical material costs using today's selling price. Monthly overhead entries recorded on the first day remain on that recorded date; no accrual schedule is inferred.
- **Surplus:** collections less the recorded operational expenses shown. This is not a complete accrual profit statement. Purchase invoices are not automatically added as extra expenses, which would duplicate manually recorded material expenses. Verify that the operational expense records contain the intended costs; do not count both a purchase invoice and a second manual expense for the same cost.
- **Commission:** the staff widget no longer presents an invented fixed 20% commission. A configured, audited commission policy is required before commission amounts can be reported.

## Customer and catalog behavior

Customer snapshots replace older snapshots; deleted rows and demo/cache entries cannot reappear through merging. Branch changes clear previous customer data and stale responses are rejected. Matching and customer/staff filters use branch ownership and explicit identity or normalized contact details, never a same-name customer in another branch.

Service catalogs load actual database rows, including empty catalogs and catalogs with fewer than five services. Zero-price persisted services are preserved. Missing/offline/error states do not substitute the default menu, and the former reset action reloads saved data. The static salon menu remains a reference for intentional provisioning scripts, not a runtime fallback.

## Before deployment

1. Complete outstanding Phase 1–3 release requirements. Verify a backup and restore procedure.
2. Apply migrations in order to staging, including `20261109_reporting_collection_dates.sql` after Phase 3. It adds/preserves store collection timestamps and blocks direct browser edits of payment, completion and collection dates; the existing transactional store operation sets the timestamp.
3. Deploy the compatible frontend to staging. Verify actual role permissions and the new store column against the deployed schema. Rerunning the migration must not change an established collection date.
4. Reconcile historical store completion markers, undated payments, unreviewed appointment payments and physical inventory records using original evidence. Historical data quality is a release gate, not something a frontend test can repair.
5. Choose known examples in each of the six branches and compare dashboard, Analytics, Expenses, CSV and PDF. Include the same phone/name in two branches, a registered customer returning today, two completed visits, cancellations, partial receipts and an order created last month but collected this month.
6. Test midnight India boundaries, leap-year February, a zero-expense day, a day with miscellaneous expenses and a month with former employees or archived inventory expenses. Stored historical amounts must not change after current catalog prices change.
7. Switch branches/date ranges while loads are delayed. Confirm old responses cannot populate the new branch. Test empty catalogs, a one-service catalog, a valid zero price, database failure and reconnect. Exports must wait for the correct expense scope to load.
8. Verify exported CSV quoting, India collection dates, receipt-based averages and stored expense totals. Text beginning with a spreadsheet formula marker is neutralized in data rows. Render/inspect actual CSV and PDF exports with staging data before client acceptance.
9. Confirm true simultaneous devices and real deployed RLS; isolated test fixtures do not prove production policy or performance behavior. Remaining large-bundle/performance and project-wide lint work belongs to Phase 5.

## Local checks

From `frontend`:

- `npm run test:reporting`: calculation/export data tests and provider branch/catalog isolation tests.
- `npm run test:reporting-db`: migration reruns, historical collection evidence, timestamp immutability and transactional store completion in isolated PGlite.
- TypeScript and a Vite production bundle.

The database test uses the same isolated temporary PGlite engine as Phase 2/3 (`PAYMENT_TEST_ENGINE` can override its path). It does not use production database credentials.

## Verification record

- Reporting calculations, branch matching, date boundaries, receipt averages, expense amounts and CSV quoting/formula protection: **46 passed**.
- Customer and service provider behavior, including branch races, deletion refresh, empty/one-item/zero-price catalogs and public-to-dashboard navigation races: **14 passed**.
- Isolated PostgreSQL reporting migration, rerun, historical evidence, direct-edit rejection and repeat store completion: **11 passed**.
- Related regressions passed: new customer detection **76**, customer visibility **31**, catalog reconciliation **12**, inventory frontend **38**, appointment payment frontend **26**, store flow **46**, CRM authentication **22** plus provider checks.

The customer visibility test formerly required merging demo records; it now verifies replacing stale snapshots and rejecting old responses. The provider tests exercise those behaviors directly.
- Final TypeScript check and Vite production build: **passed** against the final Phase 4 source. Temporary build output was removed after verification.
- Targeted reporting/customer/catalog lint: **0 errors, 7 warnings** (development exports and hook dependency/counter-cleanup warnings). This does not establish a clean project-wide lint run.
- The build still warns about the large application bundle and outdated browser compatibility data; performance work remains in Phase 5.
