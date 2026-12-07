# Patient frontend deployment

This guide is for the synthetic portfolio demo. The frontend and API are separate Vercel projects in the `monarch113s-projects` workspace. The deployed frontend is <https://medislot-patient-web.vercel.app>; the API project is `medislot-api-demo`. See the [public verification report](../testing/PUBLIC_DEMO.md) for the deployment and its verification limits.

## Prepared configuration

| Setting | Intended value |
| --- | --- |
| Repository | `Phonochron/medislot-api` |
| Workspace | `monarch113s-projects`; verify the plan and account before creation |
| Frontend project name | `medislot-patient-web` |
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

1. Confirm a successful CI run and the intended Git revision. Git integration deploys both frontend and backend projects automatically when `main` is pushed. A push is therefore also a production deployment trigger; review production behavior before pushing future changes.
2. Verify the backend version and its protected home endpoint using `DEMO_REQUIRE_REDIS=false` and `npm run demo:verify:deployed`. The frontend requires `/api/v1/appointments/me/next`.
3. Prepare future synthetic schedules on the dedicated hosted demo database using the explicitly opted-in hosted setup. The seed is repeatable and preserves booked slots; it does not run automatically or replenish an entirely booked window. Check that at least one future slot is available. Do not reset existing data.
4. Review the remaining Prisma dependency advisories in [security review](../testing/SECURITY.md) and decide whether their documented limitations are acceptable for the synthetic demo.

## Maintaining demo availability

Check the public doctor directory and available schedules regularly. The opt-in demo seed adds slots for 14 days, starting tomorrow in WIB. Running it again extends the window and skips existing overlapping slots; it does not reopen booked slots or automatically make an entirely booked day available. It does not run on a schedule.

For an authorized refresh, identify the dedicated `medislot_demo` database and its restricted runtime connection before running the seed. Supply `DATABASE_URL` through a private environment, set `NODE_ENV=development` and `ALLOW_DEMO_SEED=true` for the seed process, and run `npm run db:seed:demo`. The seed refuses `NODE_ENV=production`; the opt-in applies to this separate maintenance process, not to the deployed API's environment. Never print or commit connection strings. Check the public directory and future slots afterward. Do not reset the database or alter existing appointments to create availability.

## After deployment

Verify the project owner, Git revision, root directory, API rewrite, and resulting public URL. In a fresh browser, exercise patient registration, login, directory, booking, reschedule, cancellation, and profile using synthetic data. Check desktop and mobile, direct navigation and refresh of a frontend route, API error states, and that no email/SMS is claimed. Verify the deployed backend and record the actual results separately; fixture tests or a successful build do not prove the hosted journey. Do not include credentials, tokens, or private responses in the report.

If a deployment fails, inspect build and runtime logs without revealing environment values. Use deployment history for application rollback; do not reset the database. The API's Redis fallback and notification-worker limitations are documented in [Vercel and Neon demo](VERCEL_NEON_DEMO.md).
