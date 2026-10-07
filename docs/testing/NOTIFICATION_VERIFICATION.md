# Stage 9: Notification verification

> Pembaruan finalisasi: laporan di bawah mempertahankan hasil pada saat tahap ini dikerjakan. Bukti CI terbaru untuk commit 270156e sudah diperiksa: 196 MVP tests, 13 notification tests tanpa skip, serta fresh core Compose lulus. Lihat [laporan finalisasi](FINALIZATION_VERIFICATION.md) untuk status saat ini dan batas profile notification/deployment.

Date: 2026-10-07. Implementation is available with a **demo provider only**. Full RabbitMQ/container acceptance is pending locally; no email/SMS provider or external sending is enabled. Stage 9 was explicitly requested while Stage 8 Redis/Docker acceptance remained partial.

## Executed checks

| Check | Result |
| --- | --- |
| format:check / lint / typecheck / build | Passed, including separate notification source/tests |
| Prisma validate / generate | Passed; new NotificationOutbox model and seventh SQL migration |
| Combined test:mvp | 193 tests / 21 suites passed; 3 real Redis tests / 1 suite skipped; all existing 70% coverage gates passed |
| Focused HTTP/outbox + privilege suites | 8 tests passed after final publisher-role naming change |
| test:notifications with real PostgreSQL | 12 passed, including 4 isolated database cases; 1 real RabbitMQ test skipped |
| Service migration/runtime | Migration CLI repeated safely; restricted notification runtime can record delivery but cannot access clinical tables or perform DDL |
| Aggregate status tooling | Publisher status query passed; reports counts/timestamps without payloads |
| Latest native API | localhost:3100 live 200/ok, readiness 200/degraded (database up, Redis down), OpenAPI JSON 200 |
| Fresh migration replay and repeat | 7 migrations, repeat unchanged, outbox table/trigger present; existing btree_gist/exclusion/unique/invoker helpers passed |
| Fresh seed safety | Demo opt-in/repeat, production refusal, bcrypt 12 admin bootstrap/repeat refusal passed |
| Compose notifications profile | config --quiet passed; runtime not run |
| Separate service npm install audit | 0 vulnerabilities reported for its locked 19 installed dependency packages at install time; this does not replace the backend's prior dependency audit |

Native runtime: Windows, Node 26.1.0, PostgreSQL 17.4 at loopback 55432. Test databases are synthetic, uniquely named and retained. Existing development/test databases were upgraded through the additive migration and grants without resetting data or rewriting private environment files.

## What is proven locally

- Booking, reschedule, cancellation, COMPLETED and NO_SHOW produce minimal snapshot events via the audit trigger under the backend runtime role.
- Same-slot reschedule, repeated cancellation and repeated terminal status produce no duplicate event.
- An error after the audit/outbox insert rolls back appointment, audit, slot mutation and event. Transient retry persists one audit/event after successful retry.
- Medical/cancellation reasons, emails and recipient details are absent from the event. Strict consumer validation rejects extra fields, bad version, invalid timing and oversized payloads.
- PostgreSQL inbox uniqueness suppresses duplicate IDs with equal payload; changed payload with reused ID is refused.
- Concurrent claims yield one lease owner; stale lease tokens cannot mark delivery. Expired leases recover, while exhausted crash leases become DEAD.
- Provider failure schedules independent retry and leaves appointment state unchanged. Restarted store can resume processing. Atomic receipt/status commit suppresses duplicate demo delivery.
- Mock publisher confirmation precedes PUBLISHED; broker rejection and mandatory returned messages schedule failure without a false success. Mock consumer acknowledgement follows durable insertion; database failure closes the channel for requeue.
- Dead-letter forwarding is marked only after a simulated publisher confirmation. Pending DEAD rows remain inspectable until forwarding can succeed.
- Publisher role can access delivery state but cannot read users/patients/appointments, update appointments, insert events or delete the outbox. Backend runtime cannot update delivery state.

## Verification limits

`docker info` with Docker API access returned **Docker Desktop is unable to start**. Loopback 5672 has no RabbitMQ listener. `TEST_RABBITMQ_URL` was therefore not set; the one real broker suite was skipped. Broker confirms, redelivery, reconnect and DLQ routing have local doubles, not local end-to-end RabbitMQ evidence. The CI quality job supplies an explicit non-guest test broker and enables the real integration test. CI edits are not evidence that a run passed; Stage 9 has not been pushed by this task.

Broker outage/provider failure in native tests is injected; PostgreSQL transactions, leases, deduplication and role permissions use a real database. The receipt is a demo database record, not actual recipient delivery. No cold/warm RabbitMQ benchmark, throughput target, cross-service trace, HA broker, external-provider idempotency or event-ordering guarantee is claimed. Existing Stage 8 benchmark is historical and predates the extra outbox write; it was not rerun or relabelled as Stage 9 performance.

See [ADR 0009](../decisions/0009-notification-outbox.md) and [runbook](../operations/notifications.md). Full extension acceptance remains pending until the real broker/container scenario passes. Payment remains out of scope.
