# SALONIQ production integration progress

## Multi-shop architecture audit — 2026-10-26

Verified and implemented in the working tree (not committed or pushed):

- Confirmed the intended Supabase project configuration remains `poplkfmtyfwtabjkohnu`.
- Confirmed the public-shop resolver succeeds through the live read-only REST API.
- Anonymous public reads returned 37 services for the resolved Main Branch and no cross-shop rows in that response. Public staff/products returned zero current rows; isolation was testable, content availability was not.
- Separated the public Store scope from Admin's mutable operational shop and qualified Store mutations by shop.
- Removed hardcoded Shop 1 fallbacks from the unapplied customer-sync migration.
- Updated Main Branch validation to support multiple active Admin accounts.
- Added `20261027_multi_shop_authorization.sql` for explicit profile/shop authority, parent-derived child-table RLS, and Main-Branch-only public reads. It has not been applied.
- Added a focused multi-shop architecture verifier; 10/10 checks passed.
- Frontend TypeScript/production build and selected regression suites passed.

Outstanding blockers:

- `backend/.env` currently contains an incomplete JDBC URL shape (Sydney hostname only; port, database and SSL query are absent). Spring context tests therefore could not connect. No secret was displayed and the environment file was not changed.
- Live authenticated ADMIN/MANAGER/STAFF cross-shop allow/deny tests still require authorized account sessions and known Shop A/Shop B records.
- Main Branch ID and legacy orphan/mismatch repairs require read-only privileged queries before any migration is applied.
- Public order writes are intentionally fail-closed by the hardening migration until a transactional, server-authoritative order RPC is reviewed.
- Frontend lint currently reports 15 errors and 66 warnings that pre-existed this scoped implementation.

Live database object verification subsequently established Main Branch ID `1`, one active Admin, no active Manager/Staff fixtures, zero Manager/Staff assignment mismatches, and zero orphan customer/appointment rows. `20261023`/`20261024` objects are present; `20261026`/`20261027` objects are absent. The Supabase migration ledger has no entries, so this status is based on object-level checks. A separate `20261028_transactional_public_order.sql` is prepared locally and remains unapplied.

The local `20261026_customer_registration_sync.sql` was subsequently revised after
review identified unsafe email/phone-based ownership linking. Trigger, authenticated
RPCs, and backfill now select existing rows only by exact `auth_user_id`. New rows
use the authoritative public-shop resolver and the authenticated Auth identity;
concurrent exact-auth retries reuse the unique owned row, while historical contact
collisions remain untouched for manual reconciliation. This revision has only been
statically tested and has not been executed against Supabase.

Final hardening explicitly revokes the live `anon` RPC privilege, keeps the auth
trigger function non-public, removes the frontend `9999999999` fallback, and
prevents OTP verification from reporting account readiness when the customer
profile RPC failed. Migration `20261026_customer_registration_sync.sql` was
applied to project `poplkfmtyfwtabjkohnu` and these function privileges were
verified afterward.

Updated: 2026-10-23

## Verified in this pre-deployment audit

- No migration, live DDL/DML, RLS change, credential rotation, or deployment was
  performed.
- The frontend targets Supabase project `poplkfmtyfwtabjkohnu`; required URL,
  publishable key, and API URL variables are present locally (values not recorded).
- The backend uses the Sydney session pooler on port 5432, database `postgres`, the
  project-qualified username, PostgreSQL driver, and required SSL mode. The local
  credential variables are present and `.env` is ignored.
- A Spring context run with `ddl-auto=none` authenticated to PostgreSQL, initialized
  Hibernate against PostgreSQL 17.11, and completed without schema writes.
- The live read-only audit found exactly one matching auth user and linked profile
  for the scoped account, currently `SUPER_ADMIN`, active, and linked to an existing
  shop. No other `SUPER_ADMIN` profile was found.
- `profiles_role_check` currently permits `SUPER_ADMIN`, `ADMIN`, `MANAGER`, `STAFF`,
  and `CUSTOMER`. The target conversion therefore affects exactly one row; the
  retirement migration affects zero data rows and replaces one check constraint.
- 31 live RLS policies and 5 database functions still mention `SUPER_ADMIN` together
  with `ADMIN`. They do not block conversion because the ADMIN branch remains, but
  their dead legacy branches should be removed later only through a separately
  reviewed RLS migration.
- Frontend and backend now keep `profiles.role` authoritative. MANAGER additionally
  requires a matching `shops.manager_id`; STAFF requires a matching
  `staff_members(profile_user_id, shop_id)`. Production session restoration no
  longer applies demo username/route role heuristics.
- Demo authentication remains development-only and maps owner/superadmin helpers to
  ordinary ADMIN. Production bundle scanning rejects known demo token/credential
  markers.

## Migration review and order

1. Back up/record the target UUID and current profile row, and run the read-only
   preflight queries again immediately before execution.
2. Execute `supabase_remove_superadmin_and_convert_admin.sql` by explicit approval.
   It is transactional, exact-email plus exact-auth-UUID scoped, checks one auth row
   and one linked profile, rejects unexpected roles/concurrent changes, and is
   idempotent when the target is already ADMIN.
3. Verify the committed target role, auth link, shop link, active state, and that the
   global `SUPER_ADMIN` count is zero.
4. Run real ADMIN/MANAGER/STAFF staging login and cross-shop RLS tests from
   `STAGING_AUTHORIZATION_CHECKLIST.md`.
5. Execute `supabase_retire_superadmin_role.sql` only after step 3 and separate
   approval. It locks `profiles`, requires zero legacy rows, transactionally replaces
   and validates the constraint, and is safe to rerun.
6. Update consolidated/baseline schema files so a future rebuild cannot reintroduce
   `SUPER_ADMIN`, then separately review removal of legacy RLS/function branches.
7. Configure production secrets/origins, deploy backend before frontend, run smoke
   tests, and monitor authentication failures.

Rollback before retirement: in a reviewed transaction, update only the captured
target UUID from ADMIN back to SUPER_ADMIN. Rollback after retirement must first
restore the previous role constraint, then restore only that UUID. Never use a
blanket role update. PostgreSQL transaction rollback protects both scripts before
commit; post-commit verification queries are read-only and cannot undo a commit.

## Test results

- Frontend TypeScript and production build: PASS. A 2.9 MB minified chunk warning
  remains; it is a performance concern, not a build failure.
- Production bundle safety test: PASS.
- Backend compilation and full suite: PASS, 10 tests, 0 failures/errors. This includes
  the live Spring/PostgreSQL context, missing-token/legacy-login rejection, CORS, and
  six authoritative role/shop resolver tests.
- Frontend lint: FAIL, 4 errors and 52 warnings. Conditional-hook violations are
  zero. The dynamic Supabase mock/client bridge is now fully typed. The four
  remaining errors are generic demo API fallbacks whose current implementation
  promises arbitrary `T` while returning a fixed demo response; removing them
  safely requires an explicit fallback response contract. Warnings comprise 33
  Fast Refresh export findings and 19 hook dependency findings.
- Real Supabase Auth login for ADMIN/MANAGER/STAFF: NOT RUN; no authorized staging
  credentials were available. Cross-shop write rejection is likewise not claimed.

## Production configuration status

Required and locally present: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`,
`VITE_API_URL`, `SUPABASE_DB_URL`, `SUPABASE_DB_USER`, `SUPABASE_DB_PASSWORD`, and
`SUPABASE_DB_DRIVER`.

Before deployment, explicitly set `APP_CORS_ALLOWED_ORIGINS` to the production
frontend origin. `SUPABASE_JWKS_URL` and `SUPABASE_JWT_ISSUER` are absent locally but
currently have correct project-specific defaults; set them explicitly in production
to prevent accidental project drift. Keep `VITE_ENABLE_DEMO_AUTH` false or unset.
Push variables are required only if remote web push is enabled. Mail variables are
required only if retired legacy mail endpoints are deliberately restored. A custom
`LOG_PATH` is optional. `LEGACY_JWT_SECRET` should remain absent.

## JWT rotation/deployment guidance

Active authentication uses Supabase asymmetric signing keys and JWKS, not the legacy
application secret. Deploy and verify JWKS/issuer-based backend validation before
removing any old secret. Supabase signing-key rotation should retain an overlap where
old and new public keys are available, allow at least the maximum access-token TTL,
then retire the old key after monitoring; coordinate the exact rotation in the
Supabase dashboard. Removing the unused legacy secret does not affect Supabase
sessions, but any still-deployed legacy-token consumer would reject its sessions.
Inventory those consumers first; use a dual-verification grace release if continuity
is required, otherwise schedule the cutover and communicate re-login.

## Development authorization preflight

- The frontend URL, backend issuer/JWKS defaults, project-qualified pooler user, and
  database connection all consistently target `poplkfmtyfwtabjkohnu`.
- Development origins are Vite `http://localhost:3000` and Spring Boot
  `http://localhost:8080`. The active CORS environment variable is absent, so the
  backend permits only its default `http://localhost:3000` origin.
- `VITE_API_URL=/api`, and the Vite proxy now preserves `/api` when forwarding.
  Spring exposes `/api/auth/me`; `npm run test:proxy-config` verifies this mapping.
- The active frontend login flow authenticates with Supabase and reads
  `public.profiles` directly. It treats `profiles.role` as authoritative, rejects
  inactive profiles, requires non-admin shop assignment, validates managers through
  `shops.manager_id`, and validates staff through
  `staff_members(profile_user_id, shop_id)`.
- The frontend stores the Supabase bearer token, but no active frontend caller uses
  the backend `/api/auth/me`; UI-to-backend bearer-token integration is therefore
  not yet verified.
- Production demo authentication remains disabled by the combined `DEV` and
  `VITE_ENABLE_DEMO_AUTH` check. Local development currently enables the explicit
  demo path.

## Remaining blockers

- Resolve the four remaining lint errors and 52 warnings without weakening types.
- Exercise the corrected Vite `/api` proxy with a real authorized Supabase session
  before claiming authenticated frontend/backend API connectivity.
- Identify existing authorized ADMIN, MANAGER_A/B, and STAFF_A/B accounts plus known
  shop-owned records, then complete the read-only authorization checklist. Negative
  cases can be tested only where suitable existing accounts already exist.
- Set explicit production CORS, issuer, and JWKS configuration in the deployment
  secret manager.
- Review and approve each migration separately in the order above.

## Cloudinary integration verification

- Cloudinary credentials authenticate successfully through a read-only Admin API
  request; no asset was created or deleted during verification.
- Authenticated ADMIN/MANAGER image uploads now use the Spring endpoint
  `/api/cloudinary/upload`, which validates size/type/folder, uploads through the
  server-side SDK, and returns a persistent HTTPS Cloudinary URL.
- Service, style showcase, inventory, store-product, and hero-banner upload flows
  use the backend endpoint. Existing public Cloudinary references were checked with
  read-only requests (128/128 reachable).
- Vercel hosts only the Vite frontend. Production must set `VITE_API_URL` to the
  absolute separately hosted Spring API URL unless an explicit Vercel reverse
  proxy is configured. The current `vercel.json` contains only the SPA fallback.
- Local `backend/.env` currently has an incomplete database URL and its configured
  database password was rejected when the verified Sydney session-pooler URL was
  supplied for the test process. Compilation and isolated backend tests pass, but
  the live Spring context test remains blocked until local database credentials are
  corrected. No credential was changed by this work.
- Align consolidated schema files and later remove dead legacy RLS/function role
  branches without broadening access.

## Multi-shop read-only verification (2026-10-26)

- Authenticated Supabase dashboard verified project `poplkfmtyfwtabjkohnu` and
  explicit Main Branch setting `public_catalog_shop_id = 1`.
- Live object checks show the `20261023` and `20261024` capabilities are present;
  `20261026` and `20261027` are not applied. Supabase migration history itself is
  empty, so these conclusions use object-level evidence rather than a migration ledger.
- Live data checks found one active Main Branch Admin, no Manager/Staff profiles,
  zero Manager/Staff assignment mismatches, and zero orphan customer/appointment
  rows. The intended two-Admin model is supported but is not represented by current
  fixtures.
- The live RLS inventory still permits direct anonymous appointment, customer,
  order, and order-item inserts. This is a release blocker. The reviewed
  `20261027_multi_shop_authorization.sql` explicitly removes those and other known
  permissive legacy policies; it has not been applied.
- `20261028_transactional_public_order.sql` is a separately approval-gated draft
  that calculates totals from database prices and updates inventory atomically. It
  has not been applied and is not included in the current migration approval request.
- Frontend verification: multi-shop checks 16/16 PASS, customer visibility 20/20
  PASS, TypeScript PASS, production safety PASS, and production build PASS. ESLint
  reports 15 errors and 66 warnings in files outside this audit's security changes.
- Backend compile PASS. Full backend tests could not complete because the local
  `SUPABASE_DB_URL` is malformed; the official Sydney session-pooler shape requires
  port 5432, database `postgres`, and `sslmode=require`. No environment value was
  changed. The test run was stopped after the context failure and subsequent
  Cloudinary test wait.
- Real Manager/Staff and cross-shop session tests remain blocked because no active
  Manager or Staff fixtures exist. No migration or database write was performed.
