# Patient frontend deployment

This plan is for a synthetic portfolio demo. The frontend and API are separate Vercel projects; the API already exists as `medislot-api-demo` in the `monarch113s-projects` workspace. The frontend project has not yet been created. Creating or linking it and publishing its deployment require the requested deployment step.

## Prepared configuration

| Setting | Intended value |
| --- | --- |
| Repository | `Phonochron/medislot-api` |
| Workspace | `monarch113s-projects`; verify the plan and account before creation |
| Frontend project name | `medislot-patient-web` proposed; confirm availability when creating |
| Root directory | `frontend` |
| Framework | Vite; `frontend/vercel.json` provides the SPA fallback and API rewrite |
| Build command | `npm run build` |
| Output directory | `dist` |
| Install command | `npm ci` |
| Node.js | 24.x |
| API destination | `https://medislot-api-demo.vercel.app`; configured in `frontend/vercel.json` |

The frontend uses relative `/api/v1` requests. Vercel rewrites `/api/*` to the existing API; browser-facing configuration does not need database URLs or other secrets. `API_PROXY_TARGET` is for local Vite only, not a Vercel rewrite setting. If the API URL changes, update the rewrite and verify it before release. Confirm that the host accepts the frontend origin if browser requests are configured to bypass the same-origin rewrite.

The repository-root `.vercelignore` must not exclude `frontend/`: Vercel applies it before selecting the project root. Excluding that directory leaves the frontend build without its source or dependencies. Docker still excludes the frontend from backend images via `.dockerignore`.

## Prerequisites

1. Confirm a successful CI run and the intended Git revision. Git integration already deploys changes to the existing backend production project automatically when `main` is pushed; a push is therefore also a backend deployment trigger. Review production behavior before pushing future changes.
2. Verify the backend version and its protected home endpoint using `DEMO_REQUIRE_REDIS=false` and `npm run demo:verify:deployed`. The frontend requires `/api/v1/appointments/me/next`.
3. Prepare future synthetic schedules on the dedicated hosted demo database using the explicitly opted-in hosted setup. The seed is repeatable and preserves booked slots; it does not run automatically or replenish an entirely booked window. Check that at least one future slot is available. Do not reset existing data.
4. Review the remaining Prisma dependency advisories in [security review](../testing/SECURITY.md) and decide whether their documented limitations are acceptable for the synthetic demo.

## After approval and deployment

Verify the project owner, Git revision, root directory, API rewrite, and resulting public URL. In a fresh browser, exercise patient registration, login, directory, booking, reschedule, cancellation, and profile using synthetic data. Check desktop and mobile, direct navigation and refresh of a frontend route, API error states, and that no email/SMS is claimed. Verify the deployed backend and record the actual results separately; fixture tests or a successful build do not prove the hosted journey. Do not include credentials, tokens, or private responses in the report.

If a deployment fails, inspect build and runtime logs without revealing environment values. Use deployment history for application rollback; do not reset the database. The API's Redis fallback and notification-worker limitations are documented in [Vercel and Neon demo](VERCEL_NEON_DEMO.md).
