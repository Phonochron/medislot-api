# Foundation runtime dan module boundaries

Status: implemented; container runtime verification pending.

Foundation memakai NestJS 11, TypeScript strict, CommonJS build, dan Prisma 6.19.3 dengan generated client. Exact versions serta package-lock.json menjaga reproducibility. Prisma major terbaru tidak diadopsi secara otomatis: upgrade adapter/module format/migration behavior ditinjau sebelum tahap domain.

AppModule mengomposisikan configuration, throttling, health, dan logging modules. DatabaseModule serta CacheModule mengekspor service masing-masing; feature modules berikutnya mengimpor dependency yang diperlukan secara eksplisit. Tidak ada global database singleton module, generic repository, ataupun domain service placeholder yang mengaku sudah berfungsi.

configureApplication dipakai runtime dan HTTP tests agar parser, middleware, pipes, filters, dan interceptors tetap konsisten. Request IDs dibuat server; request logs tidak menyertakan URL/query/body/headers. Body parsing dilakukan setelah request context supaya error parsing memiliki requestId.

Limiter menggunakan memory per process untuk Foundation. Ini menghindari dependency Redis pada jalur keamanan dasar dan tetap bekerja ketika cache mati. Batas lintas instance, reverse-proxy trust policy, dan auth-specific limits memerlukan keputusan tambahan pada tahap terkait.

Prisma probe memakai SELECT 1 tanpa domain tables. Migrations tidak dijalankan pada Foundation karena belum tersedia; stage 2 wajib menambahkan migration-first startup beserta PostgreSQL constraints dan triggers. Runtime container menggunakan non-root user dan local Compose ports di-bind pada loopback. Compose PostgreSQL account hanya untuk development, bukan least-privilege production account.

Sumber framework: [NestJS rate limiting](https://docs.nestjs.com/security/rate-limiting), [NestJS Helmet](https://docs.nestjs.com/v11/security/helmet), dan [Prisma migration guidance](https://docs.prisma.io/docs/orm/v6/prisma-migrate/workflows/unsupported-database-features). Hasil lokal dan dependency risks tersedia dalam docs/testing/FOUNDATION_VERIFICATION.md.
