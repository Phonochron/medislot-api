co# MediSlot API

**Healthcare appointment backend dengan fokus pada integritas booking dan kontrol akses.**

MediSlot menyediakan API untuk pencarian dokter, pengelolaan slot konsultasi, booking, reschedule dan cancellation. PostgreSQL menjaga agar request concurrent tidak menghasilkan double booking atau appointment pasien yang bertumpuk. Proyek menggunakan modular monolith NestJS dengan notification worker opsional yang terpisah.

## Masalah dan solusi

| Masalah                                    | Implementasi                                                         | Alasan                                                                |
| ------------------------------------------ | -------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Dua request mengambil slot yang sama       | Partial unique index, row locks, transaksi                           | Konflik ditolak database dan state tetap konsisten                    |
| Appointment pasien/dokter overlap          | PostgreSQL range exclusion constraints + btree_gist                  | Invariant tidak hanya bergantung pada application convention          |
| Reschedule gagal di tengah proses          | Update appointment, dua slots, audit dan outbox dalam satu transaksi | Booking asal tetap valid jika transaksi rollback                      |
| JWT masih valid setelah akun dinonaktifkan | Principal/isActive dibaca dari database tiap protected request       | Deactivation berlaku pada request berikutnya                          |
| Cache/broker unavailable                   | Database fallback dan transactional outbox                           | Cache/notification network tidak menjadi penentu keberhasilan booking |
| Event terkirim berulang                    | Stable eventId, durable inbox, atomic demo receipts                  | Consumer dapat memproses at-least-once delivery secara idempotent     |

## Teknologi dan struktur

NestJS 11, TypeScript, Prisma 6, PostgreSQL, Redis, RabbitMQ, Jest, Docker Compose dan GitHub Actions. Controllers menangani HTTP/DTO, feature services menangani business rules, helper transactions dan SQL migrations menjaga locking/integrity. Notification package mempunyai dependencies, migration dan Dockerfile sendiri.

Versi runtime/dependencies dipin. PostgreSQL features khusus memakai reviewed SQL migrations; Prisma tetap digunakan untuk CRUD dan transactions. Pilihan arsitektur dan trade-offs tersedia pada [ADRs](docs/decisions/0009-notification-outbox.md) dan [system architecture](docs/architecture/system.md).

## Bukti yang dapat diperiksa

- [CI commit 270156e](https://github.com/Phonochron/medislot-api/actions/runs/37626636505): 196 MVP tests / 22 suites, 13 notification tests, tanpa skips; real Redis/RabbitMQ integration dan fresh core Compose lulus.
- [Demo walkthrough](docs/demo/BACKEND_DEMO.md): 22 HTTP steps dari login/provisioning sampai cancellation/history, termasuk conflict 409 dan ownership 404.
- [Measured demo result](docs/demo/sample-result.json): hasil run lokal tersanitasi, tiga outbox events PENDING, tanpa klaim email/SMS delivery.
- [Finalization evidence](docs/testing/FINALIZATION_VERIFICATION.md): membedakan hasil lokal, CI baseline dan batas yang belum diverifikasi.
- [API contracts](docs/api/appointments.md) dan Swagger lokal: payload, permissions, status transitions serta error codes.

Angka tests di atas mengacu commit yang ditautkan, bukan klaim untuk kandidat yang belum menjalankan CI. Kandidat v1.0.0 mencakup tooling/demo yang lebih baru; lihat [release verification](docs/releases/VERIFICATION.md).

## Deskripsi singkat untuk portfolio card

> Backend appointment dengan NestJS dan PostgreSQL yang menjaga integritas booking, reschedule atomik, serta akses berbasis role dan ownership. Dilengkapi Swagger, Redis fallback, notification outbox dan pengujian concurrency.

## Cara memperagakan

Mulai dari README dan jalankan demo sintetis. Perlihatkan directory, booking CONFIRMED, penolakan booking kedua, ownership 404, reschedule dan cancellation. Jelaskan bahwa audit/outbox commit bersama dan notification default hanya demo receipt. Tidak diperlukan frontend untuk memperlihatkan kontrak serta behavior API.

Repository saat ini private dan belum memiliki public deployment; link GitHub memerlukan akses yang sesuai. Tidak ada klaim peran tim atau kontribusi individu yang belum dikonfirmasi. Payment, frontend dan pengiriman email/SMS nyata tidak termasuk scope. [Security review](docs/testing/SECURITY_REVIEW.md) mencatat advisory dan batas sebelum production hosting.
