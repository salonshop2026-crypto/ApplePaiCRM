# SALONIQ multi-shop architecture audit

## Authoritative relationships

- `app_settings.public_catalog_shop_id` is the permanent Main Branch/public-site association. It is resolved only through `resolve_public_catalog_shop_id()` and is independent of dashboard selection.
- `profiles` is the authority for an authenticated internal user's role, active state, and assigned shop. `SUPER_ADMIN` is normalized to `ADMIN` by the application while legacy data is retired.
- `shops.manager_id` must match a Manager's Auth/profile UUID and `profiles.shop_id`.
- `staff_members.profile_user_id` must match a Staff Auth/profile UUID and the same `shop_id`.
- Admin dashboard selection is an operational UI context only. It is not a role or public-shop authority.
- Customer Auth identity is linked by `customers.auth_user_id`; public registrations are attached only to the resolved Main Branch.

## Confirmed gaps and fixes

1. Customer synchronization silently fell back to Shop 1 when Main Branch resolution failed. The unapplied migration now fails closed and no longer creates fake-phone customer rows. It was further revised to reuse records only on an exact `auth_user_id` match; unlinked historical email/phone matches are preserved for manual reconciliation and are never claimed automatically.
2. Main Branch validation required exactly one Admin, conflicting with the required two-Admin model. It now requires at least one active Admin on the configured shop.
3. The public Store used the mutable dashboard shop. `StoreContext` now resolves the permanent public shop on public routes, follows Admin/Manager operational selection only on internal routes, and prevents public product/order management calls.
4. Public saved styles supplied hardcoded Shop 1. They now use the resolved public shop.
5. Legacy RLS included broad child-table `using (true)` policies and globally public shops/products/staff. The new additive migration replaces these with parent/shop-derived policies and Main-Branch-only public reads.
6. Direct anonymous customer/order/appointment inserts could accept caller-controlled shop IDs. The hardening migration removes them; public appointment creation remains through the validated RPC. A separate, approval-gated transactional public-order RPC is prepared in `20261028_transactional_public_order.sql` but is not deployed.

## Live read-only findings (2026-10-26)

- Target project was visually verified in the authenticated dashboard as `G-Spirit_CRM` / `poplkfmtyfwtabjkohnu`.
- `app_settings.public_catalog_shop_id` is `1`; this is evidence from the explicit setting, not an inferred default.
- Objects corresponding to `20261023` and `20261024` are present.
- `handle_customer_auth_sync`, its trigger, and the `20261027` scope helper are absent; therefore `20261026` and `20261027` are pending.
- Supabase's migration-history page contains no tracked migrations, indicating earlier SQL was applied outside the CLI migration ledger. Object-level checks are the reliable evidence.
- One active Admin exists on the Main Branch; no active Manager or Staff profiles exist. The two-Admin architecture is supported by the pending SQL but cannot be live-tested with current fixtures.
- Manager/Staff assignment mismatches, orphan customers, and orphan appointments all counted zero in the current data.
- Current policy inventory still includes anonymous direct inserts for appointments, customers, orders, and order items. These remain a release blocker until the reviewed hardening migration is applied.

## Required migration order

1. `20261023_public_catalog_shop_and_service_pricing.sql`
2. Manually set and verify the single `app_settings.public_catalog_shop_id` value if it is null or ambiguous.
3. `20261024_customer_auth_profiles.sql`
4. `20261026_customer_registration_sync.sql`
5. `20261027_multi_shop_authorization.sql`
6. Separately approve `20261028_transactional_public_order.sql` only after its RPC tests are accepted. Until then, public order writes remain disabled by the frontend/RLS combination.

No migration was applied by this audit. Before applying, take a backup and run the read-only orphan/assignment checks in `STAGING_AUTHORIZATION_CHECKLIST.md`. The new RLS migration intentionally disables direct public order creation until a reviewed transactional order RPC exists.

`20261026` concurrency is guarded by the existing partial unique index on
`customers(auth_user_id)`. An exact-auth retry reuses the owned row. A collision
with an unlinked historical record (including the existing shop/phone uniqueness
constraint) fails closed or is skipped by the backfill, leaving that record and its
appointments/orders untouched for manual reconciliation. These are static migration
properties only; the revised migration remains unapplied.

The final pre-execution review found an explicit live `anon` EXECUTE grant on the
existing customer-profile RPC. Migration `20261026_customer_registration_sync.sql`
was subsequently applied to project `poplkfmtyfwtabjkohnu`: it revokes `anon`
from both customer RPCs and removes direct `anon`/`authenticated` execution from
the trigger function. The resulting privileges were verified. The frontend no
longer substitutes a fake phone and reports OTP completion only after a real
customer profile is returned.

## Remaining data decisions

- Confirm the actual Main Branch ID; never infer it from `min(id)`, Shop 1, or Admin UI state.
- Confirm both Admin profiles are active and associated with the Main Branch when they need Main Branch operational duties.
- Link each Admin that performs staff work to one `staff_members` row through `profile_user_id`; do not create a second Auth identity.
- Resolve orphaned or mismatched Manager/Staff relationships individually. Do not bulk-assign them.
- Confirm the exact Staff CRUD permissions per module before narrowing same-shop Staff access beyond shop isolation.
