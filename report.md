# G-Spirit Salon: data and image audit

## Phase 1 media storage follow-up (6 November 2026)

The Google Drive backup option and its local UI, API, configuration, and unapplied migration were removed at the owner's request. There is no automatic year-end deletion. Phase 1 focuses on keeping image and large-file bytes out of Supabase while saving Cloudinary URLs in the database. The remaining handover phases are unchanged.

A local source check found no Supabase Storage media write or inline Base64 image creation in 300 application source files, including the hosted API entrypoints and backend Java code. The local release gate passed **57 checks with 0 failures** using fixture credentials; it does not certify production. A read-only public audit still found **8 Supabase Storage style references** (four distinct public objects, 2,385,544 bytes by HTTP headers) and **2 Unsplash references** among 140 image references; the prepared image migration remains unapplied. The 93 distinct Cloudinary URLs in the sample were reachable. Private rows and the complete Storage inventory were not inspected. `supabase/queries/read_only_capacity_and_media.sql` is ready for an authenticated capacity and upload-policy review. This is not a live URLs-only certification.

The Supabase dashboard did not finish loading during this follow-up, so database size and Storage bucket policies could not be inspected. The parallel `salon_v2` tables and full-row `legacy_change_queue` may increase database use even with URL-only images. A one-year capacity estimate requires the authenticated size inventory and observed monthly growth; no annual data deletion is configured.

`20261129_block_client_storage_uploads.sql` is prepared but not applied. It adds restrictive policies that reject new Supabase Storage inserts and overwrites from anonymous or signed-in browser roles while leaving existing objects available for migration. An isolated database test confirmed uploads are rejected while reads and cleanup remain possible. Apply it after the Cloudinary upload API works in production, then verify the policy inventory and a controlled rejected Storage upload. Server administration keys can bypass row security and must remain restricted.

## Remediation status (6 November 2026)

The code fixes from this audit are in the local workspace and have **not** been deployed. The live client database has not been changed. This section records what was addressed and what still needs production verification; the original audit below remains the baseline.

| Audit finding | Local remediation | Live status |
| --- | --- | --- |
| API functions fail to load | API entry points and shared server imports use explicit `.js` module paths. Emitted Node module loading and hosted API mock checks pass. | Requires Vercel deployment and a signed-out JSON 401 check, then authenticated API and upload checks. |
| Missing homepage image URL table | `20261128_restore_public_site_assets.sql` restores `public.site_image_assets`, preserves existing rows, and seeds known Cloudinary URL records in the legacy and parallel site asset tables. Hardcoded fallback URLs are removed from the frontend. | Migration has not been applied; these images may be absent until it is. |
| Supabase Storage and stock style URLs | The same migration maps four legacy video thumbnails to their existing Cloudinary URLs in `salon_v2`, and changes the stock HydraFacial before/after example to its saved Cloudinary single image. | Migration and visual readback pending. Existing Storage objects have not been deleted. |
| Customer writes can falsely appear successful | Create, edit, delete and pending balance changes await Supabase confirmation before updating local state. A focused test verifies that a rejected create leaves the list unchanged. | Authenticated branch-specific create, refresh, edit and delete tests pending. |
| Missing local avatar image | Broken booking fallback path removed. | Visual check pending. |
| Cloudinary structured site asset path | `site_assets/image` added to the server path allowlist and its verification. | Real authorized upload and saved URL readback pending. |

The local release gate now passes **57 checks with 0 failures**, including type checks, lint, build, API module tests and a rejected customer save test. The gate builds with fixture credentials and explicitly reports `productionReady: false`. **Do not hand over yet:** apply and verify the migration, deploy the code, test each role against the live services with a controlled record plan, and reconcile financial totals. Keep `salon_v2` in shadow mode until its adapter coverage and cutover checks are complete. The local release suite alone cannot establish production readiness.

The in-app browser reported that local browser control is disabled in Work settings during this follow-up, so no new authenticated live check was possible. No live database migration, Storage deletion, Cloudinary upload, Vercel deployment or Git push was performed in this remediation pass.

**Audit date:** 6 November 2026 (IST)
**Code and production deployment:** `main` at `5acda21`
**Method:** local release suite and source review; read-only requests to production Vercel, Supabase and Cloudinary; live public homepage inspection. No client records, accounts, images or settings were changed.

## Decision

**The requested end-to-end flow is not working reliably in production.** Public pages can read many saved Cloudinary URLs and display their images. However, the deployed API functions currently fail before handling requests. New uploads and CRM account operations that use those functions cannot be confirmed and are expected to fail. Some existing image references still point to Supabase Storage or Unsplash, and a site-image table requested by the frontend is unavailable. Authenticated writes for appointments, payments, customers and staff were not exercised on the live client database.

| Area | Result | Evidence |
| --- | --- | --- |
| Production code | **Pass** | Vercel reports a ready deployment from `main` commit `5acda21`. |
| Public Cloudinary delivery | **Partial pass** | 93 of 93 unique Cloudinary URLs found in readable public content returned successful `HEAD` responses. The live homepage rendered sampled hero, service, product, director and space images from Cloudinary URLs with `f_auto,q_auto` transformations. This is an image delivery check, not an upload test. |
| Every image URL stored in Supabase | **Fail** | Readable image columns contain 130 Cloudinary references and 10 other references: 8 Supabase Storage style references and 2 Unsplash references across the legacy and `salon_v2` schemas. No Base64 value appeared in these readable rows. Private/authenticated rows were not scanned. |
| No image files in frontend | **Pass within agreed exception** | `frontend/public` contains only PWA icons. A booking error handler still points to missing `/default-avatar.png`, and `useSiteImages.ts` contains three hardcoded Cloudinary fallback URLs. |
| Homepage image URL table | **Fail** | The live frontend queries `public.site_image_assets`, but the production REST endpoint returned 404. `salon_v2.site_assets` is readable and contains zero rows. The three fallback URLs can mask the missing legacy table. |
| New Cloudinary uploads | **Fail in production** | Unauthenticated `GET /api/auth/me` and `GET /api/cloudinary/upload` on the public and admin domains returned HTTP 500 `FUNCTION_INVOCATION_FAILED`. Vercel runtime logs identify `ERR_MODULE_NOT_FOUND` for `server-api/handler` imported by `api/auth/me.js` and `api/cloudinary/upload.js`. The same shared handler serves account routes. No upload was attempted against live client data. |
| Parallel `salon_v2` schema | **Partial pass** | Its public API responds. The public count comparison passed for eight mapped tables: 6 branches, 37 services, 3 hero banners, 3 promotions, 4 spaces, 1 director, 9 styles and 4 store products. Of 49 declared tables, 14 were anonymously readable and 35 returned permission denied, including appointments, customers and staff. Those denied responses show access restrictions; they do not verify private table data. |
| `salon_v2` application cutover | **Not active** | `isSalonV2ApplicationAdapterReady` is hardcoded `false`; production code continues to use legacy tables for many write flows. The new schema is a parallel copy/shadow path, not proof of a completed cutover. |
| Local release gate | **Fail** | `npm run release:check`: 41 passed, 13 failed. Type checks, build, role HTML, bundle safety and bundle budget passed. Lint failed with 1 error and 72 warnings; 12 other verification scripts failed. |

## Image path findings

The normal upload client compresses accepted JPEG, PNG and WebP files, sends them to `/api/cloudinary/upload`, validates a returned `res.cloudinary.com` HTTPS URL, then callers save the URL to Supabase. The server validates the file and forwards it to Cloudinary. This design is present in code and its isolated checks pass. The production API import failure blocks this flow before Cloudinary receives a request. The new structured folder path is additionally guarded by `CLOUDINARY_STRUCTURED_UPLOADS_ENABLED`, whose example configuration is `false`; no live structured upload was verified.

The read-only image audit covered public homepage, styles, services and store records in both schemas. It found no Base64 value in those readable image columns and confirmed all 93 distinct Cloudinary URLs were reachable. It did **not** inspect private profile or document rows or the contents of Supabase Storage buckets, so it cannot certify that Supabase stores URLs only across the whole project. One `salon_v2` style image still uses Unsplash. Four legacy style entries have both before and after URLs pointing to Supabase Storage (8 references). The Cloudinary console media library showed a temporary “Page Unavailable” error during the audit; delivery was verified directly from the saved URLs.

The live homepage sampled image elements loaded from Cloudinary, but some offscreen/lazy elements had not loaded at the moment of inspection. Source code still contains three fixed Cloudinary fallbacks in `frontend/src/hooks/useSiteImages.ts` and a missing local avatar fallback in `frontend/src/pages/Booking.tsx`. The PWA icons remain locally as requested.

## Data path findings

| Data | Code or test evidence | Production conclusion |
| --- | --- | --- |
| Appointments and history | Legacy `appointments` reads are branch scoped and the create/update paths await Supabase confirmation before updating local state. Appointment payment and reporting checks passed. | **Unverified end to end.** No authenticated live create, update, payment or history round trip was run. |
| Revenue and profit | Reporting and download revenue verification passed locally. | **Unverified against live transactions.** No independent reconciliation of paid appointments, orders, expenses and branch totals was possible through anonymous access. |
| Customers | Legacy reads are branch scoped. `addCustomer`, `updateCustomer`, `deleteCustomer` and pending balance updates change React/local cache first and issue Supabase writes asynchronously. Failures are logged but not rolled back. | **Risk of false success/data loss.** A failed live write can leave the UI showing data that was never saved. |
| Staff, managers and admins | Local CRM auth, staff persistence and provisioning checks passed. Manager and staff account actions use shared server API routes. | **Not verified live.** The shared Vercel handler import failure blocks account API routes. |
| Passwords | Source uses Supabase Auth administrative functions for credentials; no plaintext password column is required by the new schema. | **Not verified live.** Existing sign-in, reset and new account paths need authenticated role tests after the API is fixed. The local password recovery verifier failed. |
| Purchases, inventory and expenses | Local inventory transaction, purchase, staff expense and reporting checks passed. | **Unverified live** for save, refresh, branch isolation and financial totals. |
| `salon_v2` private records | Anonymous requests to `salon_v2.appointments`, `customers` and `staff_members` returned permission denied. | **Appropriate public restriction observed.** Table existence and authenticated write behavior still need role-specific checks. |

## Release suite failures

The suite’s output is saved in `frontend/.release-check/results.json` and individual `.log` files. Lint’s blocking error is an explicit `any` in `frontend/src/services/salonV2ShadowReadService.ts:30`. The other failed checks were mobile admin header, mobile booking buttons, mobile staff modal, password recovery, persisted content IDs, public booking flow, public catalog failure handling, PWA configuration, release failure safety, saved salon data, store order flow and homepage reset persistence. Some failures are source-pattern or test-harness mismatches after recent refactors (for example unresolved alias imports in VM-based tests and an outdated PWA cache-name assertion); they still leave the release gate red. The public booking and store order assertions require focused behavioral review before dismissal.

## Required work before handover

1. **Repair the Vercel server API module loading and redeploy.** The runtime log points to extensionless imports of `server-api/handler` from generated JavaScript entry points. Retest `/api/auth/me` for an expected JSON 401 when signed out, then test signed-in API access and an authorized upload. A ready Vercel deployment status alone does not cover runtime function loading.
2. **Migrate the remaining 8 legacy Supabase Storage style references and the Unsplash style reference to Cloudinary.** Update the corresponding saved URLs in both active and shadow schemas after confirming each asset. Clear old Storage objects only after the Cloudinary replacements load correctly and no database row still references the old objects.
3. **Restore or replace `public.site_image_assets`.** Confirm which schema the live frontend should read, populate the site assets there, and remove reliance on hardcoded image fallbacks. Replace the missing `/default-avatar.png` fallback with a valid URL or non-image placeholder.
4. **Make customer writes await database success.** Return errors to the UI and roll back optimistic state on failure. Validate with an authenticated branch-specific create, refresh, edit and delete round trip.
5. **Run role-specific live checks after the API repair:** admin, manager, staff and customer sign-in; password reset; image upload and saved URL readback for each image type; appointment create/update/history/payment; store order/payment; purchase/inventory; customer and staff changes; revenue/profit reconciliation. Use a controlled test record strategy and remove or archive it afterward.
6. **Clear the release gate** and review the 13 failures individually. Re-run the full suite after fixes. Finish `salon_v2` adapter coverage and shadow validation before enabling cutover.

**Audit limits:** The production database contains live client data. This audit used read-only queries and did not create sample appointments, users, orders, payments or images. Anonymous access cannot prove private rows or authenticated save behavior. Cloudinary URL reachability cannot prove the original upload event or a successful database write. No production changes were made by this audit.
