# MediSlot Healthcare Appointment Backend API

> **An appointment-booking backend and synthetic-data patient portal for a portfolio demonstration.**

[Patient portal](https://medislot-patient-web.vercel.app) · [API documentation](https://medislot-api-demo.vercel.app/api/docs) · [Docker quick start](#quick-start-dengan-docker) · [Checks and CI](#checks-dan-ci)

MediSlot supports doctor discovery, schedules, booking, rescheduling, cancellation, and appointment attendance. Its backend uses transactional database controls; notifications use a demonstration provider.

**Scope:** The online demo uses synthetic data and is not a clinical service. No real email or SMS is sent by the demo provider, and payments are outside the project scope. The existing verification notes distinguish API checks from browser checks.

**Stack:** NestJS · TypeScript · Prisma · PostgreSQL · Redis · Docker

Backend portfolio untuk doctor directory, schedules, booking, reschedule, cancellation, dan attendance lifecycle. Stack: NestJS, TypeScript, Prisma, PostgreSQL, Redis, Jest, Docker, serta optional RabbitMQ notification workers.

**Demo portofolio v1.0.0 tersedia online** dengan data sintetis. Ini bukan layanan klinik nyata. [Portfolio overview](PORTFOLIO.md), [changelog](CHANGELOG.md), dan [release notes historis](docs/releases/v1.0.0.md) menjelaskan scope backend; publikasi demo tidak berarti GitHub release sudah dibuat.

Implementasi tahap 1–9 tersedia. PostgreSQL menjaga booking/audit/outbox secara atomik dengan row locks, unique/exclusion constraints, dan bounded transaction retry. Notification menggunakan **demo provider**, tanpa mengirim email/SMS nyata. Payment sengaja dikeluarkan dari scope.

**Bukti CI:** [run commit `898204f`](https://github.com/Phonochron/medislot-api/actions/runs/47762983082) lulus untuk backend, portal pasien, dan core Compose. Lihat [Actions](https://github.com/Phonochron/medislot-api/actions) untuk run yang lebih baru. Profile container notification terpisah belum memiliki bukti end-to-end.

Mulai dari [portal pasien](https://medislot-patient-web.vercel.app), [arsitektur](docs/architecture/system.md), atau [panduan demo backend](docs/demo/BACKEND_DEMO.md).

Demo online menggunakan [Vercel dan Neon](docs/operations/VERCEL_NEON_DEMO.md): [portal pasien](https://medislot-patient-web.vercel.app), [Swagger](https://medislot-api-demo.vercel.app/api/docs), dan [health](https://medislot-api-demo.vercel.app/api/v1/health/live). [Laporan verifikasi publik](docs/testing/PUBLIC_DEMO.md) mencatat 12 pemeriksaan API dan alur pasien sintetis melalui API frontend; tampilan deployment publik belum diverifikasi langsung di browser pada run tersebut. Redis memakai fallback PostgreSQL dan notification workers belum dideploy.

## Portal pasien

Frontend pasien tersedia pada [frontend/](frontend/README.md), terpisah dari package backend. Desain memakai komponen bersama dan mendukung desktop/mobile. Alur tersedia: daftar/login, cari dokter, pilih jadwal, konfirmasi booking, riwayat/detail, reschedule, cancellation, dan profil pasien.

```powershell
npm ci --prefix frontend
npm --prefix frontend run dev
```

Buka <http://127.0.0.1:5173>. Secara default, proxy lokal terhubung ke backend demo Vercel/Neon; gunakan data sintetis. Token disimpan di memory sehingga refresh halaman memerlukan login kembali. Lihat [panduan frontend](frontend/README.md) dan [verifikasi browser berbasis fixture](docs/testing/PATIENT_WEB_VERIFICATION.md).

## Quick start dengan Docker

Runtime dipin ke Node.js **24.11.1**, NestJS **11**, Prisma **6.19.3**, PostgreSQL **17.6**, dan Redis **7.4.6**. Gunakan `.nvmrc`, exact dependency versions, dan lockfiles.

```powershell
npm ci
# Hanya jika .env belum tersedia; script tidak menimpa file existing:
node scripts/setup-env.mjs

docker compose up --build -d
```

Compose menerapkan migrations dan table-specific runtime grants sebelum API dimulai. API menggunakan role runtime; owner credential hanya untuk migration. `.env` berisi random credentials lokal dan tidak boleh dipublish. `.env.example` adalah template, bukan credential siap pakai.

| URL                                       | Kegunaan                                    |
| ----------------------------------------- | ------------------------------------------- |
| http://localhost:3000/api/docs            | Swagger UI; login lalu Authorize dengan JWT |
| http://localhost:3000/api/docs-json       | OpenAPI JSON                                |
| http://localhost:3000/api/v1/health/live  | Liveness proses                             |
| http://localhost:3000/api/v1/health/ready | PostgreSQL/Redis readiness                  |

Redis outage menghasilkan readiness **200/degraded** dan database fallback. PostgreSQL outage menghasilkan **503**. Swagger adalah dokumentasi API, bukan frontend pasien. Tidak ada default administrator/password; lihat bagian bootstrap.

Jangan reset database atau volume yang memiliki data. Mengubah POSTGRES_PASSWORD di `.env` tidak mengubah password pada volume yang sudah terinisialisasi. Compose ini untuk development/demo, bukan konfigurasi hosting production.

## Demo otomatis dan Swagger interaktif

```powershell
docker compose --profile backend-demo run --build --rm backend-demo
```

Demo membuat database sintetis baru, bootstrap admin dengan password acak, lalu menjalankan **22 HTTP steps**: provisioning, register/login, public directory, booking, conflict/ownership rejection, reschedule, cancellation, dan history. Tepat tiga outbox events diperiksa; cancellation ulang tidak menambah event. Data existing tidak diubah.

Tanpa Docker, ikuti [panduan native dan Swagger interaktif](docs/demo/BACKEND_DEMO.md). `npm run demo:backend` menggunakan owner `DEMO_DATABASE_URL` atau `TEST_DATABASE_URL` pada namespace `medislot*_test` dan tidak mengubah database input. API demo memakai port loopback acak; API development yang sudah berjalan tetap tersedia.

Result tersanitasi: `.demo-output/latest.json`. Dengan `DEMO_INTERACTIVE=true`, private login details tersedia pada `.demo-output/session.json`; jangan share/commit file tersebut. Kedua file diabaikan Git. [Sample result](docs/demo/sample-result.json) berisi bukti run lokal yang sudah diperiksa tanpa credentials/tokens.

## Development native

```powershell
npm ci
npm run prisma:generate
npm run db:migrate
npm run db:provision
npm run start:dev
```

Sediakan `.env` privat dengan PostgreSQL/Redis yang dapat dijangkau. CLI migration/provision memakai MIGRATION_DATABASE_URL bila tersedia; aplikasi memakai DATABASE_URL role runtime. Migration owner perlu CREATE ROLE/schema/extension privileges. `DB_RUNTIME_ROLE` default `medislot_app`; `DB_RUNTIME_PASSWORD` harus non-placeholder, URL-safe, minimal 24 karakter.

Pada workspace Windows yang sudah disiapkan, `npm run build` lalu `npm run start:native` memakai `.env` dan `.env.native`, database `medislot_local` pada loopback 55432, API pada **localhost:3100**. Cluster harus sudah berjalan. Ini environment lokal yang tersedia, bukan setup portable checkout baru. Private override tidak menjadi deliverable repository.

## Database, bootstrap, dan seed

```powershell
npm run db:migrate
npm run db:provision
```

Tujuh versioned migrations mencakup schema, `btree_gist`, exclusion constraints, snapshots/history guards, write helpers, dan notification outbox. Jangan menggunakan `prisma db push` atau mengedit migration yang sudah diterapkan. Prisma tetap dipakai untuk CRUD/transactions; parameterized raw SQL menangani row locks dan PostgreSQL features khusus. Lihat [ERD dan database decisions](docs/architecture/database.md).

Bootstrap admin: set BOOTSTRAP_ADMIN_EMAIL dan BOOTSTRAP_ADMIN_PASSWORD melalui environment privat, lalu `npm run db:seed:admin`. Bcrypt cost 12; script menolak jika admin sudah ada dan tidak menimpa akun lama. Hapus bootstrap variables dari shell setelah selesai.

`npm run db:seed:demo` membutuhkan NODE_ENV bukan production dan ALLOW_DEMO_SEED=true. Seed membuat profil sintetis serta hingga empat slot per hari untuk 14 hari mulai besok. Jalankan kembali untuk memperbarui rentang; slot yang sudah ada, termasuk yang dipesan, tidak diubah. Seed tidak berjalan otomatis dan menolak production. [Setup demo hosted](docs/operations/VERCEL_NEON_DEMO.md) menyediakan provisioning terpisah yang harus dijalankan dan diverifikasi secara eksplisit. Password profil seed dibuat acak dan tidak dicetak; pengunjung dapat mendaftar sebagai pasien dengan data sintetis. Gunakan demo runner untuk skenario backend yang dapat dicoba ulang.

## Kontrak API

| Bagian                                        | Dokumentasi                                  |
| --------------------------------------------- | -------------------------------------------- |
| Register/login, JWT, permissions              | [Authentication](docs/api/authentication.md) |
| Doctor, patient, speciality, schedule         | [Core domain](docs/api/core-domain.md)       |
| Booking, cancellation, reschedule, attendance | [Appointments](docs/api/appointments.md)     |
| Structured error codes                        | [Error catalogue](docs/api/errors.md)        |

Routes terlindungi secara default; account role/isActive dibaca dari PostgreSQL setiap protected request. Private appointment di luar ownership menghasilkan 404, role failure 403. Doctor terkait boleh membaca reason; public selectors tidak mengambil private email/license/patient reason.

Booking menjaga satu CONFIRMED appointment per slot dan tidak ada patient/doctor overlap. Reschedule ke doctor yang sama memperbarui snapshot dan melepaskan slot asal secara atomik. Cancellation memerlukan reason dan hanya sebelum startTime; repeat tidak melepaskan booking baru. COMPLETED/NO_SHOW ditetapkan doctor terkait/admin setelah endTime. Audit/outbox ditulis dalam transaksi yang sama; broker/provider failure tidak membatalkan appointment committed.

Redis mencache metadata publik dengan TTL pendek; occupancy, private records, principal/isActive dan availability tetap membaca database. Global limiter 100 requests/minute per IP per route; register 5, login 10. Limiter per-process, bukan distributed quota. JWT berlaku 15 menit secara default; refresh token/password reset belum tersedia.

## Notification opsional

```powershell
docker compose --profile notifications up --build -d
```

`services/notification-service` memiliki dependencies/lockfile, tests dan Dockerfile sendiri. Publisher memakai backend outbox-only role; consumer memakai database notification terpisah dengan limited runtime role. RabbitMQ durable queues, publisher confirms, manual ack, stable event IDs, inbox deduplication, leases/retries/backoff dan DLQ mendukung at-least-once delivery.

Default provider **demo** hanya mencatat receipt. Tanpa workers, outbox PENDING tetap disimpan untuk diproses kemudian; API tidak bergantung pada broker. Setup, status dan replay: [notification runbook](docs/operations/notifications.md), [ADR 0009](docs/decisions/0009-notification-outbox.md), [verification](docs/testing/NOTIFICATION_VERIFICATION.md).

## Checks dan CI

```powershell
npm run prisma:validate
npm run format:check
npm run lint
npm run typecheck
npm run release:check
npm test
npm run test:demo
npm run build
```

PostgreSQL integration/MVP tests memerlukan dedicated owner TEST_DATABASE_URL pada `medislot*_test`, runtime role/password test, migrations dan grants. Jalankan `npm run test:mvp` untuk combined coverage gates: minimal 70% pada keempat metrics global dan setiap business service. Tanpa test DB, gunakan unit/HTTP suite `npm test`.

```powershell
npm run db:verify-migrations
npm run test:notifications
npm run test:bench
```

`TEST_REDIS_URL` harus menggunakan Redis DB15; `TEST_RABBITMQ_URL` mengaktifkan real broker suite. Suite ini di-skip bila URL tidak diberikan dan gagal bila configured dependency unavailable. Notification package perlu `npm ci --prefix services/notification-service` terlebih dahulu. Tests memakai data sintetis tanpa reset/drop database existing.

CI menjalankan quality, real PostgreSQL/Redis/RabbitMQ suites, fresh migration/seed replay, coverage, build, dan core Compose. Periksa hasil CI untuk setiap commit sebelum mengandalkannya. Benchmark reports historis mencantumkan hardware/dataset/cache condition; angka sebelum outbox tidak disebut performance versi terbaru.

## Struktur dan maintenance

```text
src/
  modules/          auth, users, doctors, patients, specialities, schedules, appointments
  common/           auth, validation, filters, interceptors, HTTP/OpenAPI contracts
  config/           environment validation, application/Swagger setup
  infrastructure/   database, cache, logging, health
prisma/             schema, SQL migrations, separate admin/demo seeds
services/notification-service/  independent publisher/consumer application
scripts/demo/       isolated fixture, HTTP transcript, journey, notification inspection
scripts/            migration/provisioning and verification tools
test/               unit/HTTP helpers, integration, concurrency, E2E
benchmarks/         workloads and measured reports
docs/               requirements, architecture, decisions, API, demo, operations, verification
```

Controllers menerjemahkan DTO/actor ke service. Domain service menjaga business rules; transaction helpers menerima transaction client yang sama. Database constraints melindungi invariant ketika satu jalur kode salah. Tests menggunakan `@jest/globals` eksplisit dan `injectGlobals:false`; jangan menjalankan `.spec.ts` langsung dengan Node.

[PRD v1.2](docs/requirements/Healthcare_Appointment_Backend_PRD_v1.2.md), [implementation plan](docs/IMPLEMENTATION_PLAN.md), dan [security review](docs/testing/SECURITY.md) menyimpan scope serta trade-offs. Advisory dependency belum seluruhnya diselesaikan; CI hijau tidak berarti dependency audit bersih. Data medis nyata memerlukan security, operasional, dan tinjauan kepatuhan terpisah.
