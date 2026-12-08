# Live rollout record — 29 October 2026

Source fixes: `5288d80`; local merge into main: `00ed70c`.

## Completed in Supabase

- Created `handover_recovery_20261029`: 31 public-table data copies plus five definition/grant metadata tables, 36 tables total. Anonymous/authenticated schema access was revoked. This is a recovery copy in the same database, not an independent backup or a tested full restore.
- Applied the exact committed SQL for migrations `20261107` through `20261112`, one transaction per migration. The editor reported success for all six.
- Confirmed all 24 fields in the readiness check and all 15 checked application functions are present.
- Confirmed 21 tables in `supabase_realtime`, and anonymous SELECT on private `staff_members` is false. Anonymous usage of the recovery schema is also false.
- Removed shop 7, exactly `Archived Demo Shop`, inactive. All 28 public `shop_id` tables and the public catalog setting had zero references. The transaction locked/rechecked references before deletion; the original row is retained in the private recovery copy. Shops 1–6 remain active.
- Existing history still needs explicit review: 25 appointments have payment-reconciliation flags, 25 have material-review flags, four inventory rows need stock review, and zero purchase rows need historical receipt review. No historical receipts, collections or stock movements were guessed.

## Completed in Vercel

- Confirmed root directory `frontend`, Vite build, `dist` output, Node 24, and outside-root build access enabled.
- Saved `VITE_API_URL=/api` for Production and Preview.
- Added existing Cloudinary cloud/key/secret as server-only **Secret** variables, separately scoped to Production and Preview. No credential value is recorded here or committed.
- Existing public Supabase URL/key variables already cover Production and Preview; the API supports these server environment fallbacks.

## Deployment status at this record

The preview of `5288d80` was blocked before building: Vercel Hobby/private-repository restrictions reject the commit author `hrushikeshmore2000`, who is not the connected project owner. The supported Redeploy dialog also requires a plan/team change. No authorship was forged and no paid upgrade was made. The user was asked to sign the GitHub browser into the actual `salonshop2026-crypto` owner account so a legitimate owner-authored rollout commit can trigger the normal deployment flow.

Production was still `340de42` when this record was written. A push/merge is not proof of deployment. Actual function resources, public/API routes, authenticated saves/uploads and role-based acceptance must be verified on the resulting deployment.

Local source verification before merge: 54 release checks passed, zero failed. There are 73 lint warnings and a large-chunk build warning. These checks use fixtures/mocked providers and do not prove live financial reconciliation or every business workflow.
