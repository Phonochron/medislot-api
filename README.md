# MediSlot Healthcare Appointment Backend API

Backend portfolio untuk doctor directory, schedules, booking, reschedule, cancellation, dan attendance lifecycle. Stack: NestJS, TypeScript, Prisma, PostgreSQL, Redis, Jest, Docker, serta optional RabbitMQ notification workers.

**Kandidat release portofolio v1.0.0** disiapkan lokal; belum dipublish. [Portfolio overview](PORTFOLIO.md), [changelog](CHANGELOG.md), [release notes](docs/releases/v1.0.0.md), dan [release verification](docs/releases/VERIFICATION.md) merangkum hasil serta batasnya.

Implementasi tahap 1–9 tersedia. PostgreSQL menjaga booking/audit/outbox secara atomik dengan row locks, unique/exclusion constraints, dan bounded transaction retry. Notification menggunakan **demo provider**, tanpa mengirim email/SMS nyata. Payment sengaja dikeluarkan dari scope.

**Bukti terbaru pada commit `d23d7b9`:** [GitHub CI](https://github.com/Phonochron/medislot-api/actions/runs/37646645981) lulus: **196 tests MVP**, notification integration, Redis/RabbitMQ, build, migration/seed replay, fresh core Docker Compose, serta demo **22 HTTP steps dan 3 notification receipts**. Kedua job tidak memiliki annotations. Ini bukti dari CI; Docker Desktop lokal masih tidak dapat start. Profile notification terpisah belum memiliki end-to-end container evidence.

Mulai dari [demo backend](docs/demo/BACKEND_DEMO.md), [laporan finalisasi](docs/testing/FINALIZATION_VERIFICATION.md), atau [arsitektur](docs/architecture/system.md). Commit di atas mencakup finalisasi/demo dan perbaikan workflow/test; persiapan deployment berikutnya memiliki verifikasi lokal tersendiri dan masih menunggu CI baru.

Demo online: [Swagger](https://medislot-api-demo.vercel.app/api/docs) dan [health](https://medislot-api-demo.vercel.app/api/v1/health/live), menggunakan [Vercel Hobby + Neon Free](docs/operations/VERCEL_NEON_DEMO.md). Database Neon `medislot-demo` memiliki migrasi, role runtime terbatas, dan data sintetis. Verifikasi cloud lulus **11 pemeriksaan endpoint publik**, rendering Swagger di browser, dan **21 langkah authenticated**; lihat [bukti deployment](docs/testing/CLOUD_DEMO_VERIFICATION.md). Redis memakai fallback PostgreSQL dan notification workers belum dideploy. [Konfigurasi Render sebelumnya](docs/operations/RENDER_NEON_DEMO.md) tetap tersedia, tetapi pembuatan service Free ditolak karena akun meminta payment info.

## Portal pasien

Frontend pasien tersedia pada [frontend/](frontend/README.md), terpisah dari package backend. Desain memakai komponen bersama dan mendukung desktop/mobile. Alur tersedia: daftar/login, cari dokter, pilih jadwal, konfirmasi booking, riwayat/detail, reschedule, cancellation, dan profil pasien.

```powershell
npm ci --prefix frontend
npm --prefix frontend run dev
```

Buka <http://127.0.0.1:5173>. Secara default, proxy lokal terhubung ke backend demo Vercel/Neon; gunakan data sintetis. Frontend belum dipublish online. Token disimpan di memory sehingga refresh halaman memerlukan login kembali. Lihat [hasil verifikasi frontend](docs/testing/PATIENT_WEB_VERIFICATION.md).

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

CI menjalankan quality, real PostgreSQL/Redis/RabbitMQ suites, fresh migration/seed replay, coverage, build, dan core Compose. Finalisasi menambahkan demo checks dan sanitized artifact; hasil CI untuk perubahan baru tetap perlu diverifikasi. Benchmark reports historis mencantumkan hardware/dataset/cache condition; angka sebelum outbox tidak disebut performance versi terbaru.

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

[PRD v1.2](docs/requirements/Healthcare_Appointment_Backend_PRD_v1.2.md), [implementation plan](docs/IMPLEMENTATION_PLAN.md), dan [security review](docs/testing/SECURITY_REVIEW.md) menyimpan scope serta trade-offs. Advisory dependency yang tercatat belum seluruhnya diselesaikan; CI hijau tidak berarti dependency audit bersih. Production release memerlukan packaging/security dan operational review sesuai target hosting. Deployment, data medis nyata, frontend, dan release GitHub tidak dilakukan oleh finalisasi/demo ini.
