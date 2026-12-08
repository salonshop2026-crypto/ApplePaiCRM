# Dependency security review — 29 October 2026

The initial production audit reported 33 affected package entries: 4 critical, 20 high, 6 moderate and 3 low. Compatible updates were applied first, followed by targeted updates with compatibility tests.

Final production audit (`npm audit --omit=dev --json`): **0 known advisories**. This is the registry result at verification time, not a guarantee against undisclosed or future vulnerabilities.

## Targeted changes

- PDF library: `jspdf 4.2.1`, with `jspdf-autotable 5.0.9` supporting that major version.
- Password form validation: `zod 4.6.7` and `@hookform/resolvers 6.0.2`.
- Routing: `react-router-dom 7.18.5`; obsolete v7 opt-in flags were removed because those behaviors are now the default.
- Build tooling: `vite 7.3.7` and `@vitejs/plugin-react-swc 4.3.3`.
- Typography parser override: `postcss-selector-parser 6.1.5` for the typography plugin.
- Removed unused SQLite/native dependency and unused UUID packages. Browser booking reuses the existing ID utility; the legacy registration module uses Node’s built-in UUID function.

## Validation and limits

The actual password schemas and resolver validate good/bad passwords, confirmation matching and email trimming. An actual multi-page PDF is generated with the updated PDF/table packages. The final release runner covers TypeScript, routing source checks, catalog/booking/auth/payment/inventory/report regressions and the production bundle. No production API calls or live image uploads are part of these checks.

The updated lockfile is the reproducibility source and remains a local change; the development-only isolated PostgreSQL engine is pinned. A clean-install dry run passed locally. The GitHub job will perform an actual clean install when this change is pushed; no remote CI run was triggered here.

The audit does not certify the separate legacy Express/MySQL or backend deployment. Review real runtime access policies, generated documents and device/navigation behavior in staging before handover.

The final full audit including development/build dependencies also reported **0 known advisories**. CI rejects high/critical advisories across the full dependency graph.
