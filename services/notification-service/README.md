# MediSlot optional notification workers

Independent Node application: `src/main.mjs publisher` publishes the backend outbox; `src/main.mjs consumer` ingests to a separate durable inbox and records demo receipts. It has no public HTTP endpoint and sends no email/SMS.

```powershell
npm ci
npm test
```

Private configuration: `DATABASE_URL`, `RABBITMQ_URL`, optional `NOTIFICATION_NAMESPACE`; only `NOTIFICATION_PROVIDER=demo` is supported. Migration owner additionally supplies `NOTIFICATION_RUNTIME_PASSWORD`. Runtime connections must use table-limited roles, not owner credentials.

- `npm run migrate`: prepare notification database and runtime role using the owner connection.
- `npm run publisher`: backend outbox worker using the limited publisher role.
- `npm start`: consumer/provider worker using the notification runtime role.
- `npm run status -- publisher` or `npm run status`: aggregate delivery-state observability.
- `npm test`: unit tests; real PostgreSQL cases require a dedicated owner `TEST_DATABASE_URL`; real broker case also requires `TEST_RABBITMQ_URL`.

Full setup and delivery semantics: [runbook](../../docs/operations/notifications.md), [ADR](../../docs/decisions/0009-notification-outbox.md), [verification](../../docs/testing/NOTIFICATION_VERIFICATION.md).
