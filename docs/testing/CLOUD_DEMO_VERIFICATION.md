# Cloud demo verification

Verified on 2026-10-08 (Asia/Jakarta).

- Provider: Vercel, workspace `monarch113s-projects`, verified Hobby plan.
- Project: `medislot-api-demo`, Node.js 24.x, native NestJS preset.
- Deployment: `dpl_HzCSxAjJ5ga6XKGhkuqHJYigYrTJ`, observed `READY` after the Swagger asset fix.
- Public origin: <https://medislot-api-demo.vercel.app>.
- Swagger: <https://medislot-api-demo.vercel.app/api/docs>.
- Source: Git revision `3f192c6bfdab0b594590658fc06b1c6031d455f9`
  plus local install-command, explicit Swagger asset loading, verification and documentation fixes.
  Deployment used CLI source upload, not a clean Git-only deployment.
- Database: existing Neon `medislot-demo` / `medislot_demo`; restricted runtime
  role only. No owner URL or bootstrap credentials were deployed.

## Public checks

`npm run demo:verify:deployed` passed with the public origin,
`DEMO_REQUIRE_REDIS=false` and `DEMO_TIMEOUT_MS=90000`. No Vercel bypass token,
browser session or Vercel authentication was used for HTTP verification.

| GET path               | Expected and observed                                     |
| ---------------------- | --------------------------------------------------------- |
| `/api/v1/health/live`  | 200, status `ok`                                          |
| `/api/v1/health/ready` | 200, database `up`, Redis `down`, status `degraded`       |
| `/api/docs`            | 200, Swagger UI                                           |
| `/api/docs-json`       | 200, version `1.0.0`, booking operation and bearer scheme |
| `/api/v1/specialities` | 200, success envelope and array                           |
| `/api/v1/doctors`      | 200, success envelope and array                           |
| `/api/v1/patients/me`  | 401, failure envelope                                     |

## Authenticated checks

These 21 steps passed on the preceding deployment `dpl_3FCZb1X8Jwyyu667KLzCmeUPzUdb`.
The Swagger-only fix was checked separately on the deployment above.

The existing `scripts/demo/journey.mjs` ran against the public cloud API using
private synthetic credentials. A private runner adapted speciality names and
license identifiers to avoid collisions with seeded demonstration profiles.
All 21 HTTP steps passed:

- Admin/doctor/patient login, patient registration and doctor provisioning.
- Two future schedules, public directory and schedule reads.
- Booking returned `CONFIRMED`; another patient booking the occupied slot got 409.
- Unrelated patient detail access got 404; the owning doctor could read `reason`.
- Reschedule moved to the target slot with matching timestamps.
- Cancellation and repeated cancellation returned 200.
- Patient history contained one cancelled appointment; both slots were available again.

Synthetic records remain in the dedicated demonstration database. Private
accounts, tokens and database URLs are excluded from this report and Git.
The local sanitized HTTP transcript is `.demo-output/cloud-journey.json`.

## Swagger asset and browser regression checks

The first deployment served documentation HTML and JSON, but omitted Swagger's
browser JavaScript/CSS files, producing a blank page. The earlier seven HTTP
checks did not detect that packaging failure. Explicit asset loading fixed it;
the verifier now checks eleven GET requests, including the CSS, bundle,
standalone preset and initialization script. All eleven passed on the deployment
above. Local validation passed four OpenAPI tests, nine deployment configuration
tests, TypeScript checking and lint for the affected source/tests.

A fresh headless Chromium session verified both `/api/docs` and `/api/docs/`
without Vercel credentials: 35 operations rendered, no JavaScript page errors,
and the Swagger `Try it out` health request returned 200. The screenshot was
also inspected locally. Private browser artifacts remain in `.demo-output/`.

## Limits and remaining work

Redis is intentionally unavailable: PostgreSQL fallback is verified, while
distributed Redis caching/rate-limit behavior is not verified in this deployment.
Notification workers are not hosted; notification delivery is not a cloud pass.
This verification does not establish serverless concurrency, load targets,
long-term uptime or medical-production readiness.

Dependency audit is not clean. The cloud install reported 44 findings including
development dependencies; a local `npm audit --omit=dev` reported 3 high findings
in the Prisma/config/deepmerge tooling chain. No automatic major version change
was applied. Existing security review remains applicable.
