# Changelog

## 1.0.0 — Unreleased

First portfolio release candidate. Version metadata is prepared; no Git tag or GitHub release has been published.

### Added

- Modular NestJS API for patient/doctor/admin authentication, profiles, doctor directory, specialities and schedule management.
- Booking, cancellation, atomic reschedule and COMPLETED/NO_SHOW lifecycle, with role/ownership checks and append-only audit.
- PostgreSQL snapshot triggers, doctor/patient range exclusion constraints, one-active-booking index, ordered row locks and bounded transient transaction retries.
- Public metadata Redis cache with short TTLs, post-commit invalidation, timeouts and database fallback.
- Transactional outbox, RabbitMQ publisher/consumer, durable inbox deduplication, bounded retries/leases, DLQ and a demo receipt provider.
- Swagger/OpenAPI contracts, structured error catalogue, health probes, request correlation, Docker Compose and table-limited runtime roles.
- Unit/HTTP/integration/concurrency coverage, migration/seed replay, synthetic benchmarks and CI verification.
- Repeatable isolated backend demonstration, private interactive Swagger accounts and sanitized result artifact.
- Portfolio overview, release notes and metadata consistency checks.

### Validation scope

Verified CI baseline: [commit 270156e](https://github.com/Phonochron/medislot-api/actions/runs/37626636505), 196 MVP tests and 13 notification tests without skips, including real Redis/RabbitMQ integration and fresh core Compose. Release candidate changes have separate local evidence; candidate CI must pass before publishing a stable tag.

### Known limitations

- Notification provider records demo receipts; no email/SMS is sent.
- Separate notification-worker Compose profile and new demo profile have not yet been verified end-to-end in containers.
- Local Docker Desktop cannot start; local Redis/RabbitMQ cases remain skipped unless configured.
- Stage 8 benchmark predates outbox writes and is not a current-version performance guarantee.
- Dependency advisories remain documented in the security review. No production deployment, real medical-data readiness, refresh-token/password-reset flow, payment service or frontend is included.
