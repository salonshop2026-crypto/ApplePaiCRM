# ApplePai salon frontend

React, TypeScript and Vite frontend for the public website and admin, manager and staff dashboards. The current application uses Supabase PostgreSQL, Auth and Storage, with Cloudinary for configured image uploads. Separate legacy Express/MySQL code remains in this repository and is not certified by the frontend release checks.

## Local development

Use Node.js 22.14 or newer and the npm lockfile:

```sh
npm ci --ignore-scripts
npm run dev
```

Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` for the ApplePai project. Keep service-role and Cloudinary secrets in server-only variables. The admin portal is at `/admin`. Public content, branch details and social links load from the ApplePai database.

## Verification and build

```sh
npm run release:check
npm audit --audit-level=high
```

The release check uses an inert fixture URL and isolated in-memory SQL databases. It writes logs, a size budget and `results.json` inside `.release-check/`. That fixture build must never be deployed. The job does not migrate a real database, upload images or certify production readiness.

Build the real release separately with the correct public environment:

```sh
npm run build
```

This validates environment configuration, checks TypeScript and creates `dist/index.html`, `index-admin.html`, `index-manager.html` and `index-staff.html`. Configure the intended domain and fallback routing for each role; validate installed PWA/cache upgrades in staging.

Follow [the release runbook](../PHASE5_RELEASE_RUNBOOK.md) and the linked payment, inventory, reporting and authorization checklists before rollout. Apply outstanding canonical migrations to staging first, review historical records and rehearse a separate-target backup restore. Local automated checks do not replace real-role, simultaneous-device or production recovery validation.
