# Patient portal improvements

Date: 2026-12-07 (Asia/Jakarta).

The patient home requests `/appointments/me/next` once instead of fetching every page of appointment history. The backend selects the authenticated patient's earliest future `CONFIRMED` appointment, breaking ties by ID; it returns `null` when none exists. The existing history endpoint and its sorting are unchanged. The OpenAPI schema documents the response and patient-only role.

The updated frontend requires this backend endpoint. Deploy and verify the backend before deploying the frontend; the existing hosted API does not yet provide this endpoint. No live deployment or hosted data change was made during this work.

## Verification

- Backend formatting, lint, typecheck, build, and 78 Jest unit/HTTP tests passed.
- PostgreSQL integration: all 33 appointment lifecycle tests passed against a freshly migrated isolated test database, including nearest selection, past and cancelled records, empty result, cross-patient isolation, and role enforcement.
- Frontend formatting, lint, build, 12 unit tests, and 11 fixture-based Chromium browser tests passed.
- The database was not load tested and no new index or performance claim is made. Browser fixtures do not verify the hosted backend.

## Decisions and remaining work

- Booking does not yet support idempotency keys. Network uncertainty still directs the patient to check appointment history before retrying. Durable idempotency requires an explicit request/replay contract, atomic persistence, concurrent retry tests, and a migration; it was not introduced in this change.
- Tokens remain in memory and page reload requires login. Persistent sessions need a separate refresh-token, rotation, revocation and cookie/security design. Existing session behavior is retained for the portfolio demo.
- The public demo still needs future schedules and the updated backend before the updated frontend is published. See [demo readiness](DEMO.md).
