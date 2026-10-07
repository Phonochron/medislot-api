# Database domain MediSlot

Schema deklaratif ada di prisma/schema.prisma; fitur PostgreSQL khusus berada dalam versioned SQL migrations. CRUD memakai Prisma; integritas waktu dan history memakai constraints/triggers, bukan database mock.

```mermaid
erDiagram
  USERS ||--o| DOCTORS : has
  USERS ||--o| PATIENTS : has
  SPECIALITIES ||--o{ DOCTORS : categorizes
  DOCTORS ||--o{ SCHEDULES : provides
  SCHEDULES ||--o{ APPOINTMENTS : historical_bookings
  PATIENTS ||--o{ APPOINTMENTS : books
  APPOINTMENTS ||--o{ APPOINTMENT_AUDITS : records
  APPOINTMENT_AUDITS ||--o| NOTIFICATION_OUTBOX : emits
  USERS ||--o{ APPOINTMENT_AUDITS : acts
  SCHEDULES o|--o{ APPOINTMENT_AUDITS : previous_slot
  SCHEDULES o|--o{ APPOINTMENT_AUDITS : next_slot
```

Semua entity ID memakai UUID dengan gen_random_uuid(). Prisma memakai camelCase di code dan snake_case di SQL melalui @map/@@map. Timestamp memakai timestamptz(3), interval [start,end), dan birthDate memakai date. Doctor diturunkan dari schedule; appointment menyimpan snapshot start/end.

## Migration boundaries

1. core_schema: tables, enums, foreign keys RESTRICT, indexes, dan defaults.
2. domain_integrity: btree_gist, positive intervals, exclusion constraints, partial unique index, email normalization, snapshot/history/audit/profile guards.
3. profile_lock_revision: row-version write untuk profile-role consistency pada REPEATABLE READ.

Jangan mengedit migration yang sudah diterapkan. Gunakan migration baru; jangan prisma db push atau reset database yang memiliki data. Prisma schema tidak mencerminkan semua triggers/exclusion/partial indexes; migration diff bukan bukti lengkap bahwa semua PostgreSQL features tetap tersedia. Review SQL setiap migration.

## Constraints dan snapshot

schedules_doctor_no_overlap melarang overlap semua slot doctor termasuk UNAVAILABLE. appointments_one_active_per_schedule melarang dua CONFIRMED di satu slot. appointments_patient_no_overlap melarang CONFIRMED patient overlap lintas doctor, bahkan tanpa lock Patient di application layer. Adjacent slots diperbolehkan.

Trigger BEFORE INSERT appointment selalu mengganti snapshot dengan waktu schedule yang dikunci. Prisma fields memiliki default now() hanya agar inserts tanpa snapshot dapat di-typecheck; nilai defaults bukan source of truth dan selalu diganti trigger sebelum CHECK/INSERT. UPDATE tanpa pergantian scheduleId tidak boleh mengubah snapshot. Reschedule mengganti scheduleId dan mengambil snapshot baru; jika unique/exclusion gagal, perubahan row serta row-version touches rollback.

Trigger mengunci slot lama/baru dalam UUID order dan menyentuh updated_at saat referensi ditambahkan atau dipindah. Row lock saja tidak melindungi history checks dari stale REPEATABLE READ snapshots; row-version write membuat writer lama gagal serialization. Snapshot/status updates dengan scheduleId sama tidak mengubah snapshot.

Schedule dengan appointment CONFIRMED tidak boleh dipindah, ditutup, atau dihapus. Schedule dengan history tidak boleh diubah doctor/waktunya atau dihapus. History mencakup references appointment dan old/new schedule dalam audit; karena itu slot lama reschedule tetap terlindungi setelah current appointment berpindah. Audit insert mengunci dan menyentuh slots terkait; audit update/delete selalu ditolak.

Locks dalam triggers tetap dapat mengalami deadlock pada operasi lintas beberapa resources. Service tahap 5/6 wajib mengikuti lock order yang konsisten dan bounded retry untuk SQLSTATE 40P01/40001; unique/exclusion conflicts tidak diretry sebagai transient success. Integritas database tetap terjaga ketika satu transaksi diabort.

## Privileges dan tanggung jawab application

Migration account memiliki ownership/DDL serta izin extension. Runtime role bukan superuser dan tidak memiliki CREATE DATABASE/ROLE, schema CREATE, atau akses _prisma_migrations. Runtime boleh CRUD tables utama, SELECT/INSERT/UPDATE appointments, dan SELECT/INSERT audit; DELETE appointment dan UPDATE/DELETE audit tidak diberikan.

Provisioning hanya untuk database project, dengan runtime role khusus; script menolak repurpose role yang sudah memiliki superuser/createdb/createrole. Password utility statements di-escape melalui PostgreSQL format %I/%L, tidak ditempel dari input mentah atau dicatat.

Profile trigger memastikan role sesuai dan satu profile per user melalui unique FK. Keharusan setiap patient/doctor account selesai dibuat bersama profil diterapkan dalam auth/provisioning transaction tahap 3/4; database mengizinkan user tanpa profil sementara. Account active checks, future-time cutoff, lifecycle transitions, serta audit-write-per-operation tetap menjadi business logic tahap berikutnya.

BOOKED tetap redundancy yang dijaga service transactions pada tahap 5/6. Direct SQL test inserts hanya menguji constraints dan tidak menyatakan BOOKED consistency sudah diimplementasikan. scripts/check-slot-consistency.sql adalah diagnostic read-only untuk layanan nanti.

## Error boundary

databaseConflict memakai native PostgreSQL constraint property atau structured Prisma P2002 model/target. Constraint snapshot/internal dan error yang tak dikenal tidak dipetakan menjadi conflict bisnis. Prisma raw query P2010 yang hanya memiliki message tidak di-parse secara bebas. SECURITY INVOKER write_schedule/create_appointment/reschedule_appointment menyediakan structured constraint/SQLSTATE untuk integrity errors; caller melempar known business conflict agar outer transaction rollback. Shared databaseTransaction melakukan maksimal tiga total attempts pada native 40P01/40001, Prisma P2010 meta.code, atau P2034; business constraint failures tidak diretry. Handler hanya mempertahankan safe TRANSACTION_RETRY_EXHAUSTED pada explicit 503, tanpa SQL detail. Lihat [ADR lifecycle](../decisions/0006-appointment-lifecycle.md).

Referensi: [PostgreSQL btree_gist](https://www.postgresql.org/docs/15/btree-gist.html), [Prisma custom migrations](https://docs.prisma.io/docs/orm/v6/prisma-migrate/workflows/unsupported-database-features), dan [shadow database](https://docs.prisma.io/docs/orm/prisma-migrate/understanding-prisma-migrate/shadow-database).
