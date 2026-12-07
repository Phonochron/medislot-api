# Demo readiness

Date: 2026-12-07 (Asia/Jakarta). Scope: synthetic portfolio data.

The patient portal displays a site-wide notice to use synthetic data and states that clinic services and notifications are not real. The demo seed creates up to four half-hour schedules per day for 14 days starting tomorrow. Rerunning it preserves existing overlapping slots, including booked slots; it does not reset bookings or automatically replenish a fully booked day. Rerun it periodically to extend the future window.

The seed remains opt-in and refuses production mode. The separate hosted setup runs it explicitly against a validated dedicated demo database; no hosted data was changed during this work. Provisioning and future automation require a deliberate deployment decision. Monitor available slots: an entirely booked window needs new demo availability, not a reset of existing appointments.

## Verification

- Local PostgreSQL: seven migrations applied and replayed; seed safety guards, 56 future schedules, repeated execution, and preservation of a booked slot passed in a newly created synthetic test database.
- Hosted setup test: all 10 tests passed, including a real isolated PostgreSQL database, repeated setup, and 56 available schedules.
- Local backend demo: 22 HTTP steps passed, with 3 outbox events and 0 delivery receipts. Its generated database was retained; existing databases were not reset.
- Frontend: format, lint, build, 13 unit tests, and 11 Chromium fixture-based browser scenarios passed. Browser fixtures do not verify the hosted backend.
- Read-only hosted check: the directory returned five doctors and zero with future available slots. An earlier request returned HTTP 503 before a subsequent retry succeeded. Availability and connectivity therefore need fresh verification before publishing the frontend.

The local seed and notice have not been deployed. The separate worker still uses a demo provider, and no real email or SMS delivery is claimed.
