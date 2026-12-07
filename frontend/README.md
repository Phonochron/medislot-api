# MediSlot patient web

React/TypeScript frontend for the existing NestJS API. This package has its own
exact dependency versions, lockfile, build, and tests. Backend source and database
credentials are never imported into browser code.

The synthetic public demo is available at <https://medislot-patient-web.vercel.app>.
See the [public verification report](../docs/testing/PUBLIC_DEMO.md) for its
verified API flow and browser-testing limitation.

## Run

```powershell
npm ci --prefix frontend
npm --prefix frontend run dev
```

Open <http://127.0.0.1:5173>. Vite proxies `/api` to the existing synthetic
Vercel demo. To use a local backend, copy `.env.example` to `.env.local` and set
`API_PROXY_TARGET=http://127.0.0.1:3100`. Restart Vite after changing it.
`VITE_API_BASE_URL` is public; never put secrets in a `VITE_*` variable.

## Architecture

```text
src/
  api/           typed API envelopes, request policy, translated errors
  app/           providers, session, route protection, shared layout
  components/    buttons, feedback, pagination, avatar, status
  config/        single-location synthetic clinic information
  features/
    auth/        patient registration and login
    home/        patient home and nearest upcoming appointment
    clinic/      public clinic information and reusable arrival guidance
    doctors/     search, doctor detail, reusable slot picker, booking review
    appointments/ history, detail, reschedule review, cancellation confirmation
    profile/     editable patient information
  lib/           WIB time formatting and business boundaries
  styles.css     shared design tokens and responsive component styles
```

## UX and security decisions

- Indonesian UI; appointment times are explicitly in `Asia/Jakarta` (WIB).
- A site-wide notice asks visitors to use synthetic data and states that clinic
  services and notifications are not real.
- Default login/registration destination is `/home`; returning to a protected
  page preserves its destination. Search remains available at `/`.
- Home shows the nearest future confirmed appointment and links to booking,
  history and profile. Empty and error states are distinct. It makes one request
  to the patient-scoped `/appointments/me/next` API. Deploy the updated backend
  before this frontend version.
- Home uses a short entrance transition and subtle interaction feedback,
  respecting reduced motion. It refreshes the nearest appointment when its
  start time is reached and follows the shared mutation invalidation policy.
- Doctor identity, availability, status and private data come from the API.
  No fabricated photos, ratings, prices, reviews or medical credentials.
- Only patients can sign in to this portal. API authorization remains authoritative.
- Access tokens and private query results remain in memory. They are not stored
  in localStorage, sessionStorage, URLs, browser logs or service workers.
  Reloading requires login. Expiry and protected-request 401 clear the session
  and query cache. Logout clears this browser's session, not server-side tokens.
- A shared API client does not retry mutations. Network uncertainty instructs
  the patient to check history before trying again, because booking has no
  idempotency key. Conflict errors trigger fresh schedule/appointment reads.
- Booking and reschedule show a review before submitting. Cancellation requires
  a reason and explicit confirmation. Terminal/past appointments have no mutation
  controls; the server rechecks all conditions at request time.
- Available slots are grouped by WIB date. Changing date/page or clearing the
  date resets selection. Review and persisted detail share AppointmentSummary.
- `/clinic` exposes clearly synthetic location, example hours, contact and
  arrival guidance from `src/config/clinic.ts`. This is public frontend demo
  content for one location, not a persisted appointment location or API field.
  Multi-clinic/location scheduling will need a backend model and snapshots.
  Synthetic contact is displayed as text; it is not a working contact channel.
- Booking confirmation appears only after a successful API response. It shows
  the persisted schedule, reference, demo location and arrival instructions.
  It does not claim that an email/reminder has been sent.
- Typography uses shared 400/500/600 weight tokens and the navy palette across
  headings, actions, selection/focus states and neutral panels.
- Patient fields follow current API semantics: stored optional birth date/phone
  cannot be erased with null. Password reset/refresh and email changes are not
  implemented by the backend and are not presented as working features.
- No notification delivery, payment, doctor dashboard or admin dashboard is added.

## Verify

```powershell
npm --prefix frontend run format:check
npm --prefix frontend run lint
npm --prefix frontend run test
npm --prefix frontend run build
npx --prefix frontend playwright install chromium --only-shell
npm --prefix frontend run test:browser
```

`vite preview` uses the same API proxy for a local production-build check.
Browser tests intercept API traffic with synthetic fixtures; CI does not modify
the hosted demo database. See [verification](../docs/testing/PATIENT_WEB_VERIFICATION.md)
for the separate live-backend browser check.

## Separate hosting

Deploy this directory as a separate Vercel Vite project with Root Directory
`frontend`, install `npm ci`, build `npm run build`, and output `dist`.
Its `vercel.json` provides same-origin API forwarding and SPA routing.
Keep the existing backend project's Root Directory at the repository root.
Root `.vercelignore` excludes frontend from backend CLI uploads.
Deployment and Git publishing require the user's separate approval.
