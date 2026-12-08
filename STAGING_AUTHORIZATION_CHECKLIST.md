# SALONIQ authentication and authorization checklist

The current target is the intended main Supabase project and must be treated as
non-disposable. During development verification, run login and SELECT checks only.
Do not use service-role credentials in the browser or in this checklist. Never
paste tokens into logs or commit test credentials.

## Verified development routing preflight

- Vite serves development traffic at `http://localhost:3000` and Spring Boot at
  `http://localhost:8080`.
- `VITE_API_URL=/api` selects same-origin browser requests.
- The Vite proxy preserves the `/api` prefix, so `/api/auth/me` is forwarded to
  Spring as `/api/auth/me`. `npm run test:proxy-config` protects this contract.
- `APP_CORS_ALLOWED_ORIGINS` is absent locally, so Spring uses
  `http://localhost:3000`. This is sufficient only for that exact direct browser
  origin. LAN-host development and any deployed origin require their exact origin
  to be configured explicitly.
- The frontend currently performs Supabase login and authoritative profile/link
  checks directly. It stores the access token but does not call `/api/auth/me` in
  the active UI flow.

## Fixtures

Identify existing authorized records for two shops (`A` and `B`) and these
Supabase Auth users with matching `public.profiles` UUIDs:

- active `ADMIN` (a nullable shop is allowed);
- active `MANAGER_A` with `profiles.shop_id=A` and `shops.manager_id=user UUID`;
- active `STAFF_A` with `profiles.shop_id=A` and a matching
  `staff_members(profile_user_id, shop_id)` row;
- equivalent manager/staff users for shop B;
- if already available, an inactive user, shopless manager, manager with a
  mismatched `shops.manager_id`, and staff user with a missing or cross-shop
  `staff_members` link.

Record account labels and row IDs in a secure local test manifest. Do not create or
alter fixtures during this read-only phase.

Before execution, obtain these inputs without committing them:

- confirmation that the intended main project ref is `poplkfmtyfwtabjkohnu`;
- the development backend URL configured to validate tokens from that same project;
- passwords for each fixture account above, supplied through an approved secret
  channel rather than a test file or command-line argument;
- shop A/B UUIDs and one owned row ID per tested table for each shop;
- separate future approval and genuinely disposable records before any write-policy
  test. Until then, INSERT/UPDATE/DELETE isolation remains unverified.

## Required development/test environment

Configure these values through the local environment or deployment secret manager,
never in Git:

- frontend: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and `VITE_API_URL`;
- frontend production-mode guard: `VITE_ENABLE_DEMO_AUTH=false` (or unset);
- backend database: `SUPABASE_DB_URL`, `SUPABASE_DB_USER`,
  `SUPABASE_DB_PASSWORD`, and `SUPABASE_DB_DRIVER=org.postgresql.Driver`;
- backend token validation: `SUPABASE_JWKS_URL` and `SUPABASE_JWT_ISSUER`;
- backend browser access: `APP_CORS_ALLOWED_ORIGINS` containing only the exact
  authorized frontend origin(s).

Before testing, extract the project ref from `VITE_SUPABASE_URL`,
`SUPABASE_JWKS_URL`, and `SUPABASE_JWT_ISSUER`; all three must match. The database
pooler username must also end in that project ref. Verify `VITE_API_URL` resolves
to the staging backend and that the backend CORS allowlist contains the frontend
origin. Presence of variables alone is not proof that the environment is staging.

Required accounts are separate active `ADMIN`, `MANAGER_A`, `MANAGER_B`,
`STAFF_A`, and `STAFF_B` Supabase Auth users plus the negative fixtures listed
above. Each Auth UUID must match exactly one authoritative `public.profiles` row.
Passwords must be delivered through the approved secret channel.

## Real login and backend token tests

For ADMIN, MANAGER_A, and STAFF_A:

1. Log in through the normal UI with the account's email and password.
2. Confirm Supabase Auth returns a session and the UI resolves the role from
   `public.profiles`; manager/staff relationship validation must also pass.
3. In browser developer tools, confirm API calls target the configured
   `VITE_API_URL` and send `Authorization: Bearer <Supabase access token>`.
4. Call `GET /api/auth/me`; expect 200, the fixture UUID, the authoritative role,
   and the expected shop. Do not copy the token into test output.
5. Repeat with no token, a malformed token, an expired token, and a token from a
   different Supabase project; expect 401.
6. Try a wrong password; expect login failure and no stored authenticated user.
7. Try inactive, shopless manager/staff, and mismatched relationship fixtures;
   expect rejection. ADMIN may be shopless by design.

Record one result row per role and case: timestamp, role, auth result, `/api/auth/me`
status, resolved profile UUID/role/shop (IDs may be redacted), and pass/fail. Do not
record passwords, bearer tokens, refresh tokens, or complete personally identifying
fixture data.

## Read-only RLS isolation tests

Use the public anon key plus each user's access token against Supabase REST. Test
every shop-owned table used by the CRM, including appointments, customers,
expenses, inventory, purchases, services, staff, store orders, and notifications.

For MANAGER_A and STAFF_A:

- own-shop SELECT returns only authorized rows;
- an explicit shop-B filter returns no rows (or 403, per policy);
- equivalent shop-B accounts cannot read shop-A fixtures.

Before evaluating ADMIN, obtain an explicit decision on whether ADMIN is intended
to read all shops or only an assigned shop. Capture HTTP status and row count. A
UI-hidden control is not proof of RLS enforcement.

Execute the same matrix for every shop-owned table:

| Principal | Target | Expected SELECT |
| --- | --- | --- |
| MANAGER_A | shop A | assigned-shop rows only |
| MANAGER_A | shop B | empty result or 403 |
| STAFF_A | shop A | policy-defined assigned-shop scope |
| STAFF_A | shop B | empty result or 403 |
| ADMIN | shops A/B | pending explicit business-rule confirmation |

INSERT/UPDATE/DELETE and `shop_id` reassignment tests are outside this phase. They
require separate approval and disposable records.

## Demo-auth production rejection

1. Build with production mode and `VITE_ENABLE_DEMO_AUTH=false` (or unset).
2. Run `npm run test:production-safety`.
3. Attempt all demo usernames and local manager/staff credentials; each must fail.
4. Confirm no mock token is created and no demo password/token signature is present
   in built JavaScript. Demo helpers may work only in Vite development mode with
   the explicit ignored local variables.

## Pass criteria

All positive logins, `/api/auth/me`, negative-token cases, relationship failures,
and cross-shop RLS reads/writes must behave as above. Preserve redacted evidence.
Do not mark end-to-end authentication or tenant isolation verified until every
role has been tested with real staging credentials.
