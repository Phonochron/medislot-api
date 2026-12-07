# Deployment preparation

Date: 2026-12-07 (Asia/Jakarta). Scope: synthetic portfolio demo, read-only hosted checks and local preparation.

The Vercel workspace contains the existing `medislot-api-demo` NestJS project. GitHub integration automatically built commit `043623fa5d82be6a95d367dd9c6742e5d04b2acc` after its earlier push to `main`; deployment `dpl_4nhqSJ8muZc4kjQ9YJNthpJqJ4rT` is READY and assigned to the public API domain. No deployment was started by this preparation work. The project uses Node 24.x and Singapore region. Required environment variable names are present for production and preview; their sensitive values and actual privileges were not inspected.

The workspace project listing contained no patient frontend project. [Frontend deployment plan](../operations/FRONTEND_DEPLOYMENT.md) records the intended project settings, sequence and verification. No Vercel project or environment variable was created or changed.

The updated deployment verifier passed 12 public read-only checks against the current API, including Swagger assets, database readiness, the next-appointment OpenAPI path, and unauthenticated rejection. PostgreSQL was up; Redis was down with the documented degraded fallback. A separate read-only check found five doctors and none with an available future slot. Populate synthetic schedules before publishing the frontend; the local seed does not automatically run on Vercel.

The verifier configuration tests passed: 9 passed and one database-dependent test skipped in this run. Backend format and lint passed. The [GitHub Actions run for the deployed commit](https://github.com/Phonochron/medislot-api/actions/runs/47757731683) completed successfully for quality, frontend and Compose. The PostgreSQL integration and frontend fixture tests are documented in [patient portal improvements](IMPROVEMENTS.md). The CI run predates the local verifier changes in this preparation.

Remaining: validate the runtime database role and prepare hosted synthetic availability without exposing secrets, then obtain approval to create/publish the frontend and perform an authenticated synthetic end-to-end test. This report is not evidence of production healthcare readiness or a hosted patient journey.
