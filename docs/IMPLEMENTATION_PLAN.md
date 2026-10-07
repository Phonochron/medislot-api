# Tahapan Implementasi MediSlot

Rencana ini merinci roadmap PRD versi 1.2 menjadi delapan tahap MVP dan satu tahap extension. Status terbaru: tahap 1 sampai 7 diimplementasikan. Database, Authentication, Core Domain, Booking/Cancellation, dan Lifecycle HTTP diuji pada PostgreSQL terisolasi; Docker runtime masih belum terverifikasi. Lihat [laporan database](testing/DATABASE_VERIFICATION.md), [Authentication](testing/AUTHENTICATION_VERIFICATION.md), [Core Domain](testing/CORE_DOMAIN_VERIFICATION.md), [Booking/Cancellation](testing/BOOKING_CANCELLATION_VERIFICATION.md), dan [Lifecycle](testing/APPOINTMENT_LIFECYCLE_VERIFICATION.md). Tahap 7 diuji dengan PostgreSQL nyata, cache double, dan TCP failure/reconnect tests; Redis asli belum tersedia lokal sehingga AC09 penuh masih menunggu suite Redis. Lihat [Cache dan reliability](testing/CACHE_RELIABILITY_VERIFICATION.md). Tahap 8 mempunyai implementasi Swagger, E2E, coverage gate, migration/seed replay, CI Compose, dan benchmark tooling. Full acceptance masih menunggu Redis/Docker; lihat [MVP report](testing/MVP_VERIFICATION.md). Tahap 9 dibuka atas permintaan pengguna dan kini mempunyai outbox, publisher/consumer RabbitMQ, demo provider, retries, inbox idempotence, DLQ, dan status tooling. Acceptance broker/container masih pending; lihat [Notification report](testing/NOTIFICATION_VERIFICATION.md). Nomor tahap di sini merupakan pembagian pekerjaan yang lebih kecil dari lima fase tingkat tinggi pada PRD, bukan perubahan scope.

Kerjakan berurutan berdasarkan dependency. Setiap tahap menyertakan tests untuk perubahan pada tahap tersebut; testing, security, Docker, dan dokumentasi tidak ditunda seluruhnya sampai akhir. Tahap berikutnya dimulai setelah kriteria selesai terverifikasi. Durasi mengikuti hasil pengerjaan, bukan jaminan selesai dalam 14 hari.

## Tahap 1 Foundation dan lingkungan development

Tujuan: aplikasi NestJS dapat dijalankan dengan konfigurasi yang aman dan tooling yang konsisten.

- Inisialisasi NestJS/TypeScript di workspace yang ada tanpa menimpa PRD, README, atau directory pengguna.
- Pin runtime dan dependency versions; buat package.json, lockfile, nest-cli.json, tsconfig, lint/format configuration, serta scripts untuk lint, typecheck, tests, dan build.
- Implementasikan main.ts, AppModule, prefix /api/v1, environment validation, .env.example, .gitignore, dan pemisahan konfigurasi development/test.
- Siapkan PostgreSQL dan Redis melalui Compose, API Dockerfile, health checks, dan koneksi Prisma dasar. Aktifkan migration-first startup sejak schema awal tersedia pada tahap 2.
- Pasang global validation, response envelope, exception filter, requestId, Helmet, CORS allowlist, serta baseline rate limiting dengan fallback yang terdokumentasi.
- Siapkan Jest, test application factory awal, dan baseline CI lint/typecheck/unit/build. Tambahkan PostgreSQL CI ketika integration suite tersedia.

Area utama: root configuration, src/config, src/common, src/infrastructure, test/helpers, .github/workflows.

Selesai jika: build/lint/typecheck dan baseline tests lulus; aplikasi serta dependency containers dapat dijalankan; startup menolak config wajib yang invalid; response dan health behavior dasar terverifikasi. Jika Docker belum tersedia pada mesin, catat batas verifikasi dan jangan klaim Compose sudah lulus.

## Tahap 2 Schema dan integritas database

Tujuan: invariant domain ditegakkan sebelum booking API dibuat.

- Buat model User, Doctor, Patient, Speciality, Schedule, Appointment, dan AppointmentAudit, termasuk relasi dan deletion policy RESTRICT.
- Buat versioned migrations untuk btree_gist, CHECK constraints, unique constraints, doctor/patient exclusion constraints, dan active appointment partial unique index.
- Implementasikan database trigger snapshot waktu appointment serta guards untuk schedule dengan history atau appointment aktif. Tentukan lock behavior trigger dan uji concurrent writes agar pemeriksaan history tidak mengalami write race.
- Definisikan nama constraints stabil serta pemetaan error database ke code PRD.
- Pisahkan migration account dan runtime privileges; verifikasi extension di development, test, serta shadow database bila workflow memakainya.
- Buat synthetic fixtures dan bootstrap-admin seed berbasis environment, tanpa password default publik.
- Dokumentasikan ERD dan ADR pemilihan Prisma/raw SQL serta redundancy BOOKED.

Area utama: prisma/schema.prisma, prisma/migrations, prisma/seeds, infrastructure/database, test/integration, docs/architecture, docs/decisions.

Selesai jika: migrations berhasil dari database kosong; direct SQL tests menolak duplicate active booking dan overlap doctor/patient tanpa Patient lock; snapshot terisi dan tidak dapat dimanipulasi; adjacent intervals diterima; migration replay dan runtime privilege boundaries diperiksa.

## Tahap 3 Authentication dan authorization

Tujuan: identitas, role, account status, dan akses profil berfungsi.

- Implementasikan register PATIENT, bcrypt password handling, login, JWT, dan auth profile.
- Buat current-user decorator, authentication guard, role guard, serta pemeriksaan isActive PostgreSQL tanpa cache pada setiap protected request.
- Implementasikan own profile dan user administration/deactivation, termasuk penolakan role escalation dan self-deactivation admin.
- Gunakan response DTO yang tidak mengekspos passwordHash atau credential.
- Tambahkan unit/integration/E2E tests untuk email normalization, duplicate email, expired/invalid token, nonactive account, role restrictions, dan field whitelist.

Area utama: modules/auth, modules/users, common/decorators, common/guards.

Selesai jika: AC01 dan bagian authentication/role dari AC02 lulus; admin bootstrap dapat dipakai; public registration tidak dapat membuat DOCTOR/ADMIN; account nonaktif ditolak meskipun token belum expired. Ownership AC02 dilengkapi ketika resource domain tersedia.

## Tahap 4 Doctor patient speciality dan schedule

Tujuan: pengguna dapat menemukan doctor dan doctor dapat menyediakan slot valid.

- Implementasikan speciality administration, doctor provisioning oleh admin, profil doctor/patient, directory filters, pagination, dan public/private DTO.
- Implementasikan schedule creation/list/update/delete dengan UTC, interval [start,end), validasi future time, serta ownership checks.
- Pastikan doctor/admin tidak dapat mengubah slot aktif atau memodifikasi doctor/waktu slot dengan history; gunakan error code PRD.
- Tambahkan tests untuk public data boundaries, admin permissions, doctor ownership, overlap concurrent creation, adjacent slots, dan schedule guards.

Area utama: modules/doctors, modules/patients, modules/specialities, modules/schedules.

Selesai jika: AC03 lulus; directory serta schedule endpoints terverifikasi; doctor tidak dapat mengelola slot doctor lain; public response tidak memuat patient data atau appointment reason.

## Tahap 5 Booking cancellation dan concurrency

Tujuan: booking dan cancellation aman terhadap request bersamaan.

- Implementasikan create CONFIRMED, own/admin appointment lists, private detail, dan cancellation idempotent sesuai cutoff waktu.
- Implementasikan transactional row locks pada schedule, raw SQL parameter binding, active uniqueness, patient overlap error mapping, dan audit write dalam transaksi yang sama.
- Sinkronkan BOOKED/AVAILABLE melalui transaksi dan sediakan reconciliation query untuk memeriksa penyimpangan.
- Uji minimal 20 request patient berbeda terhadap satu slot, serta concurrent booking patient yang sama pada doctor berbeda.
- Uji cancellation, booking ulang, preserved history, audit, ownership, doctor reason visibility, account nonactive, dan rollback jika audit/persistence gagal.

Area utama: modules/appointments, test/integration/concurrency, test/e2e.

Selesai jika: AC04, AC05 booking, dan AC06 lulus pada PostgreSQL nyata; tepat satu booking aktif pada slot yang diperebutkan; overlap patient ditolak database; history serta audit tidak hilang; private detail doctor tidak terkait menghasilkan 404.

## Tahap 6 Reschedule dan state machine

Tujuan: lifecycle appointment lengkap dan perubahan slot atomik.

- Implementasikan reschedule ke doctor yang sama, termasuk snapshot trigger, lock ordering, audit slot lama/baru, dan rollback penuh jika target gagal.
- Implementasikan COMPLETED/NO_SHOW setelah endTime, terminal state restrictions, serta idempotent repeat operations sesuai PRD.
- Implementasikan bounded retries untuk transient deadlock/serialization failures dan bedakan dari business conflicts yang tidak diretry.
- Uji cutoff boundaries, reschedule concurrent dengan booking/cancellation/schedule changes, direct SQL snapshot mutation, terminal transitions, dan semua error codes terkait.

Area utama: modules/appointments, modules/schedules, integration/concurrency tests.

Selesai jika: AC05 lengkap, AC07, dan AC08 lulus; reschedule gagal mempertahankan appointment dan slot lama; status/slot/audit konsisten setelah commit maupun rollback. Semua ownership cases AC02 sudah diuji.

## Tahap 7 Redis caching dan failure handling

Tujuan: cache mempercepat metadata reads tanpa memengaruhi integritas atau authorization.

- Cache doctor detail, speciality list, dan directory queries yang diizinkan PRD; implementasikan normalized key, TTL, entity invalidation, dan bounded cardinality.
- Jangan cache schedule, availability-filtered directory, appointment/private data, atau isActive.
- Uji hit/miss, TTL, post-commit invalidation, concurrent stale fill yang diterima, Redis timeout/outage, serta rate-limit fallback.
- Lengkapi structured logging dan readiness: Redis outage berarti degraded, PostgreSQL outage berarti not ready.

Area utama: infrastructure/cache, infrastructure/logging, infrastructure/health, read services terkait.

Selesai jika: AC09 lulus; API tetap berjalan saat Redis mati; authentication tetap menggunakan database; cache failure tidak membatalkan database commit.

## Tahap 8 Verifikasi MVP dan kesiapan portfolio

Tujuan: menghasilkan MVP yang dapat direproduksi beserta bukti pengujiannya.

- Lengkapi Swagger /api/docs, README setup/migration/bootstrap/tests, API examples, ERD, diagrams, dan ADR.
- Jalankan seluruh lint/typecheck/unit/integration/E2E/build; target coverage business logic minimal 70 persen dengan laporan cakupan yang jelas.
- Verifikasi docker compose up --build dari fresh setup, automatic migrations, volumes/health checks, dan synthetic demo seed opt-in.
- Lengkapi CI dengan integration PostgreSQL, migration verification, coverage, dan build.
- Jalankan benchmark dataset/workload PRD; laporkan P95, throughput, error rate, hardware, versions, dan warm/cold cache conditions. Pisahkan latency baseline dari contention tests.
- Buat acceptance report AC01–AC12 yang mencatat hasil nyata, limitations, dan issues tersisa; jangan menyebut target sebagai hasil.

Area utama: docs, benchmarks, README, Docker/Compose, .github/workflows, test suites.

Selesai jika: semua acceptance MVP lulus, laporan benchmark tersedia dan dibandingkan dengan target, serta fresh setup dapat direproduksi. Target yang belum tercapai dicatat dan diperbaiki sebelum klaim tercapai. Deploy/publish merupakan pekerjaan terpisah yang memerlukan konfirmasi pengguna.

## Tahap 9 Extension notification opsional

Prasyarat awal: tahap 8 selesai; pengguna secara eksplisit meminta implementasi tahap 9 saat Redis/Docker acceptance masih pending. Implementasi tersedia, tetapi extension acceptance belum dinyatakan selesai. Scope: transactional outbox, RabbitMQ publisher/worker, serta notification service terpisah. Implementasikan event IDs, idempotent consumer, retries/backoff, dead-letter queue, dan delivery observability. Default demo provider tidak mengirim email/SMS nyata tanpa konfigurasi dan otorisasi yang sesuai.

Selesai jika: broker outage, duplicate delivery, restart setelah commit, dan provider failure teruji; appointment committed tetap valid meskipun notification gagal. Payment tetap di luar scope.

## Pemetaan acceptance criteria

| Acceptance | Tahap utama |
| --- | --- |
| AC01 | 3 |
| AC02 | 3, 4, 5, 6 |
| AC03 | 2, 4 |
| AC04 | 5 |
| AC05 | 2, 5, 6 |
| AC06 | 5 |
| AC07 | 6 |
| AC08 | 3, 4, 6 |
| AC09 | 7 |
| AC10 | Dokumentasi bertahap; final 8 |
| AC11 | Setup 1–2; final 8 |
| AC12 | Tests setiap tahap; final coverage 8 |

Pada akhir setiap tahap, laporan mencantumkan fitur yang selesai, files affected, commands/checks yang benar-benar dijalankan, hasil, dan batas verifikasi. Tidak ada tahap implementasi yang dianggap selesai hanya karena folder atau test file sudah dibuat.
