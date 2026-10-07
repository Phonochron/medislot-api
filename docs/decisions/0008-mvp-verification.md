# ADR 0008: Verification gate yang dapat direproduksi

Tanggal: 2026-10-07. Status: implementasi verification tooling tersedia; full acceptance masih bergantung pada Docker/Redis.

Swagger menggunakan @nestjs/swagger 11.4.7 agar kompatibel dengan NestJS 11. DTO memakai ApiProperty eksplisit: metadata tersedia pada build Nest maupun ts-jest tanpa compiler plugin khusus. `ApiEndpoint` menyusun response envelope, pagination, serta error responses bersama; response schemas membedakan proyeksi publik dan privat.

Auth Public/Roles decorators juga menambahkan metadata dokumentasi. Bearer security merupakan default OpenAPI; public routes meniadakannya. Role list berasal dari decorator yang sama dengan guard agar tidak ada tabel permission duplikat dalam controller. Ownership tetap aturan service dan didokumentasikan 404. Swagger UI tidak menyimpan Authorization token dan tidak memakai remote validator; JSON tersedia di `/api/docs-json`.

Coverage MVP menggabungkan unit, HTTP, integration, dan E2E pada satu Jest run dengan database terisolasi. Threshold 70% diberlakukan untuk statements/branches/functions/lines secara global dan setiap business service. Report terpisah dari snapshot unit-only; tidak ada test branch yang dikeluarkan hanya untuk menaikkan angka coverage. Modules dan main tetap dikecualikan sesuai konfigurasi baseline.

Runtime rate limiter didaftarkan melalui useExisting agar benchmark test application bisa menggantinya tanpa production flag atau perubahan limit. Benchmark membuat database dan role sendiri, memakai runtime privileges, JWT guards, HTTP stack, audit, serta PostgreSQL constraints yang sama. Benchmark tidak memakai mocks database. Rate limiting sengaja dikecualikan dari latency benchmark; pengujian security tetap memverifikasi limiter.

Booking baseline memakai pool slot terpisah per worker, kemudian membatalkan booking sebelum request berikutnya. Ini mencegah slot habis dan contention sengaja. Cancellation memberi beban tambahan pada database, tetapi durasinya tidak dimasukkan ke latency POST. History tumbuh selama run dan dilaporkan. Contention AC04/AC05 diukur lewat integration concurrency tests terpisah. Redis warm/cold tidak diklaim bila Redis tidak tersedia; startup/warmup database tidak disamakan dengan cold disk cache.

CI quality menjalankan migration replay, seed safety, coverage gates, benchmark metrics test, dan build. Job Compose terpisah memakai fresh isolated runner volume dan memeriksa readiness serta OpenAPI setelah automatic migration. File CI bukan bukti bahwa live job sudah lulus.

Swagger menarik js-yaml 5.4.0 yang terkena [GHSA-r3ph-w7gj-g6xm](https://github.com/advisories/GHSA-r3ph-w7gj-g6xm); scoped override pin ke 5.4.2 memperbaiki dependency itu tanpa major framework upgrade. Sisa advisori Prisma/Jest/tooling dicatat sebagai issues; audit tidak disembunyikan lewat force upgrade atau disebut bersih.

Referensi: [Nest OpenAPI](https://docs.nestjs.com/openapi/introduction), [DTO metadata](https://docs.nestjs.com/openapi/types-and-parameters).
