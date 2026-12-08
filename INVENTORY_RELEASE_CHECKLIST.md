# Phase 3: inventory and purchases release checklist

The Phase 3 implementation is local. No migration, physical count, purchase, payment, transfer or store order has been submitted to production during this work.

## Behavior delivered

- A single database transaction handles each purchase, payment, receipt, stock adjustment, opened batch, transfer or appointment material correction.
- Purchase totals are calculated from validated lines on the server. Following the existing business rule, inventory is received when an invoice becomes fully paid. A partial payment does not receive stock.
- Request IDs prevent a retry from receiving or deducting stock twice. Expected versions reject stale edits. Transfers and store completion use the same branch locks as inventory operations.
- Material usage records actual quantities (up to three decimal places) and whether they came from available or opened stock. Corrections apply only the difference from the saved server record. Removing a mistaken entry restores its quantity once.
- Linked public store stock follows inventory. Publishing requires a persisted, reviewed product with whole sale quantities; browser stock values are ignored. Store-linked quantities cannot become fractional.
- Database stock movements and operation requests retain an audit trail. Paid/received invoices cannot be deleted, and received invoice quantities/costs cannot be edited. Empty, unlinked inventory can be archived.
- Managers work within their assigned branch. Transfers and historical reviews require an administrator. Staff can manage opened stock and usage for their own assigned appointments, not purchases or physical count adjustments.
- Screens wait for confirmed saves, clear old branch data when switching branches, and refresh through events, realtime, focus and periodic refresh. A failed database request does not become a browser-only successful stock change.

## Before rollout

1. Take and verify a database backup, and preserve relevant browser material records as historical evidence. Confirm restore access. Do not use demo seed scripts.
2. Apply outstanding schema migrations to staging in order, including the existing inventory/store link and store completion repair migrations, `20261107_atomic_appointment_payments.sql`, then `20261108_transactional_inventory.sql`.
3. Inspect staging schema dependencies and grants using the actual deployed schema. The new migration requires the existing inventory, opened stock, purchases, appointments, store products/orders/order lines, role helpers and stock synchronization function. It is transaction-wrapped and tested for reruns. Existing invalid balances or custom dependent views/triggers must be investigated before production migration; do not silently normalize them.
4. Coordinate frontend/PWA replacement and the migration during a controlled maintenance window. Old browser stock/purchase writes will be rejected after the new guards are installed. Reload cached clients and verify the installed frontend version before reopening stock operations.
5. Verify real administrator, manager, staff, customer and anonymous permissions in staging, including table RLS and revoked legacy transfer/store-completion function permissions. Isolated test fixtures are not a substitute for testing the deployed policies.

## Existing records need explicit review

The migration preserves original balances and flags existing inventory, purchase receipts and appointments for review. It does not infer stock movements or backfill usage from a browser cache.

1. In Inventory, an administrator counts available and opened stock for each product, in its existing inventory unit, and records evidence. Saving the baseline closes the old opened batches and retains them, creating a verified opened baseline if needed. Zero counts are valid. Do not bulk mark records reviewed.
2. In Purchases, review each historical invoice against that physical baseline. Choose **already counted** if the goods are included: no stock is added again. Choose **not counted** only after verifying they are absent: a fully paid invoice will then add its goods atomically, and a partially paid invoice will add them when paid in full. Check ambiguous names, duplicate invoices and units before receipt.
3. Open an existing appointment's material selection and verify its historical quantities and source. Historical review saves a baseline without changing physical stock. Local historical hints remain unverified until reviewed. Later corrections must reflect actual mistakes; deleting correctly consumed usage is not a physical stock return.
4. Verify at least one historical invoice in each state, and one appointment with and without old material hints. Review is deliberate and can take longer than deploying the code.

## Staging acceptance

- Create pending, partially paid and fully paid purchases. Finish a partial payment; verify the balance, payment history, receipt marker, branch stock and ledger commit together.
- Retry the same request after a deliberately lost response. Confirm one purchase/payment/receipt/movement. Edit from a stale second browser; confirm rejection and no overwrite.
- Use two genuinely separate sessions at the same time: receive purchases, open stock, complete a store order and transfer across branches. Test opposing transfers; verify no negative balances, drift or duplicate receipts.
- Open, partially return and finish batches. Consume fractional available and opened materials, change quantities, and correct an incorrect selection. Verify available plus opened quantities and ledger changes.
- Transfer multiple lines and force one line to fail; verify neither branch changes. Check matching names in different branches and ambiguous product identities.
- Publish a reviewed product and complete its order twice. Confirm one deduction and equal linked store/inventory stock. Try changing linked stock directly and using the retired RPCs; confirm rejection.
- Attempt cross-branch and inactive-user operations, staff access to another stylist's appointment, and anonymous writes. Confirm rejection at the database.
- Switch branches while loads/saves are delayed; confirm the new branch never shows the old branch's inventory or invoices. Test offline/reconnect and reload after a confirmed save.
- Verify audit rows and realtime refresh on another device, including physical stock review, purchase receipt, opened usage and store completion.

## Local verification

Run from `frontend`:

- `npm run test:inventory` (provider/service behavior, branch navigation, failed saves, stable retry IDs and captured versions).
- `npm run test:inventory-db` (actual migrations and PostgreSQL functions on isolated PGlite, including the existing store implementation, permissions, historical reviews, retries, rollback and stale writes).
- `node node_modules/typescript/bin/tsc --noEmit --incremental false`
- `node node_modules/vite/bin/vite.js build --outDir .build-inventory-check`

The SQL suite loads `@electric-sql/pglite` from the temporary engine already used for Phase 2. Set `PAYMENT_TEST_ENGINE` to a locally installed package's `dist/index.js` when that location differs. It never reads the production connection string. PGlite executes requests on one embedded connection: its stale-writer tests do not prove multi-connection lock behavior, which must be checked in staging.

## Recovery

If verification fails, keep stock operations paused and retain backups, ledger and request journal. Fix forward or restore the verified snapshot under a planned recovery procedure. Do not revert to an old stock-writing frontend against the guarded schema, delete journals, clear receipt markers or rerun historical receipts as a shortcut. Existing Phase 1/2 release gates still apply.

## Verification results (local)

- Inventory SQL suite: **87 passed**.
- Inventory provider/service suite: **38 passed**.
- Appointment payment frontend suite: **26 passed**.
- CRM authentication security: **22 passed**, plus provider login checks.
- Download revenue: **16 passed**; store order flow: **46 passed**; manager booking: **7 passed**; password recovery: **24 passed**.
- Targeted inventory/UI lint: **0 errors**, 4 warnings concerning effect counter cleanup and development refresh exports.
- The modified StoreContext retains **7 pre-existing lint errors** and 2 warnings; the unchanged HEAD version was linted separately and has the same counts. These are not evidence of a clean project-wide lint run.
- Vite reports an existing large application bundle and outdated browser compatibility data. Bundle splitting, measured device performance and broader lint cleanup remain Phase 5 work.

Successful local checks do not replace the staging acceptance steps above.
- Final TypeScript check: **passed** (`tsc --noEmit --incremental false`).
- Final Vite production bundle: **passed** against the final Phase 3 source. Temporary build output was removed after verification.
