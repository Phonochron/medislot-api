# ADR 0009: Optional notifications through transactional outbox

Status: implemented; real RabbitMQ integration verified on [CI commit 270156e](https://github.com/Phonochron/medislot-api/actions/runs/37626636505). Separate notification-worker Compose acceptance remains pending. Stage 9 was explicitly opened while Stage 8 native Redis/Docker acceptance was partial; current evidence is in the [finalization report](../testing/FINALIZATION_VERIFICATION.md).

## Transaction boundary

An AFTER INSERT, SECURITY INVOKER trigger on `appointment_audits` writes `notification_outbox` in the same transaction. This follows the project's existing PostgreSQL trigger approach and keeps network clients out of appointment services and retry callbacks. The audit UUID is the stable event ID; a rolled-back retry leaves neither audit nor event. Repeated cancellation, same-slot reschedule and repeated terminal status requests already bypass audit insertion and therefore create no event. Historical audits are not backfilled.

Outbox writes are always enabled after migration, including when the optional workers are stopped. This small additional database write persists notification intent across broker outage or later activation. Disk/storage failure inserting an outbox row rolls back the appointment, as any transactional database failure does; RabbitMQ and provider outages cannot roll it back. Monitor backlog and storage capacity. Core booking has no RabbitMQ connection or startup dependency.

## Processes and privileges

`services/notification-service` is a separate Node application with its own lockfile, migration, tests and Dockerfile. The same small worker image runs two independent modes. The publisher uses parameterized PostgreSQL queries through `pg`, reads only the backend outbox and publishes confirmed RabbitMQ messages. It does not read patients, users or appointment reasons. The consumer has its own PostgreSQL database, inbox and demo receipts; its runtime role has no DDL privilege. Application migrations use owner connections only in the one-shot migration container.

The backend runtime role can insert/read the outbox because the trigger is SECURITY INVOKER. It cannot update/delete delivery state. A separate publisher role can read/update the outbox and cannot insert events or access the clinical tables. Role names default to `<runtime_role>_publisher`, with `DB_PUBLISHER_ROLE` override; Compose uses `medislot_publisher`. Development Compose passwords default to the existing random runtime password for convenience; set separate URL-safe secrets for each component outside local demos.

## Delivery semantics

Durable queues, persistent messages, mandatory routing and publisher confirms prevent marking an unroutable/unconfirmed message published. Consumers manually acknowledge only after a durable inbox insert. Replayed messages with the same event ID and JSON payload are harmless; a reused ID with a different payload becomes a sanitized DLQ diagnostic. Invalid messages are not forwarded verbatim because they might contain private data.

Delivery is **at least once**, including a crash between broker confirmation and marking the outbox published. Database inbox uniqueness and atomic demo receipt/status insertion provide idempotent demo delivery. This is not an exactly-once guarantee for future external providers; a real provider must support an idempotency key or reconciliation for the send/commit crash window.

`FOR UPDATE SKIP LOCKED` claims one event, increments attempts and installs a random lease token with a 30-second deadline. Stale workers cannot update a newer worker's lease. Expired leases are eligible again. Up to five processing attempts are allowed, with 1/2/4/8-second backoff between attempts; then the row becomes DEAD. Dead events are published explicitly to the durable `.dead` queue and stamped only after confirmation. A broker that cannot connect leaves unclaimed events pending rather than consuming the retry budget. DLQ forwarding itself retries on the polling loop while retaining the DEAD row. A crash during DLQ forwarding can produce duplicate dead letters.

The single-process poll loop reconnects after failure and shuts down on SIGINT/SIGTERM; killed processes recover through leases. It does not guarantee appointment event ordering across retries or multiple publishers. The demo records each historical change independently. A real notification renderer must define ordering/staleness behavior before sending user-facing messages.

## Privacy and provider scope

Version 1 events contain eventId, eventType, appointmentId, occurredAt, schemaVersion, and a status/start/end snapshot. Names, email/phone, patient IDs, medical reason and cancellation reason are excluded. IDs and appointment timing are still sensitive metadata; keep broker, databases and credentials private. Raw errors and event bodies are not logged.

The only implemented provider is **demo**, which writes a receipt without fetching recipients or sending email/SMS. Unsupported provider values fail startup. A real provider, authorized internal recipient lookup, consent rules and external sending require a separate implementation and explicit authorization. DELIVERED means a demo receipt exists, not that a person received a message.

## References

- [RabbitMQ publisher confirms and consumer acknowledgements](https://www.rabbitmq.com/docs/confirms)
- [amqplib channel API](https://amqp-node.github.io/amqplib/channel_api.html)
- [Notification runbook](../operations/notifications.md)
