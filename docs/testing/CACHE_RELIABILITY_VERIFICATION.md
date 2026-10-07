# Stage 7 verification: Cache dan reliability

Tanggal: 2026-10-07. PostgreSQL native 17 pada loopback 55432; dedicated `medislot_test` dengan runtime role `medislot_test_app`. Fixtures synthetic; database pengguna tidak dihapus/reset. Tidak ada dependency baru.

| Check | Hasil |
| --- | --- |
| npm run typecheck | Lulus |
| npm run lint | Lulus |
| npm run format:check | Lulus |
| npm test | 74 tests, 10 suites lulus |
| npm run test:integration | 107 tests, 8 suites lulus; 3 real Redis tests skipped |
| npm run build | Lulus |
| git diff --check | Lulus |
| Native Stage 7 HTTP probe | live 200/ok, ready 200/degraded, PostgreSQL up/Redis down; doctor dan speciality list 200 dengan pagination |

Unit tests memeriksa miss/hit, TTL pada SET, invalid JSON, oversized payload, sanitized/rate-limited warnings, read/write/invalidation fallback, database error propagation, normalized key eligibility, Date hydration, field projection, pagination class, dan concurrent stale fill yang diterima PRD. TCP test memakai socket nyata dan RESP test double: 10 concurrent reads berbagi satu connection, silent server gagal dalam batas 1 detik, cooldown menolak probe, lalu connection baru pulih. RESP double ini bukan bukti Redis server asli.

Enam integration tests baru menjalankan Nest HTTP/configuration/guards/DTO/envelope dan PostgreSQL nyata dengan cache double yang bisa dibuat gagal. Hasil:

- Hit/miss doctor dan pagination directory mempertahankan response, TTL 300/60, serta exclusion field privat.
- Invalidation doctor baru berlangsung sesudah fullName terlihat pada owner connection, membuktikan commit sudah selesai; rollback/rejected update mempertahankan key.
- Name/availability/deep-page directory dan public schedules tidak memanggil cache.
- Speciality pagination berbagi key TTL 1800. Create/update/delete menghapus key; referenced delete yang gagal mempertahankannya.
- Cache outage tidak membatalkan database update; loader tetap mengembalikan committed data, readiness 200/degraded.
- User profile mutation menghapus detail doctor. Token doctor aktif awalnya diterima, lalu deactivation menyebabkan 404 public detail dan 401 protected profile saat cache tersedia maupun gagal.
- Seluruh regression authentication, core domain, booking/cancellation, reschedule/lifecycle, SQL privileges, dan concurrency tetap lulus.

## Batas validasi

Docker CLI tersedia tetapi Docker Desktop engine gagal start; WSL belum terpasang. Redis server asli belum berjalan lokal. Karena `TEST_REDIS_URL` tidak diberikan, satu suite dengan tiga tests Redis asli skipped secara eksplisit. AC09 belum diverifikasi penuh pada Redis asli; full Docker stack, benchmark/P95, dan live GitHub Actions tidak diklaim lulus.

CI kini menyediakan Redis 7.4.6 dan `TEST_REDIS_URL=redis://127.0.0.1:6379/15`. Suite Redis asli wajib berjalan saat URL diberikan: kegagalan koneksi menghasilkan failure, bukan skip. Suite menguji atomic expiry/hit/miss/invalidation, entity HTTP TTL 300/60/1800, response contracts, directory TTL-only policy, dan shutdown. Hanya test keys tertentu dihapus; tidak ada FLUSHDB/KEYS scan. Database Redis 15 harus khusus tests.

Untuk menjalankan suite lengkap ketika Redis sudah tersedia:

```powershell
# TEST_DATABASE_URL, DB_RUNTIME_ROLE, DB_RUNTIME_PASSWORD harus menunjuk test DB yang sudah dimigrasi/provision.
$env:TEST_REDIS_URL = 'redis://127.0.0.1:6379/15'
npm run test:integration
```

Regression application instances menggunakan Redis port 0 agar fixture changes antar suites tidak tercampur cached data. Ini tidak mengubah konfigurasi aplikasi development/production.

Native probe menjalankan build terbaru sementara pada loopback 3101 dengan konfigurasi lokal yang sudah ada, lalu hanya process probe tersebut dihentikan. Process API pada 3100 tidak diubah. Logs `unexpected_error` dalam regression suites berasal dari skenario fault injection yang memang mengharapkan sanitized 500 response.

Desain dan batas staleness dijelaskan di [ADR 0007](../decisions/0007-metadata-cache.md). Tidak ada commit/push otomatis pada tahap ini.
