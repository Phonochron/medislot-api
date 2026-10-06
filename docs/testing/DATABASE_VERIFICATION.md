# Verifikasi Tahap 2 Database

Tanggal: 5 Oktober 2026. Implementasi database diuji pada PostgreSQL 17 nyata, melalui cluster baru .local-db/cluster yang diabaikan Git dan hanya bind ke 127.0.0.1:55432. PostgreSQL service/database pengguna yang sudah ada tidak diubah. Cluster ini memakai trust authentication untuk pengujian loopback terisolasi, bukan configuration production.

## Hasil

| Pemeriksaan | Hasil |
| --- | --- |
| Prisma format/generate/validate | Berhasil |
| Migrations dari database kosong | 3 migrations diterapkan pada medislot_test dan medislot_seed_test |
| Migration deploy ulang | No pending migrations |
| Shadow replay dan Prisma schema diff | No difference detected pada medislot_shadow_test |
| PostgreSQL integration tests | 3 suites, 17 tests lulus |
| Unit/HTTP tests | 3 suites, 24 tests lulus |
| Lint, typecheck, format check, build | Lulus |
| Native API smoke memakai role test runtime | Liveness 200, readiness 200 degraded: database up, Redis down |
| Bootstrap admin | Bcrypt cost 12 diverifikasi; bootstrap kedua ditolak tanpa overwrite |
| Demo seed | Dua kali dijalankan; tetap satu synthetic doctor dan patient |
| Runtime privileges | Booking diizinkan; DDL, CREATE ROLE, migration metadata, appointment DELETE, audit UPDATE/DELETE ditolak |
| Docker Compose runtime | Belum diverifikasi; Docker CLI tidak tersedia |
| GitHub Actions update | Belum dipush atau dijalankan pada GitHub |

Native tests membuktikan interval/check constraints, case-normalized email uniqueness, concurrent doctor overlap, satu success dari 20 simultaneous slot inserts, patient overlap lintas doctor tanpa Patient locks, immutable snapshots, Prisma insert tanpa snapshot input, reschedule synchronization/rollback, history retention lewat old/new audit references, append-only audit, role-profile compatibility, serta stale REPEATABLE READ rejection untuk slot dan profile.

Fixtures hanya membuat synthetic records pada medislot*_test dan tidak memakai TRUNCATE/reset/delete database. Database test tetap tersimpan untuk inspection. Migration diff tidak memverifikasi semua custom SQL features; keberadaan serta perilakunya diperiksa melalui integration tests.

## Batas verifikasi dan pekerjaan tahap berikutnya

Host memakai Node.js 26.1.0; target Docker/CI tetap Node.js 24.11.1 dan belum dijalankan di sesi ini. Redis tidak tersedia; smoke membuktikan fallback/degraded response dengan koneksi PostgreSQL nyata, bukan koneksi Redis sukses.

Database constraints belum berarti appointment REST endpoints, authentication, lifecycle, atau audit-on-every-operation sudah selesai. Direct fixture SQL sengaja menguji invariant database; consistency BOOKED dan audit transaction orchestration masih dikerjakan pada tahap 5/6. Error adapter memakai structured metadata; Prisma raw errors tanpa constraint field belum diklaim memiliki complete business code mapping.

Audit dependency tahap Foundation masih mencatat upstream chain Prisma/@prisma/config/deepmerge-ts. Tidak ada klaim dependency graph bebas vulnerability atau deployment production-ready.

Local .env dipisahkan menjadi DATABASE_URL runtime dan MIGRATION_DATABASE_URL owner, dengan password runtime acak. Secret values tidak dicetak atau dimasukkan Git. Cluster test dihentikan setelah verification; data tetap tersedia. Untuk pengujian berikutnya, mulai cluster terisolasi secara eksplisit atau gunakan disposable PostgreSQL dari Docker dan ikuti README.
