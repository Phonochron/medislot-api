# MediSlot Healthcare Appointment Backend API

Backend portfolio untuk doctor directory, schedule, appointment booking, cancellation, dan reschedule. Target stack: NestJS, TypeScript, Prisma, PostgreSQL, Redis, Jest, dan Docker.

Status saat ini: tahap 1 sampai 8 mempunyai implementasi: Foundation, database, Authentication, Core Domain, booking/cancellation, reschedule, dan terminal attendance. Appointment mutations, slot occupancy, snapshot, dan audit disimpan secara atomik dengan PostgreSQL constraints/row locks serta bounded transient retry. Swagger dan verification tooling tersedia; full acceptance MVP masih menunggu verifikasi Redis asli dan fresh Docker stack. Lihat [MVP verification](docs/testing/MVP_VERIFICATION.md). Folder kosong untuk tahap berikutnya menggunakan `.gitkeep`.

## Menjalankan Foundation

Runtime yang dipin adalah Node.js 24.11.1 (`.nvmrc` dan Dockerfile), NestJS 11, dan Prisma 6.19.3. Dependencies memakai exact versions dan package-lock.json. Prisma 6 dipertahankan untuk CommonJS client yang sederhana; upgrade major harus disertai ADR dan verifikasi migration/raw SQL sebelum domain diperluas.

```powershell
npm ci
node scripts/setup-env.mjs
npm run prisma:generate
```

Setup script membuat `.env` dengan JWT secret dan PostgreSQL password acak, serta tidak menimpa `.env` yang sudah ada. `.env.example` hanya template dan JWT placeholder sengaja ditolak oleh startup. Jangan commit `.env`. Windows menggunakan ACL filesystem untuk proteksi file; permission mode pada script terutama berlaku pada sistem POSIX.

Dengan Docker Desktop berjalan:

```powershell
docker compose up -d postgres redis
docker compose run --rm migrate
npm run start:dev
```

Untuk menjalankan seluruh stack:

```powershell
docker compose up --build
```

API: `http://localhost:3000/api/v1/health/live` dan `http://localhost:3000/api/v1/health/ready`. Liveness hanya memeriksa proses. Readiness menghasilkan 503 ketika PostgreSQL unavailable; Redis outage menghasilkan 200 dengan status degraded jika PostgreSQL sehat.

Pada workspace Windows ini tersedia alternatif native: database development `medislot_local` pada cluster project `.local-db/cluster`, port 55432, dengan runtime role terpisah. Credential override disimpan di `.env.native` yang diabaikan Git; `.env` untuk setup Docker tetap dipertahankan. Jalankan `npm run build`, kemudian `npm run start:native` setelah cluster berjalan. API native memakai `http://localhost:3100/api/v1` karena port 3000 telah digunakan proses lain saat setup. Script ini memerlukan Node yang mendukung `--env-file` dan kedua file environment lokal tersedia. Tanpa Redis, API authentication tetap berjalan dan readiness berstatus degraded.

Untuk menyalakan kembali cluster project pada mesin ini:

```powershell
& 'C:\Program Files\PostgreSQL\17\bin\pg_ctl.exe' -D '.local-db/cluster' -l '.local-db/postgres.log' -o '-p 55432 -h 127.0.0.1' -w start
npm run start:native
```

Cluster native ini hanya untuk development lokal, memakai trust authentication pada loopback, dan tidak ditujukan untuk production. `start:native` tidak membuat cluster atau melakukan migration otomatis; provisioning/migrations pada `medislot_local` sudah dijalankan di workspace ini. Instalasi baru mengikuti setup Docker di atas.

Compose menjalankan migration job dan provisioning runtime role sebelum API dimulai. API hanya menerima credential `medislot_app`; migration job memakai owner account. Readiness memeriksa koneksi serta keberadaan tables/index/constraints inti. Compose tetap ditujukan untuk local development, bukan production hosting.

Untuk `.env` dari Foundation lama, jalankan `node scripts/setup-database-env.mjs` sekali. Script mempertahankan owner credential sebagai MIGRATION_DATABASE_URL, menambahkan runtime password bila belum ada, dan mengubah DATABASE_URL ke role runtime. Credential values tidak dicetak. Script tersebut sudah dijalankan pada workspace ini.

Jangan reset volume/database yang sudah memiliki data. Migration owner harus mempunyai izin extension/schema DDL; runtime role tidak menjadi owner. `btree_gist` dibuat melalui migration sehingga replay di fresh/shadow database tetap menyertakannya.

## Database dan seed

```powershell
npm run db:migrate
npm run db:provision
```

CLI migration dan provisioning memakai MIGRATION_DATABASE_URL bila tersedia; aplikasi dan seeds memakai DATABASE_URL. `db:provision` memakai DB_RUNTIME_PASSWORD dan default role `medislot_app`; role khusus lain dapat diberikan melalui DB_RUNTIME_ROLE. Password runtime harus URL-safe, non-placeholder, minimal 24 karakter. Provisioning memerlukan migration account yang berwenang membuat role; pada provider managed, DBA dapat membuat role tersebut lebih dahulu dan grants ditinjau sesuai kebijakan provider.

Admin bootstrap bersifat manual: set BOOTSTRAP_ADMIN_EMAIL dan BOOTSTRAP_ADMIN_PASSWORD melalui environment privat lalu jalankan `npm run db:seed:admin`. Tidak ada credential default. Script menolak jika admin sudah ada, menggunakan bcrypt cost 12, dan tidak mengubah account lama. Hapus environment bootstrap dari shell setelah selesai; jangan menambahkan nilainya ke dokumentasi atau command history publik.

Demo seed hanya untuk synthetic data: NODE_ENV bukan production dan ALLOW_DEMO_SEED=true, lalu `npm run db:seed:demo`. Password demo acak tidak dicetak, sehingga seed tidak menciptakan shared default login. Seed tidak otomatis dijalankan pada startup.

Desain relasi, lock/snapshot protocol, dan batas ORM terdapat di [database architecture](docs/architecture/database.md). Invariant BOOKED dijaga oleh transaksi appointment dan integration tests; diagnostic tersedia di scripts/check-slot-consistency.sql.

## PostgreSQL integration tests

Integration suite membutuhkan database terpisah dengan nama `medislot*_test`. Set MIGRATION_DATABASE_URL dan TEST_DATABASE_URL ke owner database test, DB_RUNTIME_ROLE ke `medislot_test_app`, serta DB_RUNTIME_PASSWORD privat untuk role test. Jalankan `npm run db:migrate`, `npm run db:provision`, kemudian `npm run test:integration`.

Tests membuat synthetic fixtures tanpa TRUNCATE/reset atau menghapus database. Jangan menggunakan development/production database. Foundation unit/HTTP tests tetap berjalan melalui `npm test` tanpa dependency nyata. Integration suite terpisah dan fail closed bila TEST_DATABASE_URL tidak diberikan.

CI memuat PostgreSQL disposable service, migration/provisioning, dan integration suite. Hasil tests lokal tersedia pada laporan verifikasi; status run GitHub dapat dilihat pada tab Actions repository.

Password pada `.env` tidak boleh diganti untuk volume PostgreSQL yang sudah terinisialisasi tanpa memperbarui database credential. Docker environment variables tidak mengubah password account di volume lama. Jangan menghapus volume yang berisi data hanya untuk menyelesaikan masalah credential.

## Pemeriksaan kualitas

```powershell
npm run prisma:validate
npm run format:check
npm run lint
npm run typecheck
npm test
npm run build
node scripts/smoke-http.mjs
```

Smoke test membutuhkan `.env` valid dan port 3107 kosong. Script menjalankan hasil build sementara, memeriksa HTTP liveness/readiness, lalu menghentikan prosesnya. Readiness 503 diterima sebagai bukti controlled dependency failure, bukan keberhasilan koneksi database.

Foundation HTTP tests memakai dependency probe stubs untuk memverifikasi aplikasi tanpa PostgreSQL/Redis nyata. Authentication integration tests menjalankan HTTP Nest dengan PostgreSQL nyata dan role runtime terbatas. Environment tests tidak membaca `.env` pribadi. Tests menggunakan config HTTP yang sama dengan runtime, termasuk parser limit 32 KiB, whitelist DTO, CORS, Helmet, envelope, exception filter, dan request correlation.

Test files mengimpor `describe`, `it`, `expect`, hooks, dan mock API secara eksplisit dari `@jest/globals` (versi dipin sesuai Jest). `injectGlobals: false` memastikan test tidak bergantung pada ambient globals editor. Jalankan tests melalui `npm test`; file `.spec.ts` tidak dijalankan langsung dengan Node. Jika editor masih menampilkan error setelah dependencies dipasang melalui `npm ci`, restart TypeScript server dan buka folder project ini sebagai workspace.

Rate limiter memakai memory per process dengan baseline 100 requests per minute per IP per route; register dibatasi 5 dan login 10. Health routes dikecualikan. Redis outage tidak memengaruhinya. Batas ini belum terdistribusi lintas instances. Express trust proxy tidak diaktifkan sembarangan agar forwarded headers tidak dapat dipakai untuk bypass.

## Authentication

API payload, permission, dan error codes tersedia di [Authentication API](docs/api/authentication.md). Keputusan security dan trade-offs tersedia di [ADR Authentication](docs/decisions/0003-authentication.md). Route terlindungi secara default; register/login/health dan public Core Domain reads memakai explicit public decorator. Setiap protected request membaca role dan isActive dari database tanpa cache. PasswordHash tidak dimuat pada response profil/list.

## Core Domain

Directory doctor, speciality list, dan doctor schedules dapat dibaca tanpa login. Public responses tidak mengambil email, license, patient identity, atau appointment reason. Admin menyediakan doctor dan mengelola speciality; doctor/patient mengelola profil masing-masing. Schedule mutations memakai transaksi/row locks dan database constraints, dengan konflik overlap/history diterjemahkan ke code PRD.

Kontrak lengkap: [Core Domain API](docs/api/core-domain.md), [ADR schedule writes](docs/decisions/0004-core-domain.md), dan [laporan tahap 4](docs/testing/CORE_DOMAIN_VERIFICATION.md). Setelah update source, jalankan migration dan build sebelum restart API. Readiness sekarang juga memeriksa fungsi `write_schedule` dari migration tahap 4.

## Booking dan cancellation

POST `/appointments` untuk patient sendiri atau admin atas nama patient; GET `/appointments/me` untuk patient/doctor sendiri, GET `/appointments` khusus admin, dan GET `/appointments/:id` bagi pemilik/doctor terkait/admin. PATCH `/appointments/:id/cancellation` memerlukan reason 1–500 karakter sebelum startTime. Cancellation ulang tidak menambah audit dan tidak melepaskan slot yang sudah dibooking kembali. Private reason hanya tersedia bagi pihak berwenang.

Kontrak/payload: [Appointment API](docs/api/appointments.md). Lock, database clock, structured constraint mapping, dan audit transaction: [ADR 0005](docs/decisions/0005-booking-cancellation.md). Bukti 20 concurrent clients dan rollback: [laporan tahap 5](docs/testing/BOOKING_CANCELLATION_VERIFICATION.md). [Reconciliation SQL](docs/operations/appointment-reconciliation.sql) mendeteksi occupancy drift tanpa automatic repair. Jalankan migration kelima sebelum build/restart; readiness memeriksa fungsi `create_appointment`. Tidak ada dependency baru.

## Reschedule dan lifecycle

PATCH `/appointments/:id/reschedule` menerima scheduleId target untuk patient pemilik/admin; doctor tidak dapat reschedule. Target harus doctor sama, AVAILABLE, mendatang, dan tidak overlap dengan appointment lain milik patient yang sama. Appointment asal juga harus belum dimulai. Snapshot berubah melalui trigger, old slot dilepas, target BOOKED, dan audit RESCHEDULED commit bersama. Konflik target mempertahankan booking lama. Same-slot request adalah no-op dengan validasi state/cutoff/participants tetap berlaku.

PATCH `/appointments/:id/status` menerima COMPLETED atau NO_SHOW dari doctor terkait/admin pada/setelah endTime. Terminal repeat yang sama tidak menambah audit; transisi ke terminal berbeda ditolak. Slot historis tetap BOOKED. Appointment/schedule transactions memakai maksimal tiga attempts untuk deadlock/serialization; business conflict tidak diretry dan exhaustion menghasilkan 503 TRANSACTION_RETRY_EXHAUSTED.

Lihat [ADR 0006](docs/decisions/0006-appointment-lifecycle.md) dan [laporan tahap 6](docs/testing/APPOINTMENT_LIFECYCLE_VERIFICATION.md). Terapkan migration keenam sebelum build/restart; readiness memeriksa `reschedule_appointment`. Helpers lock, clock, audit, dan retry dipakai bersama agar mutation paths konsisten; tidak ada dependency baru.

Logs menggunakan JSON ConsoleLogger, requestId yang dibuat server, method, status, dan duration. URL/query/body/headers serta error messages tak terkontrol tidak dicatat. PostgreSQL probe error tidak membocorkan connection string. Cache-Control default no-store menjaga private responses; cache-aside Redis tahap 7 hanya menyimpan metadata publik. Detail TTL, invalidation, timeout, dan batas staleness ada di [ADR Cache](docs/decisions/0007-metadata-cache.md); hasil aktual dan batas validasi Redis lokal ada di [Cache Verification](docs/testing/CACHE_RELIABILITY_VERIFICATION.md). HTTP logs juga menyimpan event dan route template.

Hasil terbaru tersedia di [Database verification](docs/testing/DATABASE_VERIFICATION.md). [Foundation verification](docs/testing/FOUNDATION_VERIFICATION.md) merupakan snapshot tahap 1. Blueprint berikut menunjukkan penempatan project; seluruh controller/service MVP domain tersedia.

Spesifikasi terbaru: [PRD versi 1.2](docs/requirements/Healthcare_Appointment_Backend_PRD_v1.2.md). Payment Service dan payment status dari brief awal sengaja dikeluarkan dari MVP untuk memusatkan implementasi pada integritas appointment. Notification tetap menjadi extension setelah MVP stabil.

Urutan pengerjaan dan kriteria selesai: [Tahapan implementasi](docs/IMPLEMENTATION_PLAN.md). Rencana mencakup delapan tahap MVP dan satu extension notification opsional.

## Struktur project

```text
.
├── src/
│   ├── main.ts                         # Foundation tersedia
│   ├── app.module.ts                   # Foundation tersedia
│   ├── modules/
│   │   ├── auth/
│   │   │   ├── dto/
│   │   │   ├── guards/
│   │   │   └── strategies/
│   │   ├── users/dto/
│   │   ├── doctors/dto/
│   │   ├── patients/dto/
│   │   ├── specialities/dto/
│   │   ├── schedules/dto/
│   │   └── appointments/dto/
│   ├── common/
│   │   ├── decorators/
│   │   ├── guards/
│   │   ├── filters/
│   │   ├── interceptors/
│   │   ├── pipes/
│   │   └── dto/
│   ├── config/
│   └── infrastructure/
│       ├── database/
│       ├── cache/
│       ├── logging/
│       └── health/
├── prisma/
│   ├── schema.prisma                   # Foundation tersedia
│   ├── migrations/
│   └── seeds/
├── test/
│   ├── integration/
│   │   └── concurrency/
│   ├── e2e/
│   ├── fixtures/
│   └── helpers/
├── benchmarks/
│   ├── scenarios/
│   └── reports/
├── docs/
│   ├── architecture/
│   ├── api/
│   ├── decisions/
│   ├── requirements/
│   └── testing/
├── scripts/
├── .github/
│   └── workflows/
├── .env.example                        # Foundation tersedia
├── Dockerfile                          # Foundation tersedia
├── compose.yaml                        # Foundation tersedia
├── nest-cli.json                        # Foundation tersedia
├── package.json                         # Foundation tersedia
├── tsconfig.json                        # Foundation tersedia
└── README.md
```

File bertanda `Foundation tersedia` sudah dibuat. Domain models dan migrations Prisma kini tersedia dari tahap 2. Konfigurasi runtime ditempatkan pada root agar Nest CLI, package manager, dan Docker mudah digunakan.

## Konvensi feature module

Setiap feature menggunakan pola sederhana berikut setelah implementasi dimulai:

```text
appointments/
├── appointments.module.ts
├── appointments.controller.ts
├── appointments.service.ts
├── appointments.service.spec.ts
└── dto/
    ├── create-appointment.dto.ts
    ├── cancel-appointment.dto.ts
    ├── reschedule-appointment.dto.ts
    ├── update-appointment-status.dto.ts
    └── appointment-query.dto.ts
```

Controller menangani HTTP, DTO dan permission entry point; service menangani business rules dan transaksi. Unit tests ditempatkan di samping service yang diuji. DTO dibuat sesuai kebutuhan endpoint, bukan berdasarkan seluruh kolom database.

Prisma menyediakan model persistence melalui `prisma/schema.prisma`; tidak diperlukan folder `entities` yang menduplikasi generated Prisma models. Domain types atau policy helper ditambahkan di module terkait jika diperlukan. Jangan membuat generic repository layer yang hanya membungkus seluruh method Prisma.

## Tanggung jawab module

| Lokasi | Tanggung jawab |
| --- | --- |
| `modules/auth` | Registrasi patient, login, JWT strategy, authentication guard, dan account-active validation. |
| `modules/users` | Account dan role, profil umum, serta administrasi deactivation. |
| `modules/doctors` | Profil doctor, directory, filter speciality dan availability. |
| `modules/patients` | Profil patient dan akses data patient sesuai ownership. |
| `modules/specialities` | Directory dan pengelolaan speciality oleh admin. |
| `modules/schedules` | Slot doctor, validation waktu, overlap, dan pengelolaan availability. |
| `modules/appointments` | Booking, cancellation, reschedule, terminal states, audit, serta koordinasi transaksi dan locks. |
| `common` | Komponen HTTP lintas feature: role decorator/guard, current-user decorator, exception filter, response interceptor, dan pagination DTO. |
| `config` | Typed configuration, environment validation, serta konfigurasi aplikasi/database/cache/JWT. |
| `infrastructure/database` | Prisma module/service, connection lifecycle, dan dukungan persistence lintas feature. |
| `infrastructure/cache` | Redis client, cache-aside helpers, entity invalidation, TTL, timeout, dan fallback. |
| `infrastructure/logging` | Structured logger dan request correlation tanpa data sensitif. |
| `infrastructure/health` | Liveness, readiness PostgreSQL, serta degraded status Redis. |

Authentication guard berada dalam auth karena bergantung pada JWT dan account validation. Role guard ditempatkan di common karena digunakan lintas feature. Ownership checks tetap dalam feature service agar aturan domain tidak tersembunyi dalam guard generik.

## Transaksi dan audit

Appointment service menjadi entry point transaksi booking, cancellation, dan reschedule. Audit appointment disimpan dalam transaksi yang sama, di dalam feature appointments. Helper yang melakukan query di dalam transaksi menerima Prisma transaction client agar tidak membuka koneksi atau transaksi terpisah.

Partial unique index untuk active booking, exclusion constraints untuk overlap doctor dan patient, serta extension `btree_gist` berada di versioned Prisma migrations. Appointment menyimpan snapshot startTime/endTime dari schedule; database trigger mengisi dan menjaga snapshot saat reschedule. Waktu dan doctor schedule dengan history menjadi immutable. Lock tetap digunakan untuk mengoordinasikan transaksi, tetapi database menolak patient overlap tanpa bergantung pada lock Patient.

Prisma dipertahankan untuk CRUD, relations, dan transactions. Row locking memakai parameterized `$queryRaw` pada transaction client; exclusion constraints, triggers, dan extension memakai manual SQL migrations. Partial indexes tersedia pada dokumentasi Prisma saat ini melalui preview feature, tetapi MVP menggunakan migration SQL manual agar tidak bergantung pada preview. Versi ORM harus dipin dan diverifikasi saat foundation.

`Schedule.status = BOOKED` tetap disimpan sebagai redundancy yang disengaja, dijaga oleh transaksi dan diuji pada semua mutation paths. `isActive` dibaca dari PostgreSQL setiap protected request tanpa cache. Redis MVP hanya mencache doctor detail, speciality list, dan sebagian directory queries dengan TTL pendek; schedule serta directory dengan filter availability langsung memakai PostgreSQL. Tidak ada namespace versioning pada MVP.

## Tests dan benchmark

Unit tests menggunakan file `*.spec.ts` di samping implementation. `test/integration` menguji service dengan PostgreSQL nyata; `test/integration/concurrency` membuktikan slot uniqueness, patient overlap, dan atomic reschedule. `test/e2e` menguji HTTP flow, authentication, permissions, DTO, serta response contract.

`test/helpers` berisi database setup/cleanup dan test application factory. `test/fixtures` hanya berisi synthetic data. Test database harus terpisah dari development dan production; mock database tidak dianggap bukti concurrency safety.

`benchmarks/scenarios` menyimpan workload benchmark dan `benchmarks/reports` menyimpan hasil terukur beserta dataset, hardware, concurrency, cache condition, throughput, serta P95. Jangan menyimpan target PRD sebagai hasil benchmark.

## Dokumentasi dan tooling

`docs/architecture` menyimpan ERD, diagram, dan transaction flow; `docs/api` menyimpan pedoman kontrak API; `docs/decisions` menyimpan Architecture Decision Records; `docs/testing` menjelaskan acceptance verification.

`prisma/seeds` memisahkan bootstrap admin dari synthetic demo data. `scripts` menyimpan automation setup dan verification. `.github/workflows` disiapkan untuk CI lint, typecheck, tests, dan build; workflow baru dibuat saat commands tersebut sudah tersedia.

## Extension notification

Tahap 9 menyediakan transactional outbox pada audit appointment dan worker RabbitMQ terpisah dalam `services/notification-service`. Publisher dan consumer memakai package/lockfile serta Dockerfile sendiri. Demo provider mencatat receipt tanpa mengirim email/SMS nyata. API tidak memerlukan RabbitMQ untuk startup atau booking.

Outbox mengikuti transaksi appointment. Event IDs, leases, bounded retries/backoff, durable inbox, publisher confirms dan DLQ menangani crash/replay. Profile Compose `notifications` mengaktifkan worker; tanpa profile, event tetap tersimpan untuk diproses kemudian. [Runbook](docs/operations/notifications.md), [ADR](docs/decisions/0009-notification-outbox.md), dan [verification report](docs/testing/NOTIFICATION_VERIFICATION.md) menjelaskan setup serta batasnya. Pengujian RabbitMQ/Docker penuh masih pending lokal; tahap 9 dibuka atas permintaan pengguna.


## Verifikasi MVP (tahap 8)

Setelah restart build terbaru, Swagger UI tersedia di `/api/docs`, JSON di `/api/docs-json`, dan API di `/api/v1`. Tombol Authorize menggunakan JWT login; UI tidak menyimpan token setelah reload. Payload, role, pagination, nullable fields, timestamps, dan error catalogue ada pada document yang sama. Public routes tidak memerlukan token; detail private di luar ownership tetap 404. Swagger bersifat dokumentasi lokal, bukan frontend pasien.

```powershell
npm run format:check
npm run lint
npm run typecheck
npm run test:bench
npm run build
# Dedicated TEST_DATABASE_URL owner + DB_RUNTIME_ROLE / DB_RUNTIME_PASSWORD harus sudah disiapkan.
npm run db:verify-migrations
npm run test:mvp
```

`test:mvp` menggabungkan unit/HTTP/integration/E2E dan coverage gate 70% untuk global serta setiap business service. Laporan berada di `coverage/mvp` (diabaikan Git). Redis asli memerlukan `TEST_REDIS_URL=redis://127.0.0.1:6379/15`; jika URL tidak diberikan, tiga tests Redis skipped secara eksplisit. URL diberikan tetapi server gagal akan membuat tests gagal. Database Redis 15 harus khusus tests.

`db:verify-migrations` membuat database replay synthetic baru, menerapkan migration dua kali, memeriksa constraints/functions, serta memverifikasi demo/admin seed safety. Database replay dipertahankan, tidak menghapus database yang sudah ada. Owner test perlu izin CREATE DATABASE dan CREATE EXTENSION.

Opt-in demo seed pada Compose:

```powershell
docker compose --profile demo run --rm demo-seed
```

Service ini tidak aktif pada startup biasa dan tidak menciptakan reusable demo login passwords. Untuk bootstrap admin di Docker, set environment bootstrap privat lalu `docker compose run --rm -e BOOTSTRAP_ADMIN_EMAIL -e BOOTSTRAP_ADMIN_PASSWORD migrate node prisma/seeds/admin.mjs`. Existing admin tetap ditolak/preserved.

Benchmark reproducible memakai database synthetic baru dan build terbaru:

```powershell
# TEST_DATABASE_URL menunjuk dedicated test owner; database benchmark baru dibuat otomatis.
npm run benchmark:mvp
```

Default: 20 clients, warmup 30 detik + measurement 120 detik untuk masing-masing directory, schedule, dan booking. Run sekitar 8 menit. Benchmark mengganti rate limiter hanya pada test application, tetap memakai guards/runtime database role. Tidak mengubah API development yang sedang berjalan. `BENCHMARK_PROFILE=smoke` hanya memeriksa workload singkat. Redis dapat diberikan melalui `BENCHMARK_REDIS_URL` pada instance/database khusus benchmark; tanpa Redis, hasil diberi label PostgreSQL fallback. Jangan memakai Redis database aplikasi bersama. Detail metode dan hasil: [benchmarks](benchmarks/README.md).

Acceptance AC01-AC12, limitations, native runtime versions, dan remaining dependency advisories: [MVP report](docs/testing/MVP_VERIFICATION.md), [security review](docs/testing/SECURITY_REVIEW.md). CI quality menyediakan PostgreSQL/Redis dan coverage; job Compose memeriksa fresh runner setup. Status workflow harus diverifikasi di GitHub setelah push; konfigurasi workflow saja tidak membuktikan live CI sudah lulus.
