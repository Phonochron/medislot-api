# Verifikasi Tahap 4 Core Domain

Tanggal: 2026-10-06. Windows, Node.js 26.1.0, NestJS 11.2.7, Prisma 6.19.3, native PostgreSQL 17. Tidak ada dependency version baru pada tahap ini.

| Check | Hasil |
| --- | --- |
| TypeScript typecheck | Lulus |
| ESLint | Lulus |
| Unit/HTTP suite | 37 tests, 6 suites lulus |
| PostgreSQL integration suite | 46 tests, 5 suites lulus |
| Migration tahap 4 | Berhasil pada medislot_test dan medislot_local |
| Fresh migration replay | Empat migrations berhasil pada database kosong baru |
| Nest build | Lulus |
| Format check dan git diff check | Lulus |
| Native build HTTP smoke | Live/ready 200, register 201, login/profile 200, RBAC 403/401 |
| Native Core Domain smoke | Specialities/doctors 200 paginated, incomplete availability 400 |

17 HTTP integration cases tahap 4 memakai owner hanya untuk synthetic fixtures dan runtime role medislot_test_app untuk aplikasi. Cases mencakup speciality CRUD/204/duplicate/referenced deletion, doctor atomic provisioning/bcrypt/rollback/unique license, own vs admin profile, dua patient terisolasi, active public directory/literal substring/pagination/availability, inactive doctor visibility, schedule own/admin creation, UTC offsets/date precision validation, interval/overlap/adjacency, ownership 404, public/private slot lists, active appointment guards, cancelled history, old/new audit-only history, dan past slot restrictions.

Concurrency test mengirim 20 HTTP POST /schedules dengan interval/doctor yang sama: tepat satu 201, 19 conflict 409 SCHEDULE_TIME_CONFLICT, dan satu row schedule tersimpan. Update overlap conflict juga memverifikasi slot awal tidak berubah. Duplicate doctor license memverifikasi User baru rollback, tanpa orphan account. Public availability tidak menampilkan slot yang mempunyai CONFIRMED meskipun direct fixture tidak menyinkronkan BOOKED.

29 integration tests tahap sebelumnya tetap lulus (Authentication 12, database/concurrency/runtime privileges 17). Tambahan unit tests memeriksa ambiguous/invalid timestamp, offset/precision, date range pairing/31-day boundary, future interval, dan nested doctor unique error metadata.

Run awal menemukan dua masalah yang diperbaiki: Prisma nested license collision melaporkan root model User sehingga perlu mapping metadata eksplisit; decorator unit test memerlukan reflect-metadata initialization. Suite lengkap kemudian dijalankan ulang dan lulus. Tidak ada parsing SQL error message atau database reset/TRUNCATE.

Migration baru menambahkan SECURITY INVOKER write_schedule; migrations lama tidak diubah. Readiness juga memeriksa keberadaan function sehingga deployment dengan migration yang tertinggal tidak dilaporkan ready. Native development memakai medislot_local; test tetap medislot_test yang terpisah.

Fresh replay membuat `medislot_core_replay_0360dbae_test` pada cluster project, menerapkan keempat migrations dari awal, dan memeriksa function ada serta `prosecdef=false` (invoker). Database tidak dihapus setelah replay. API development sebelumnya diperbarui dengan build tahap 4 dan tetap berjalan pada port 3100; proses port 3000 tidak diubah. Redis tidak berjalan, sehingga readiness 200 degraded dengan database up/Redis down.

AC03 dan Core Domain permission/ownership portion AC02 lulus. Appointment booking/cancel/reschedule/terminal state endpoints belum ada; fixtures appointment hanya digunakan untuk menguji schedule guards. Cache, Swagger, benchmark P95, coverage target MVP, Docker runtime, GitHub CI, dan transient retry pada lifecycle appointment belum diverifikasi/diimplementasikan di tahap ini. Temuan dependency audit tahap 3 belum diselesaikan melalui forced upgrades. Laporan ini mencatat verifikasi lokal sebelum publishing; status GitHub CI diperiksa terpisah.

Kontrak dan keputusan ada di [Core Domain API](../api/core-domain.md) dan [ADR 0004](../decisions/0004-core-domain.md).
