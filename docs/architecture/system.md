# Modular monolith MediSlot

```mermaid
flowchart LR
  Client[Client / Swagger UI] --> HTTP[NestJS HTTP API]
  HTTP --> Guards[Validation / JWT / role guards]
  Guards --> Auth[Auth / Users / Patients]
  Guards --> Domain[Doctors / Specialities / Schedules]
  Guards --> Booking[Appointments / lifecycle]
  Auth --> PG[(PostgreSQL)]
  Domain --> PG
  Domain --> Cache[Public metadata cache-aside]
  Cache --> Redis[(Redis optional)]
  Booking --> Tx[Ordered row locks / retry / audit]
  Tx --> PG
  PG --> Integrity[Snapshot triggers / unique and exclusion constraints]
  PG --> Outbox[Audit trigger / transactional outbox]
  Outbox --> Publisher[Optional publisher / lease and retry]
  Publisher --> Rabbit[(RabbitMQ)]
  Rabbit --> Consumer[Notification consumer / durable inbox]
  Consumer --> Demo[Demo receipts / no external send]
  HTTP --> Logs[Structured logs / requestId]
```

Nest controllers hanya menerjemahkan DTO/actor ke service calls. Guard membaca principal/isActive dari PostgreSQL setiap protected request. Password/JWT tidak masuk public response maupun cache. Read services memakai explicit Prisma selectors; raw SQL khusus dipisahkan untuk locks, functions, dan invariant PostgreSQL.

Booking, cancellation, reschedule, dan attendance menjalankan transaksi dengan audit yang memakai transaction client yang sama. Schedule UUID diurutkan sebelum lock agar jalur mutation konsisten. Transient SQLSTATE 40P01/40001 diretry terbatas sebagai transaksi utuh. Business conflict tidak diretry. Redis tidak menentukan occupancy atau overlap.

```mermaid
sequenceDiagram
  participant C as Patient
  participant API as AppointmentsService
  participant DB as PostgreSQL
  C->>API: POST /appointments
  API->>DB: BEGIN + lock slot
  API->>DB: Recheck time, status, active participants
  API->>DB: Create CONFIRMED + snapshot trigger
  DB->>DB: Unique/exclusion constraints
  API->>DB: BOOKED slot + CREATED audit
  DB->>DB: Audit trigger inserts notification outbox
  API->>DB: COMMIT
  API-->>C: 201 success envelope
```

Doctor metadata cache memakai TTL dan post-commit key deletion. Public detail tetap memeriksa active visibility; directory membership boleh stale hingga 60 detik. Schedule/availability/private profile/appointments tidak dicache. Redis failure menghasilkan fallback database dan health degraded.

Schema dan ERD: [database.md](database.md). Pilihan ORM, privilege, auth, lifecycle, cache, MVP verification, dan [notification outbox](../decisions/0009-notification-outbox.md) dicatat pada `docs/decisions`. Payment tidak termasuk MVP. Notification worker opsional; broker/provider bukan dependency transaksi booking. Intent outbox tetap ditulis secara atomik dengan audit.
