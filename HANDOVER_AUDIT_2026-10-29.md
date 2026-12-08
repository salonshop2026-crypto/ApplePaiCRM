# Salon handover audit — 29 October 2026

## Decision

**Not ready for unrestricted client handover.** The website is reachable, but the live database does not support the handover branch, several important tables are not publishing realtime events, the checked production API routes resolve to HTML, and some remaining workflows can report local success without confirmed persistence.

This was a read-only audit of repository architecture, critical save paths, live Supabase metadata and the visible Vercel production deployment. No application code, database structure, records, permissions or deployment settings were changed. This report is the only new local artifact. It is not an exhaustive penetration test or proof that every business workflow succeeds.

## What was actually inspected

- Local/pushed handover revision: `a53c500b3c3b47d643673069053ffe842c82ba8e`, branch `codex/client-handover-hardening`.
- Vercel team G-Spirit showed one project, `g-spirit-salon`. Its current Production deployment is Ready, from `main`, revision `340de42`, deployment `6KSf8WLXMfgyjPVi89n64Y7YzXCg`.
- That deployment's Resources page lists 83 static assets; no backend functions were shown. The repository's root/frontend Vercel configurations build Vite static output and have no backend API rewrite before the SPA fallback.
- Live Supabase project `poplkfmtyfwtabjkohnu`: public-table RLS flags, policies, function names, realtime publication membership, selected required columns, shop count and staff-table metadata were queried using SELECT only.
- Public GET requests to the website, admin, manager and staff entry routes all returned HTTP 200 HTML from Vercel with the appropriate titles.
- Live GET requests to `/api/auth/me` and `/api/cloudinary/upload` on the admin host returned HTTP 200 public-site HTML. No upload, payment or booking was submitted.
- Previous local release evidence was reviewed: TypeScript/build passed; 45 checks passed and one stale catalog test failed. That test was subsequently corrected and passed separately before push. There is no new single clean 46-check release report or verified remote CI result from this audit.

## Priority findings

| ID | Priority | Finding and evidence | Effect | Required correction |
| --- | --- | --- | --- | --- |
| A1 | Blocker | Production remains on `340de42`; hardening is on `a53c500`. | The five-phase changes are not the current production application. | Coordinate schema, frontend, API and cached-client rollout; do not describe the branch as already live. |
| A2 | Blocker | Required payment/inventory/reporting/booking fields and RPCs are absent from live metadata. | The handover branch cannot reliably load or save these workflows against this database. | Validate prerequisites and apply reviewed canonical migrations in order; reconcile historical records. |
| A3 | Blocker | Realtime publication contains only `customers`, `store_products`, `styles_showcase`. | Appointment, receipt, purchase, inventory and store-order subscriptions cannot receive their database changes through this publication. Refresh/focus fallbacks are not realtime delivery. | Add the intended tables after reviewing RLS and replica identity; prove behavior on two independent clients. |
| A4 | Blocker for API-dependent features | Vercel production shows static assets and `/api/auth/me` returns public HTML. Root configuration routes unmatched paths to the SPA. | Backend connectivity cannot be certified; same-origin API consumers receive the wrong service. | Decide the active backend, deploy/identify it, configure the real API base URL or explicit rewrite, then test JSON/error contracts and CORS/JWT. |
| A5 | High | `staffExpenseService.ts` still contains six seed expenses and merges local records into fetched database data. Empty/error database reads fall back to local expenses. | False expense figures can appear; demo cleanup is incomplete. | Remove runtime seed fallback, review cached seed IDs, and use authoritative database reads with an explicit error state. Do not delete genuine expense history blindly. |
| A6 | High | Staff expense create/update/delete save local state and launch database work without awaiting confirmation. `StaffContext.tsx` also updates state before asynchronous staff/credit writes. | A user can see success even when Supabase rejects the save; concurrent credit edits can overwrite one another. | Await verified writes; propagate errors; use transactional, repeat-safe credit operations and version/concurrency checks. |
| A7 | High | Homepage promotional/space resets delete and insert rows without inspecting each returned error, then restore in-memory `promo-*`/`space-*` defaults instead of inserted UUID rows. Active-content selectors can reintroduce defaults when all saved items are hidden. | Partial reset, inaccurate success, invalid-ID follow-up actions, and hidden content reappearing. | Use a transactional reset returning saved rows, check failures and preserve an intentionally empty/hidden state. Real salon branding is not automatically demo data. |
| A8 | High privacy review | `staff_members` has anonymous SELECT permission and a policy allowing available rows. The same table includes phone/email, credit history and Aadhaar/PAN/document columns. | Public full-row access can expose any sensitive values remaining in those columns. Private values were not read in this audit. | Restrict the public directory to explicitly approved columns; verify sensitive columns are empty/offloaded and private documents/storage remain inaccessible anonymously. |
| A9 | High security review | Anonymous appointment INSERT policy accepts nonnegative totals and available branches/staff. No appointment INSERT triggers appeared in the metadata query. Public booking RPCs exist, but a direct-write path also remains in policy metadata. | Server pricing/booking rules may be bypassed if anonymous direct table INSERT privilege is present. This was not exploited. | Verify actual grants in staging; enforce authoritative booking/pricing through the approved server path and remove unnecessary direct writes. Check public order/item paths too. |
| A10 | High data review | Live `shops` has **7 records**, whereas the expected original set was six. | Extra records may be legitimate, archived or demo; ownership is unresolved. | Owner-approved reconciliation of IDs, status, staff and customer assignments. No record was classified or deleted as demo based only on its name/count. |
| A11 | High operational risk | Free-plan dashboard reports no managed backup; owner confirmed no separate full backup/connection is currently available. | Recovery from deletion, migration error or corrupt data has not been established. | At minimum create a full pre-rollout backup and verify recovery. A complete in-app backup product can be developed separately later. |
| A12 | Medium | Remaining hooks/export lint warnings, large chunks, and no enabled Vercel Speed Insights shown on deployment. | Long-term performance and regression health are not measured by a successful build alone. | Review warnings, establish error/performance monitoring, and measure actual devices and representative data volumes. |

## Supabase objects missing or requiring rollout

Direct live metadata checks confirmed these missing objects/columns; this is a focused list, not a complete schema diff:

| Component | Confirmed missing fields/object | Existing implementation to review |
| --- | --- | --- |
| Appointment payments | `appointments.payment_status`, `paid_amount`, `payment_reconciliation_required`; function `record_appointment_payment` absent from live function inventory | `supabase/migrations/20261107_atomic_appointment_payments.sql` |
| Inventory | `inventory_items.is_archived`, `stock_version`; `inventory_in_use.closed_at`; `inventory_stock_ledger` absent from public table inventory; `inventory_operation` absent from function inventory | `20261108_transactional_inventory.sql` |
| Purchases | `purchases.is_archived`, `stock_version`, `inventory_received_at` | Phase 3 migration and historical receipt review |
| Appointment materials | `appointments.materials_revision` | Phase 3 migration; review all material-state dependencies |
| Collection-date reporting | `store_orders.payment_collected_at` | `20261109_reporting_collection_dates.sql`; historical collection dates need evidence |
| Assigned booking duration/overlap | `appointments.booked_duration_minutes`; overlap guard absent from function inventory | `20261110_assigned_booking_overlap_guard.sql` |
| Realtime | Appointments, tally, purchases, inventory and store-order tables absent from current publication | Reviewed publication migration plus role/client tests |

Do not fix these with isolated empty columns. RPCs, trigger guards, audit/operation tables, constraints, indexes, grants and historical review flags form one implementation. Existing functions such as `set_store_order_status` and `publish_store_product_from_inventory` are present, but presence does not prove they contain the new transactional definitions. Compare definitions during migration review.

The dashboard reports no recorded migrations. This does not mean no SQL was ever applied manually; the live project already contains many application objects. Inspect actual definitions before running earlier migrations or consolidated schema files. No SQL migration or seeding was executed by this audit.

## Hosting and connection map

| Connection | Result |
| --- | --- |
| Public site → Vercel static frontend | Reachable: HTTP 200, public title |
| Admin/manager/staff domain → role entry HTML | Reachable: HTTP 200, matching role titles; not proof of authenticated save behavior |
| Browser → Supabase Auth/PostgREST/RPC | This is the primary architecture in current contexts; live project reachable, schema incompatible with the handover branch |
| Supabase → frontend database-change subscriptions | Only three tables currently published; critical coverage incomplete |
| Frontend → Java API | Not established by the inspected production deployment; `/api/auth/me` returns HTML at the admin domain |
| Frontend → Cloudinary API upload | Helper expects `${apiBaseUrl}/cloudinary/upload` with a verified token; default API base is `/api`. Same-origin GET resolves to HTML. Authenticated POST/upload success remains untested, and an externally configured API URL was not independently verified |
| Supabase Storage → uploads/private documents | Permission policies and actual upload/download success were not exercised; cannot certify from configuration alone |
| Frontend → legacy Express/MySQL server | Repository contains `frontend/server.ts`, but Vite build is not evidence it is deployed as a backend |

The Spring backend uses Java 17, JDBC/JPA, configurable PostgreSQL/MySQL and port 8080. Current security config deliberately denies legacy endpoints and requires Supabase JWTs for `/api/**`. The legacy password service contains an OTP self-comparison, but the default security chain denies that route; do not re-enable it without a separate security review. The Express server is a different legacy authentication/data path. Avoid deploying either accidentally as an additional authority for the same CRM records.

## What is sound in the inspected implementation

- Public domains and role entry routing are available on Vercel with HTTPS.
- All 31 public application tables returned by the metadata inventory have RLS enabled. Correct policy behavior still needs independent role tests; enabled RLS alone is not certification.
- Live customer/profile/public-booking RPCs and branch-aware policies exist.
- The handover branch contains transactional payment/inventory implementations, scoped reads, actual receipt reporting, explicit failed-save handling in critical new services, lazy routes and automated regression checks.
- The handover branch removed major unused sample datasets and frontend demo-seeding files. This audit found remaining expense/content/legacy paths; therefore the stronger claim “all demo and fallback behavior is removed” would be inaccurate.

## Acceptance checks still needed

Before owner use, demonstrate: verified admin/manager/staff/customer identity; branch isolation under real RLS; new customer; booking/reschedule/cancellation; partial/full payment and receipt reconciliation; purchase and stock receipt; material consumption; store-order completion/cancellation; staff expense and credit save failure; actual image upload; reports matching original receipts; two-device realtime; stale/lost-response retry; and PWA cached-client replacement.

No live business records were created to perform those tests here. No real payments, purchases, stock adjustments, emails, push notifications or uploads were sent. Seven shops were counted, but historical data accuracy, duplicate customers, stock balances and owner-approved branch identity remain unverified. No private keys or customer/staff document values are included in this report.

## Recommended next work, for owner review

1. Resolve which six/seven shop records are legitimate and establish a pre-rollout recovery copy.
2. Fix the remaining expense, credit, content-reset and public-data permission findings in a review branch.
3. Establish the active API architecture and correct hosting/routing for uploads and authenticated endpoints.
4. Validate the complete canonical database changes and realtime publication in a separate environment with representative historical records.
5. Produce a fresh complete local/CI release result and run the authenticated acceptance matrix above.
6. Coordinate live schema/frontend/API rollout and PWA update, then obtain owner acceptance against actual records.

These findings remain even if development of a recurring backup-management feature is deferred. A reachable page and a green Vercel deployment do not establish correct persistence or readiness for business handover.
