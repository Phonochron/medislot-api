# MediSlot Healthcare Appointment Backend API

Backend portfolio untuk doctor directory, schedule, appointment booking, cancellation, dan reschedule. Target stack: NestJS, TypeScript, Prisma, PostgreSQL, Redis, Jest, dan Docker.

Status saat ini: Foundation NestJS tersedia, termasuk typed environment validation, global HTTP contract, health probes, Prisma/Redis providers, security middleware, automated tests, Docker configuration, dan baseline CI. Domain models, migrations, auth, serta appointment features belum diimplementasikan. Folder kosong untuk tahap berikutnya menggunakan `.gitkeep`.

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
npm run start:dev
```

Untuk menjalankan seluruh stack:

```powershell
docker compose up --build
```

API: `http://localhost:3000/api/v1/health/live` dan `http://localhost:3000/api/v1/health/ready`. Liveness hanya memeriksa proses. Readiness menghasilkan 503 ketika PostgreSQL unavailable; Redis outage menghasilkan 200 dengan status degraded jika PostgreSQL sehat.

Foundation schema belum mempunyai domain models atau migrations. `SELECT 1` hanya membuktikan connection availability, bukan bahwa domain schema sudah siap. Migration-first startup, `btree_gist`, database role separation, bootstrap admin, dan integration tests terhadap PostgreSQL nyata masuk tahap 2. PostgreSQL account pada Compose saat ini hanya untuk local development; Compose ini bukan konfigurasi production hosting.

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

HTTP tests memakai dependency probe stubs untuk memverifikasi aplikasi tanpa PostgreSQL/Redis nyata. Environment tests tidak membaca `.env` pribadi. Tests menggunakan config HTTP yang sama dengan runtime, termasuk parser limit 32 KiB, whitelist DTO, CORS, Helmet, envelope, exception filter, dan request correlation. Unit/integration tests domain akan ditambahkan bersama fitur.

Rate limiter Foundation memakai memory per process dengan 100 requests per minute per IP pada routes aplikasi; health routes dikecualikan. Redis outage tidak memengaruhinya. Batas ini belum terdistribusi lintas instances; limiter khusus auth dan trusted reverse-proxy configuration ditambahkan saat dibutuhkan. Express trust proxy tidak diaktifkan sembarangan agar forwarded headers tidak dapat dipakai untuk bypass.

Logs menggunakan JSON ConsoleLogger, requestId yang dibuat server, method, status, dan duration. URL/query/body/headers serta error messages tak terkontrol tidak dicatat. PostgreSQL probe error tidak membocorkan connection string. Cache-Control default no-store menjaga private responses; cache-aside Redis baru dikerjakan pada tahap 7.

Hasil verifikasi serta keterbatasan lingkungan dicatat di [Foundation verification](docs/testing/FOUNDATION_VERIFICATION.md). CI workflow tersedia tetapi belum dijalankan pada GitHub. Blueprint struktur di bawah menampilkan penempatan semua bagian project; beberapa fitur/config kini sudah dibuat, fitur domain masih kosong.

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

File bertanda `Foundation tersedia` sudah dibuat. Domain models dan migrations pada Prisma masih dikerjakan pada tahap 2. Konfigurasi runtime ditempatkan pada root agar Nest CLI, package manager, dan Docker mudah digunakan.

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

Folder notification belum dibuat karena merupakan tahap lanjutan. Saat dibutuhkan, producer dan outbox worker tetap berada di backend ini, misalnya `src/infrastructure/messaging` dan `src/modules/notifications`. Notification microservice memiliki aplikasi, dependencies, tests, dan Dockerfile sendiri dalam `services/notification-service`.

Outbox write harus mengikuti transaksi appointment. RabbitMQ publisher dan consumer menangani retry serta duplicate delivery secara idempotent. Pemisahan service dilakukan setelah acceptance MVP terpenuhi.
