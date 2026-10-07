# Stage 8: MVP verification dan acceptance report

> Pembaruan finalisasi: laporan di bawah mempertahankan hasil pada saat tahap ini dikerjakan. Bukti CI terbaru untuk commit 270156e sudah diperiksa: 196 MVP tests, 13 notification tests tanpa skip, serta fresh core Compose lulus. Lihat [laporan finalisasi](FINALIZATION_VERIFICATION.md) untuk status saat ini dan batas profile notification/deployment.

Tanggal: **2026-10-07**. Implementasi verification/tooling tersedia; **full MVP acceptance belum dinyatakan selesai** karena Redis asli dan fresh Docker stack belum bisa dijalankan lokal. Tidak ada deploy/push pada tahap ini.

Native evidence: Windows 11 (10.0.26200), Node **26.1.0**, PostgreSQL **17.4**, AMD Ryzen 7 7435HS / 16 logical CPUs / 11.69 GiB RAM. Docker/CI tetap mem-pin Node 24.11.1, PostgreSQL 17.6, Redis 7.4.6; versi native berbeda dan tidak disamakan dengan container runtime.

## Checks yang dijalankan

| Check | Hasil |
| --- | --- |
| npm run format:check | Lulus |
| npm run lint | Lulus, termasuk benchmark scripts |
| npm run typecheck | Lulus |
| npm run build | Lulus |
| npm run test:mvp | 187 tests / 20 suites lulus; 3 Redis tests / 1 suite skipped |
| Coverage global | Statements 97.70%, branches 85.27%, functions 98.75%, lines 98.76% |
| Business services (9 files) | Statements 97.23%, branches 87.11%, functions 98.86%, lines 98.45% |
| Coverage gates | Minimal 70% global dan tiap business service lulus untuk seluruh empat metrics |
| npm run test:bench | 1 percentile/error-rate test lulus |
| Fresh migration replay | 6 migrations dari database kosong; deploy ulang unchanged; btree_gist, kedua exclusion constraints, active unique index, 3 SECURITY INVOKER helpers terverifikasi |
| Fresh seed safety | Demo opt-in/repeat idempotent; production/no-opt-in refused; bootstrap bcrypt 12; repeat admin bootstrap refused tanpa mutation |
| docker compose config --quiet | Lulus; hanya validasi Compose configuration |
| Built native HTTP probe | live 200/ok, ready 200/degraded, Swagger UI 200, OpenAPI 3.0.0 JSON dengan appointment routes |
| Reference benchmark | Tiga scenarios penuh lulus dengan Redis unavailable / PostgreSQL fallback |

Coverage memakai combined unit/HTTP/integration/E2E run, bukan unit-only. Detail per-file/LCOV tersimpan di `coverage/mvp` (ignored); business aggregate dihitung hanya dari `src/modules/**/*.service.ts`. Decorator-generated branches termasuk instrumentasi. Module wiring/main dikecualikan sesuai baseline; tidak ada exclusions baru untuk menutupi business branches.

Test baru: empat OpenAPI HTTP contract checks dan dua PostgreSQL MVP journey cases. Journey memverifikasi login sebenarnya untuk admin/doctor/patient, provisioning, public directory/slots, booking/detail, doctor reason access, reschedule snapshot, cancellation idempotent, rebooking/history/audit, lalu deactivation dengan JWT lama. Case missing patient profile mengembalikan 404 untuk GET/PATCH tanpa implicit profile creation. Tests memakai runtime role; owner hanya membuat synthetic setup dan memeriksa hasil commit.

Logs unexpected_error pada regression suite berasal dari fault-injection tests yang memang mengharapkan sanitized 500. Native HTTP probe memakai build terbaru sementara pada 3101 lalu hanya process probe dihentikan; API existing 3100 tidak diubah. Swagger HTTP/assets/schema diperiksa; browser visual QA tidak diklaim.

## Benchmark reference

Raw report: [2026-10-07 reference](../../benchmarks/reports/2026-10-07T10-10-10.662Z-reference.json). Initial dataset **100 doctor / 3000 slot / 1000 completed appointments**. **20 clients**, tiap scenario warmup **30 detik**, measurement **120 detik**; scenarios berjalan berurutan.

| Endpoint scenario | Measured requests | Throughput req/s | P95 ms | Error rate | Target P95 | Hasil kondisi ini |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| GET doctor directory | 56,639 | 471.93 | 54.82 | 0% | <300 ms | Lulus |
| GET doctor schedules | 47,554 | 396.19 | 58.92 | 0% | <300 ms | Lulus |
| POST appointment | 9,188 | 76.49 | 171.34 | 0% | <500 ms | Lulus |

Booking memakai slot disjoint per worker dan cancellation cleanup yang tidak dihitung pada POST latency; database tetap menerima cleanup load. History bertambah selama warmup/measurement. Cleanup errors **0**. Rate limiter diganti hanya pada benchmark test app; JWT/principal DB checks dan domain transactions tetap aktif. Load generator/API satu Node process, database native terpisah. Ini bukan production SLA, cold disk test, throughput saturation, atau hasil Redis warm/cold. Metode lengkap dan raw metadata: [benchmark README](../../benchmarks/README.md).

Contention AC04/AC05 diukur secara terpisah dalam concurrency integration tests (20 requests satu slot, tepat satu winner), bukan dicampur dengan latency baseline. Smoke profile dua clients tidak dipakai untuk acceptance performance.

## Acceptance AC01–AC12

| AC | Status | Evidence / batas |
| --- | --- | --- |
| AC01 | Lulus native | Authentication integration + MVP journey: PATIENT registration, duplicate email, bcrypt |
| AC02 | Lulus native | Auth/current account, role, private ownership lintas patient/doctor; deactivation JWT |
| AC03 | Lulus native | Core domain/database schedule validity, overlap/concurrent writes, adjacency |
| AC04 | Lulus native | Real PostgreSQL 20-request contention: satu CONFIRMED, 19 conflict |
| AC05 | Lulus native | Exclusion constraints/direct SQL tanpa Patient lock, snapshot sync, overlapping booking/reschedule |
| AC06 | Lulus native | Cancellation history/audit, idempotency dan booking ulang; MVP journey |
| AC07 | Lulus native | Lifecycle integration: atomic reschedule dan rollback target conflict |
| AC08 | Lulus native | Cutoff/attendance/terminal/deactivation/active slot/history regression tests |
| AC09 | Parsial | Cache behavior dengan cache double + real PostgreSQL, TCP timeout/recovery; 3 real Redis tests skipped |
| AC10 | Lulus HTTP/contract | Swagger request/response/pagination/error/roles, README, API examples, ERD/diagrams/ADRs; visual browser QA belum dilakukan |
| AC11 | Belum terverifikasi penuh | Compose config valid; Docker engine unable to start, WSL belum installed. Fresh migration native lulus. CI quality/Compose jobs tersedia tetapi live Stage 8 Actions belum dijalankan |
| AC12 | Lulus native | Combined coverage + global/per-business-service 70% gates |

## Remaining issues dan next validation

1. Docker CLI tersedia, tetapi engine melaporkan `Docker Desktop is unable to start`; `wsl --list --quiet` mengonfirmasi WSL belum terpasang. Pemasangan WSL/reboot mengubah host environment dan tidak dilakukan pada task code ini. Setelah host siap, jalankan fresh isolated Compose dan `node scripts/verify-compose.mjs`.
2. Sediakan Redis khusus test database 15, set TEST_REDIS_URL, jalankan test:mvp agar suite Redis tidak skipped. AC09 penuh tetap pending. Benchmark warm Redis/initial cold-fill juga perlu pengukuran terpisah.
3. CI kini menjalankan replay/seed safety, combined coverage, benchmark metrics test, build, dan job fresh Compose. Keberadaan YAML tidak membuktikan job sukses; cek hasil live setelah perubahan dipush.
4. Dependency audit masih mencatat 44 advisori (39 high, 5 moderate); Swagger YAML advisori baru telah dipatch melalui 5.4.2 scoped override. Prisma/Jest/tooling compatibility upgrades masih diperlukan. Lihat [security review](SECURITY_REVIEW.md). Tidak ada klaim dependency tree bersih atau hosting production siap.

Database replay/benchmark baru berisi synthetic fixtures dan dipertahankan tanpa reset/drop database existing. `.env`, logs, database cluster, builds, coverage, serta machine-specific LOCAL_RUN.md tidak menjadi deliverable publish. Tahap notification extension belum dibuka karena full acceptance MVP masih pending.
