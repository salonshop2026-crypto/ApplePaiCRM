# Localhost database errors — 29 October 2026

The supplied log confirms that localhost is connected to the live client database, whose structure does not yet match the updated local frontend. No live database changes were made during this investigation.

| Observed error | Diagnosis | Required next step |
| --- | --- | --- |
| `appointments.payment_status does not exist` | Phase 2 payment fields are absent | Validate outstanding canonical migrations in staging, including `20261107_atomic_appointment_payments.sql` |
| `inventory_items.is_archived` / `purchases.is_archived` absent, `inventory_stock_ledger` not found, opened-stock query rejected | Phase 3 inventory structure is absent or incomplete | Validate prerequisite migrations and `20261108_transactional_inventory.sql` in staging |
| Other new appointment fields | The same request also selects Phase 3 materials and Phase 5 booked duration | Check Phase 3 and `20261110_assigned_booking_overlap_guard.sql`; fixing just the first missing column is insufficient |
| Notification filter sends `user_id.eq.1` | Numeric legacy admin marker used where a UUID is required | Fixed locally: use the verified authentication identity UUID; guest/local notifications do not send fabricated UUIDs |
| Banner PATCH uses `promo-team` as UUID; uncaught toggle rejection | Preview/cache defaults treated as persisted database rows | Fixed locally: configured banner/space lists load saved records; reject preview IDs before requests and show toggle failures in the UI |
| React DevTools message / `enable_copy.js` messages | Development guidance and a browser extension, respectively | These are not the missing-schema errors |

## Read-only inspection

`supabase/diagnostics/phase-readiness.sql` checks the presence and types of required fields without reading customer records or modifying any table. It is a focused inspection, not a full migration-history, permission or trigger audit. The supplied log proves the first missing fields; the SQL check has not been executed against the live project here.

## Safe rollout order

1. Preserve and verify the live backup and create a separate staging/restore target. Keep normal live users on the compatible deployed frontend; avoid payment, stock or purchase actions through the incompatible local build connected to live.
2. Inspect the actual migration history and all prerequisite objects. Do not substitute demo seeds, consolidated resets or a few ad hoc `ADD COLUMN` statements for the canonical migrations and their transaction guards.
3. Apply outstanding migrations in order to staging, including Phase 2 payments, Phase 3 inventory, Phase 4 collection dates and Phase 5 booking overlaps. Review historical balances, receipts, stock and durations using original evidence.
4. Run the payment, inventory, reporting, authorization, concurrent-session and restore checklists against staging. Record results before scheduling a coordinated live frontend/database rollout.
5. Apply to live only with the agreed backup, maintenance and recovery plan. This report and local tests do not authorize or establish a successful production migration.

Local verification for the ID fixes: 11 persisted-content checks, 22 authentication security checks plus provider checks, and homepage-content regressions passed. No live sign-in, notification write, banner edit or database migration was performed by these tests.
