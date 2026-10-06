# Verifikasi Tahap 3 Authentication

Tanggal: 2026-10-06. Environment: Windows, Node.js 26.1.0, NestJS 11.2.7, Prisma 6.19.3, @nestjs/jwt 11.0.1, native PostgreSQL 17. Target Node Docker/CI tetap 24.11.1; Docker dan GitHub CI belum dijalankan untuk perubahan ini.

## Hasil checks

| Check | Hasil |
| --- | --- |
| npm run lint | Lulus |
| npm run typecheck | Lulus |
| npm test | 29 tests, 5 suites lulus |
| npm run test:integration | 29 tests, 4 suites lulus |
| npm run build | Lulus |
| npm run format:check | Lulus |
| node scripts/smoke-http.mjs | Build berjalan, live 200, ready 200 degraded |

Integration suite menggunakan `medislot_test` terisolasi pada loopback port 55432. Owner hanya dipakai untuk synthetic fixtures; HTTP authentication memakai role runtime `medislot_test_app`. Tidak ada TRUNCATE/reset, penghapusan database, atau perubahan pada account development pengguna. Cluster test dihentikan setelah verifikasi. Redis tidak berjalan: smoke readiness memverifikasi database up/Redis down, bukan successful Redis connection.

12 Authentication integration tests memverifikasi secure-by-default/public health, register PATIENT atomic dengan normalized email dan bcrypt cost 12, duplicate email/privilege injection/date/UTF-8 validation, login admin dan patient, JWT lifetime, safe profile response, generic credential failures, invalid/expired/missing-expiry/wrong-audience/wrong-algorithm/unknown-subject tokens, RBAC dari database, own profile whitelist/update, admin pagination/detail/self-deactivation, deactivate/reactivate, doctor profile permission, rate limiting, dan safe 503 database failures. Test database failure terakhir menggunakan injected Prisma connection error; tidak mematikan PostgreSQL secara nyata.

17 integration tests tahap 2 tetap lulus, termasuk concurrent booking/snapshot/history/profile lock dan runtime privilege boundaries. Unit suite menambahkan password truncation guard, unknown-user comparison, token duration overflow, hashing orchestration, failed-login signing prevention, dan deactivation saat password verification.

Run awal authentication setup melewati hook timeout 20 detik saat checks berat berjalan bersamaan. Setup hook diberi budget 60 detik untuk import/initialization; suite kemudian diuji sendiri dan seluruh integration suite dijalankan ulang secara berurutan, lulus dalam sekitar 24 detik. Timeout assertion HTTP/business test tidak diubah.

## Batas verifikasi

Audit terbaru `npm audit --json` untuk **seluruh dependency graph**, termasuk dev dependencies, melaporkan 44 entries: 39 high, 5 moderate, 0 critical. Snapshot tersedia di [dependency-audit-authentication.json](dependency-audit-authentication.json). Direct packages yang ditandai adalah Jest/@types/jest, typescript-eslint, dan Prisma; module JWT tidak ditandai dalam snapshot ini. Entries dapat berasal dari chain advisory yang sama, sehingga bukan berarti 44 root vulnerabilities berbeda. Hasil ini tidak dapat dibandingkan langsung dengan audit Foundation `--omit=dev` yang melaporkan 3 high. Tooling upgrades/Prisma advisory perlu ditangani dalam pekerjaan dependency maintenance sebelum production deployment; tidak dilakukan forced major upgrade pada tahap Authentication.

AC01 lulus; authentication/role portion AC02 lulus. Ownership doctor/patient untuk appointment domain dilengkapi tahap 4–6. Admin login memakai synthetic account dengan bcrypt hash dan role ADMIN; bootstrap seed sendiri telah diuji pada tahap 2. Tidak ada default credential yang diperkenalkan.

Belum ada refresh token/logout/password reset, token revocation store, distributed limiter, production proxy/HTTPS verification, benchmark P95, atau coverage target MVP. Reactivation dapat mengizinkan token lama yang belum expired. Role/isActive dicek saat request mulai; request yang sudah lolos guard tidak otomatis dibatalkan bila account dinonaktifkan bersamaan.

Laporan ini mencatat verifikasi lokal sebelum publishing; status GitHub CI diperiksa terpisah. Source, endpoint payload, dan keputusan desain tersedia di [Authentication API](../api/authentication.md) serta [ADR 0003](../decisions/0003-authentication.md).
