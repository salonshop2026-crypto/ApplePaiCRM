# Coordinated API and database rollout

These are prepared source changes, not evidence of an existing live deployment.

1. Preserve a database recovery point before production schema/security changes. There is currently no verified backup/restore path for this project. Do not delete historical branches or reconstruct money balances automatically.
2. Review and apply the required migrations in filename order, including payment, inventory, collection dates, booking overlap, staff credit (`20261111`) and homepage/privacy/realtime (`20261112`). Use `supabase/diagnostics/phase-readiness.sql` to inspect prerequisites and results. Local isolated SQL tests do not establish compatibility with every existing live policy.
3. Deploy this branch to a Vercel preview with the same project root used by the actual deployment. Both repository-root and frontend-root API entry points are included. The Java backend is not deployed by these functions. Existing production has not been switched.
4. Set `VITE_API_URL=/api`. Set server environment variables `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET`. Use the public Supabase key, never a service-role key. Cloudinary secrets must never use a `VITE_` prefix. Add the exact preview origin to `API_ALLOWED_ORIGINS` for authenticated preview uploads.
5. Check `/api/auth/me` returns JSON with HTTP 401 without a session, and JSON with the authenticated account after login. Unknown `/api/...` must return JSON 404, never website HTML. Verify real admin/manager image uploads and rejected customer uploads. Local tests use mocked providers only.
6. On the preview, verify each active branch: customer counts and revenue, paid versus unpaid transactions, purchase receipt and stock, expense save failure/retry, credit retry, homepage reset followed by edit/reorder, and two-browser realtime refresh. Public staff responses must exclude private columns; unrelated staff private rows must remain inaccessible. Confirm the functions are deployed using Vercel's actual deployment output.
7. Promote only after these acceptance checks pass. Recheck production URLs, API responses and saved records with real role accounts. Keep deployment and database change records together.

The live branch query found six active named shops and one inactive `Archived Demo Shop` with no staff, customers or appointments. The operational selector already excludes inactive shops. This finding does not justify deleting the archived shop or prove it has no references in other tables.

Public staff availability also resyncs on focus/reconnect and at most every 30 seconds while visible, because a row becoming private may no longer produce a readable realtime event.
