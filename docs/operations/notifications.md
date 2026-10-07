# Notification extension runbook

The optional workers record demo notifications; no email or SMS is sent. Apply the backend migration even if the workers are disabled. Outbox intent then accumulates until the publisher starts.

## Compose

Keep `.env` private. The existing random `POSTGRES_PASSWORD` and `DB_RUNTIME_PASSWORD` are sufficient for local demo defaults. Optional `RABBITMQ_PASSWORD`, `DB_PUBLISHER_PASSWORD` and `NOTIFICATION_RUNTIME_PASSWORD` must be URL-safe (`A-Z`, `a-z`, `0-9`, `_`, `-`); use separate secrets outside local demos.

```powershell
docker compose --profile notifications config --quiet
docker compose --profile notifications up --build -d
docker compose ps -a
docker compose logs --tail 50 outbox-publisher notification-service
```

Core API remains available at the existing Compose address. RabbitMQ management UI is bound to `http://localhost:15672` and AMQP to loopback port 5672, username `medislot`. Password is your private `RABBITMQ_PASSWORD`, or local fallback `DB_RUNTIME_PASSWORD`. Notification PostgreSQL has no host port. Durable RabbitMQ/notification volumes survive container restarts. Docker engine must be operational first; local Docker runtime was not verified during this stage.

An existing stack must be recreated with the migration service so the new migration and grants take effect. The API readiness probe checks that the outbox table/trigger exists. Starting only an old API container does not apply migrations. Do not reset or delete existing volumes to upgrade.

## Status and troubleshooting

```powershell
docker compose exec -T outbox-publisher npm run status -- publisher
docker compose exec -T notification-service npm run status
```

Status output contains aggregate counts, oldest creation time, maximum attempts, leased count and dead rows awaiting DLQ forwarding. No event payload or recipient appears. Inspect individual rows through an authorized database connection, never a public API.

| State | Meaning / next action |
| --- | --- |
| Outbox PENDING | Unpublished or uncertain result; check broker connectivity and lease/backoff deadline |
| Outbox PUBLISHED | Broker confirmed routing; it does not prove provider delivery |
| Inbox PENDING | Durable event awaiting demo provider processing |
| Inbox DELIVERED | Atomic demo receipt recorded; no real message sent |
| DEAD | Retry budget exhausted; investigate last_error and DLQ; appointment remains committed |
| awaiting_dlq > 0 | DEAD rows retained while broker/DLQ publish is unavailable |

Publisher `published_at` and consumer receipt `delivered_at` provide timestamps. The durable queue `<namespace>.dead` holds failed events and sanitized invalid/collision diagnostics. Watch pending counts/oldest time, DEAD counts, queue depth, disk usage, and repeated `DEPENDENCY_UNAVAILABLE` logs. A publisher DEAD row may still have reached the consumer before a crash; inspect the inbox before replaying.

Manual replay is an operator action after diagnosis. On the owning database, update only a reviewed event ID: reset status to PENDING, attempts to zero, lease_token/last_error/dead_lettered_at to NULL and available_at to now(). Replaying an inbox event with an existing receipt remains idempotent for the demo. Never bulk replay all DEAD rows automatically. Retention/archival is deliberately not automated; archive through a reviewed policy and preserve inbox deduplication for at least the maximum replay horizon.

To pause notifications while keeping the API running:

```powershell
docker compose stop outbox-publisher notification-service
```

Outbox intent continues to commit with new audits. Stopping RabbitMQ/provider does not cancel appointments. Payment remains outside scope.

## Native service and tests

Install the separate package:

```powershell
npm ci --prefix services/notification-service
npm run test:notifications
```

Without test URLs, unit tests run and database/broker tests are explicitly skipped. Set `TEST_DATABASE_URL` to an owner connection of a dedicated `medislot*_test` database (with CREATE DATABASE capability) to run isolated PostgreSQL tests. The suite creates and retains a uniquely named synthetic database, applies backend/service schema and never resets an existing database. Set `TEST_RABBITMQ_URL` to an isolated test broker to enable the real RabbitMQ case; a configured unreachable broker fails the test. Test queues are unique and removed after the test.

For native workers, supply private environment variables in separate terminals: `DATABASE_URL`, `RABBITMQ_URL`, optional `NOTIFICATION_NAMESPACE` (default `medislot.notifications`), and `NOTIFICATION_PROVIDER=demo`. The publisher DATABASE_URL must use the backend's limited publisher role. The consumer DATABASE_URL must use a separate notification database/runtime role. Run the notification migration with that database's owner URL and `NOTIFICATION_RUNTIME_PASSWORD` before starting the consumer; never give an owner URL to the running worker.

```powershell
npm --prefix services/notification-service run migrate
npm --prefix services/notification-service run publisher
# Separate terminal and separate notification DATABASE_URL:
npm --prefix services/notification-service start
```

Architecture/trade-offs: [ADR 0009](../decisions/0009-notification-outbox.md). Evidence: [verification report](../testing/NOTIFICATION_VERIFICATION.md).
