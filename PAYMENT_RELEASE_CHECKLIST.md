# Appointment payment rollout — Phase 2

## Prerequisites

1. Back up the database and verify restore access.
2. Use a staging clone containing the actual production schema. The migration expects
   the existing `appointments`, `customers`, `tally_items`, `profiles`, staff/shops
   tables and the authoritative `is_admin`, `current_authorized_shop_id`,
   `current_staff_member_id`, `get_auth_user_role` helpers.
3. Apply `supabase/migrations/20261107_atomic_appointment_payments.sql` in staging.
4. Deploy the matching frontend to staging. It requires the new columns and RPCs;
   do not deploy the frontend alone against the old schema.

## Historical payment review

The migration preserves old invoices and receipts. It marks existing appointments
as requiring review because their previous payment details could exist only in a
browser cache. It never assumes completed appointments were paid and never links
receipts by name, time or phone number.

An administrator opens an appointment's details and chooses **Review historical
payment**. Select only receipts independently verified against that appointment,
or explicitly confirm the invoice is unpaid with an empty selection. A review
note is required. The operation links existing receipts without creating revenue
and records who reviewed the appointment. Managers/staff cannot perform reviews.

Do not mass-clear review flags or recreate historical receipts. Investigate
ambiguous, duplicated or overpaid historical bills separately. Linked and posted
receipts cannot be edited/deleted through ordinary client calls. Paid invoices
cannot be cancelled, reduced below the paid amount or moved between branches;
refunds require a separately audited workflow rather than overwriting receipts.

## Acceptance checks

- On two browsers, create a new invoice and collect a partial payment, then the remainder.
- Refresh both browsers and confirm the same paid amount, balance and receipts.
- Use two simultaneous sessions with the same starting balance. Only a compatible
  payment may succeed; a stale expected balance must be rejected.
- Double-click submit and retry after dropping the response after commit. Reuse
  the same request ID; there must be only one receipt for that request.
- Confirm a pending action does not erase a previous partial payment.
- Check that pending summaries and customer balances decrease after collection.
- Review a historical paid/partially paid/unpaid invoice and verify revenue does
  not increase during review.
- Confirm another branch's manager, unrelated staff, inactive users and anonymous
  callers cannot collect or review payments.
- Verify service completion alone does not mark an invoice paid.
- Verify UPI references reflect actual receipts. This feature records manually
  confirmed funds; it is not a bank gateway or payment-verification integration.
- Verify collection dates and receipts use Asia/Kolkata business dates.
- Confirm operational totals match the ledger before and after rollout. Expense,
  retention and other reporting corrections remain Phase 4 work.

## Automated checks

Frontend: `npm --prefix frontend run test:appointment-payments`.

Isolated PostgreSQL tests use the published `@electric-sql/pglite` package; they
never connect to Supabase. Install it in a temporary directory, then run
`npm --prefix frontend run test:appointment-payments-db`. The runner defaults to
`<OS temporary directory>/gspirit-payment-sql-test/node_modules/@electric-sql/pglite/dist/index.js`.
Alternatively set `PAYMENT_TEST_ENGINE` to the installed package's `dist/index.js`.
For example in PowerShell:

```powershell
npm install --prefix "$env:TEMP\gspirit-payment-sql-test" --no-save --package-lock=false --ignore-scripts @electric-sql/pglite
npm --prefix frontend run test:appointment-payments-db
```

These tests execute PostgreSQL functions/triggers, permissions, retries, stale
balances and injected transaction failures in memory. A single embedded engine
does not replace true multi-connection concurrency, RLS and browser tests against staging.

## Production rollout and recovery

Schedule a controlled cutover, pause payment entry during migration, deploy the
matching frontend and refresh installed PWAs before resuming collection. The new
database guards intentionally reject old direct-write payment clients. Verify
staging permissions/publication and production receipt reads before resuming.

If the frontend rollout fails, pause collection and correct deployment; do not
remove receipt guards or drop new payment tables/columns to re-enable old clients.
Preserve the receipts and audit records for investigation and reconciliation.
