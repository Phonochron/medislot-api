# MVP security review

> Pembaruan finalisasi: laporan di bawah mempertahankan hasil pada saat tahap ini dikerjakan. Bukti CI terbaru untuk commit 270156e sudah diperiksa: 196 MVP tests, 13 notification tests tanpa skip, serta fresh core Compose lulus. Lihat [laporan finalisasi](FINALIZATION_VERIFICATION.md) untuk status saat ini dan batas profile notification/deployment.

Tanggal: 2026-10-07. Review aplikasi portfolio synthetic; bukan sertifikasi compliance healthcare atau klaim production readiness.

## Boundary yang terverifikasi

- Register hanya PATIENT; normalized email uniqueness; bcrypt cost 12; password minimum 12 karakter / maksimum 72 UTF-8 bytes. Hash tidak masuk response.
- JWT issuer/audience/HS256/expiry dan current principal dari PostgreSQL; token expired/invalid dan inactive account ditolak. Role escalation/unknown DTO fields ditolak. Ownership lintas patient/doctor diuji; private resource di luar scope 404.
- Public selectors mengecualikan private email/license/userId/patient medical reason. Appointment reason hanya pada private appointment milik actor yang diizinkan. Cache hanya metadata publik dan tidak menggantikan active-account/availability checks.
- Parameterized Prisma/raw SQL, runtime account bukan owner, table-specific grants, audit append-only, snapshot/history guards, unique/exclusion constraints. SQL errors/connection strings/credentials tidak dikirim ke client.
- Body limit 32 KiB, Helmet, CORS explicit origins, rate limits global/register/login, requestId lokal, no-store private responses, structured log route template tanpa body/query/token. Limiter per-process, tidak mengklaim distributed quota.
- Manual bootstrap tanpa default credentials; opt-in synthetic seed menolak production. Private .env, logs, local database, build dan coverage diabaikan Git. Swagger UI tidak persist token dan tidak memakai remote validator.

Evidence: regression authentication/core-domain/booking/lifecycle/privilege/concurrency tests, MVP journey, OpenAPI HTTP tests, serta fresh migration/seed verifier. Review ini tidak mencakup penetration test pihak ketiga, disaster recovery, key rotation, atau real medical data.

## Dependency audit dan remaining issues

Audit setelah scoped YAML patch mencatat **44 advisori dependency: 39 high dan 5 moderate, 0 critical**. Angka ini mencakup rantai transitive; bukan 44 root vulnerabilities independen. Affected chains mencakup Jest/coverage tooling, ESLint/micromatch/braces, legacy YAML tooling, dan Prisma config/deepmerge-ts. Audit masih exit nonzero; dependency tree tidak dinyatakan bersih.

Dependency Swagger js-yaml diperbarui dari 5.4.0 ke **5.4.2** melalui scoped override. [Advisori YAML](https://github.com/advisories/GHSA-r3ph-w7gj-g6xm) menyatakan rentang sampai 5.4.0 terkena CPU exhaustion. `npm ls js-yaml` memastikan Swagger memakai 5.4.2. Rantai tooling lain dapat memakai major YAML berbeda; scoped override tidak mengganti semuanya secara paksa.

Prisma CLI/config masih menarik deepmerge-ts <8, dengan [advisori recursive graph exhaustion](https://github.com/advisories/GHSA-ggr8-5vv4-36mx). Jalur request API yang diperiksa tidak menerima Prisma config atau arbitrary YAML dari client; ini membatasi reachability berdasarkan inspeksi code, tetapi tidak menghilangkan advisori. Optional peer CLI juga dapat tetap muncul pada production audit/prune, sehingga tidak disebut hanya dev tanpa pemeriksaan packaging lebih lanjut.

Upgrade Jest/Prisma/transitive major perlu pekerjaan compatibility tersendiri, migration/raw SQL replay, serta regression suite. `npm audit fix --force` tidak dijalankan. Sebelum hosting production, selesaikan advisori/packaging review dan operational security sesuai lingkungan tujuan. Docker/Redis/live CI masih belum terverifikasi pada mesin ini.
