# Public demo verification

Date: 2026-12-07 (Asia/Jakarta). This is a synthetic portfolio demo, not a real clinic.

- Frontend: https://medislot-patient-web.vercel.app, Vercel project `medislot-patient-web`, deployment `dpl_EodK3snzsP5V8eYh4MruGSPfBshx`, READY.
- Backend: https://medislot-api-demo.vercel.app, deployment `dpl_BihRLvYMVeJAaVQksmV4LNaaxBvN`, READY.
- Both deployments came from Git commit `156f42f6f8b86a3f83f2e5afe3565c38f6eea968` on `main`.
- The first frontend build failed because the repository-root `.vercelignore` excluded `frontend/`. The committed fix removed that exclusion. The project uses Node 24.x, the `frontend` root and Vite.
- Public HTTP checks: `/`, `/login`, and `/clinic` returned the SPA HTML; its JavaScript and CSS assets returned 200. The frontend `/api` rewrite returned the doctor directory and 56 future synthetic slots.
- Backend deployment verification: all 12 read-only checks passed, including Swagger assets and anonymous rejection of private endpoints. PostgreSQL was up; Redis was down and fallback was degraded as documented.
- A synthetic patient journey via the public frontend API rewrite passed registration, login, profile, booking, nearest appointment, rescheduling, cancellation and confirmation that no future appointment remained. The synthetic account and cancelled appointment remain in the demo database; no credentials or private response data are included here.
- Browser automation was unavailable, so the deployed visual layout and actual browser interaction were not verified in this run. Earlier fixture-based Chromium checks do not establish a live browser pass.

The demo seed was run explicitly against the verified dedicated Neon database using its limited runtime role. It adds future synthetic schedules and preserves existing bookings. Schedules are not replenished automatically and require operational monitoring. Notifications remain demo-only, with no real email or SMS delivery.

## Documentation handover check

On 2026-12-07, both public domains resolved to READY deployments from commit `898204f0d9f04f32e98638444785eb56087d83f8`. Its [GitHub Actions run](https://github.com/Phonochron/medislot-api/actions/runs/47762983082) passed quality, patient web, and Compose. A fresh read-only check returned frontend HTTP 200, five doctors, and 56 future slots; all 12 API checks passed with PostgreSQL up and Redis down. This did not repeat the authenticated patient journey or browser visual verification above.
