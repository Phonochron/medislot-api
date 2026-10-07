# Finalisasi dan demo backend

Tanggal: 2026-10-07. Scope: dokumentasi yang sesuai implementasi, bukti CI terbaru, repeatable backend demonstration, dan Swagger interaktif dengan data sintetis. Tidak membuat release/deployment atau mengirim email/SMS nyata.

## Bukti CI yang sudah diperiksa

Run [37626636505](https://github.com/Phonochron/medislot-api/actions/runs/37626636505), commit **270156e530a2a3ba1d76f52cab6ab6b3ef97cd80**, completed/success. Job quality dan compose serta semua steps berhasil. Log diperiksa, bukan hanya keberadaan workflow YAML.

| Pemeriksaan pada commit tersebut | Hasil |
| --- | --- |
| Combined MVP | **196 tests / 22 suites passed**, tidak ada skip; real Redis suite termasuk |
| Notification | **13 passed, 0 skipped**; real RabbitMQ/PG requeue, reconnect, duplicate handling dan confirmed DLQ termasuk |
| Migration/seed replay | Lulus; tujuh migrations, repeat deploy, integrity checks, seed opt-in/idempotence/production refusal |
| Quality/build | Prisma generation/validation, format, lint, typecheck, benchmark metrics test, build dan coverage gate lulus |
| Fresh core Compose | Database up, Redis up, OpenAPI present, public reads passed |

Ini memperbarui batas snapshot lokal tahap 8/9: Redis dan RabbitMQ nyata kini mempunyai bukti integration CI; core Compose mempunyai bukti runtime CI. **Profile notifications dengan worker/database terpisah belum mempunyai end-to-end container evidence.** Test broker memakai kelas yang sama, tetapi bukan deployment service processes penuh.

## Perubahan finalisasi

- README dipadatkan menjadi setup aktual, scope, API links, demo, checks dan struktur nyata. Blueprint folder kosong serta status lama dihapus dari README.
- `scripts/demo-backend.mjs` mengoordinasikan demo; fixture, HTTP transcript, journey, configuration dan notification inspection dipisahkan dalam `scripts/demo/`.
- Demo membuat database baru dan credentials acak, memakai migration/seed resmi, serta menjalankan Nest app/configuration nyata dengan runtime role terbatas dan rate limiter normal.
- Skenario menguji public directory, login/provisioning, booking, double-booking conflict, ownership 404, doctor reason access, reschedule, cancellation repeat dan slot availability/history.
- Transcript hanya menyimpan label, method, route template, HTTP status dan passed; credentials/JWT/private responses tidak masuk laporan. Output lokal dan interactive session diabaikan Git/Docker.
- Notification default hanya memeriksa tiga PENDING outbox events dan mencatat 0 receipts. Configured RabbitMQ mode menjalankan kelas notification yang sama dan memeriksa publication/receipt counts; broker yang unavailable menyebabkan failure.
- Profile Compose `backend-demo` memberikan entry point headless yang terpisah. CI ditambah demo unit checks, journey setelah build dengan broker nyata, dan upload artifact tersanitasi.

## Bukti lokal untuk perubahan baru

Native: Windows, Node **26.1.0**, PostgreSQL **17.4**, development cluster loopback 55432. API development localhost:3100 dan data existing tetap dipertahankan. Demo memakai database `medislot_demo_<uuid>_test` baru; tidak ada reset/drop database.

| Check | Hasil |
| --- | --- |
| Demo unit checks | 3 passed: fail-closed configuration dan transcript privacy |
| Native automated demo | 22 HTTP steps passed, termasuk expected 409/404; tepat 3 outbox events, PENDING, 0 receipts |
| Repeatability | Dua automated runs dan satu interactive run berhasil, masing-masing membuat database sintetis baru |
| Swagger interaktif | UI 200, OpenAPI JSON 200, real patient login 200, own appointment history 200/CANCELLED |
| API existing | localhost:3100 liveness 200 setelah interactive demo berjalan |
| Format/lint/typecheck/build | Lulus untuk perubahan finalisasi |
| Compose configuration | Profile backend-demo dan notifications config --quiet lulus; hanya konfigurasi |
| Link/output hygiene | README/demo/final report links valid; .demo-output report/session diabaikan Git; sample result diperiksa tanpa credentials/token/private payload |
| Artifact | [sample-result.json](../demo/sample-result.json), salinan hasil nyata tanpa secrets/tokens |

Sesi Swagger interaktif disiapkan pada port loopback acak; private session file menyimpan processId/baseUrl dan account login untuk inspeksi lokal. Perubahan finalisasi ini belum dipush pada task ini; CI sukses di atas mengacu commit tahap 9, bukan workflow/demo tooling baru.

## Batas dan pekerjaan berikutnya

Docker engine lokal belum dapat start; profile backend-demo/notifications runtime tidak diklaim sudah diuji lokal. Local demonstration memakai PostgreSQL fallback tanpa Redis dan tanpa RabbitMQ. Demo RabbitMQ baru harus lulus pada CI setelah perubahan dipush; previous real broker suite telah lulus pada commit tahap 9.

Performance report tahap 8 adalah hasil historis sebelum outbox write; bukan P95 versi terbaru. Advisory dependency yang tercatat pada [security review](SECURITY_REVIEW.md) belum dianggap terselesaikan. Tidak ada claim production hosting, real medical-data readiness, HA, external-provider exactly-once delivery, atau frontend completion.

Demo instructions: [BACKEND_DEMO.md](../demo/BACKEND_DEMO.md). Notification operations: [runbook](../operations/notifications.md). Scope MVP tetap mengikuti [PRD v1.2](../requirements/Healthcare_Appointment_Backend_PRD_v1.2.md).
