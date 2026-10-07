# Stage 5 verification: Booking dan cancellation

Tanggal: 2026-10-07. Implementasi lokal, PostgreSQL native 17 pada loopback 55432. Integration suite memakai `medislot_test` dengan runtime role `medislot_test_app`; tidak memakai database development/production. Semua fixtures synthetic. Tidak ada reset/TRUNCATE atau penghapusan database.

| Check | Hasil |
| --- | --- |
| npm run typecheck | Lulus |
| npm run lint | Lulus |
| npm test | 43 tests, 7 suites lulus (6 unit cutoff/state tests baru) |
| npm run test:integration | 69 tests, 6 suites lulus (23 HTTP integration tests tahap 5) |
| npm run build | Lulus |
| npm run format:check | Lulus |
| Fresh migration replay | Kelima migrations lulus dari database kosong |

Booking-cancellation suite menjalankan HTTP dengan konfigurasi aplikasi sebenarnya, global validation/authentication/role guards, response envelopes, dan Prisma runtime role. Cakupan:

- Creation CONFIRMED, trigger snapshot, BOOKED occupancy, CREATED actor/status/slot audit, private response field boundaries.
- DTO validation, UUID, whitelist, optional reason/max 500, derived patient identity, admin required patientId, missing resources, doctor booking 403, authentication 401.
- Private details lintas dua patient/dua doctor: unrelated 404; reason hanya pada authorized detail, Cache-Control no-store. Own lists/pagination dan admin patientId/doctorId/status/date-range filters tidak membocorkan scope.
- Cancellation reason wajib, ownership, doctor/admin cancellation, cutoff, terminal rejection, preserved consultation reason/history, CANCELLED audit, adjacent patient appointments.
- Cancel/rebook menghasilkan record historis baru; repeat cancellation mempertahankan updatedAt dan tidak mengubah slot/appointment baru. Concurrent cancellation menghasilkan satu CANCELLED audit.
- Booking inactive doctor/patient ditolak; deactivation mempertahankan history dan admin dapat cancellation. Booking yang menunggu concurrent account deactivation membaca ulang activity setelah lock.
- Minimal 20 HTTP requests dari patient berbeda ke satu slot: **1 response 201, 19 response 409 SLOT_UNAVAILABLE; satu appointment aktif dan satu CREATED audit**.
- Concurrent patient yang sama pada dua doctor dengan interval overlap: **1 response 201, 1 response 409 PATIENT_TIME_CONFLICT**; slot kalah tetap AVAILABLE, tanpa appointment/audit parsial. Direct SQL tanpa Patient lock tetap diuji regression suite tahap 2.
- Booking dan cancellation menunggu real database row lock sampai melewati cutoff: keduanya 409 APPOINTMENT_TIME_RESTRICTION, tanpa perubahan state. Unit tests memeriksa satu millisecond sebelum, tepat pada, serta sesudah start.
- Fault injection setelah audit INSERT nyata pada create dan cancel: HTTP 500 tersanitasi; appointment, slot, dan audit rollback seluruhnya. Expected error logs hanya mencatat requestId/event, bukan reason/SQL/credential.
- Cancel racing dengan booking baru mempertahankan occupancy yang konsisten. Reconciliation SQL menerima state konsisten dan mendeteksi drift yang sengaja dibuat pada synthetic fixture.
- HTTP flow register/login → public doctor/slot discovery → booking → own list/detail → cancellation → filtered history lulus.

46 integration regression tests sebelumnya tetap lulus: Authentication 12, Core Domain 17, database/concurrency/runtime privileges 17. Run pertama menemukan overlap antar-fixture pada terminal-state test; fixture diperbaiki memakai patient terpisah per state. Suite lengkap kemudian dijalankan ulang dan lulus.

Migration kelima `20261007000100_appointment_create_result` berhasil pada `medislot_test` dan `medislot_local`. Fresh replay memakai database baru `medislot_booking_replay_548d1de0_test`, memeriksa lima migrations finished, function create_appointment tersedia, serta `prosecdef=false` (SECURITY INVOKER). Migrations lama tidak diubah.

Build native tahap 5 berjalan pada `http://localhost:3100/api/v1` (PID 3368 saat verifikasi). Live 200, ready 200 degraded (database up, Redis down), synthetic register 201/login 200/profile 200, own appointment list 200, patient admin appointment list 403, booking ke missing schedule 404, dan missing token 401. Credential/token tidak dicetak. Flow booking/cancel lengkap dibuktikan pada HTTP integration suite; native probe ini memeriksa startup dan route wiring. Logs lokal berada di `.local-db/api-stage5.stdout.log` dan `.local-db/api-stage5.stderr.log` (ignored).

AC04, bagian booking AC05, dan AC06 terverifikasi. AC02 appointment ownership dan bagian cancellation/deactivation/cutoff AC08 tercakup; reschedule dan terminal attendance endpoints masih tahap 6. Transient retry, Swagger, Docker runtime, benchmark P95, target coverage MVP, cache, GitHub CI/publishing, dan notification belum diverifikasi pada tahap ini. Dependency audit findings tahap 3 belum diselesaikan dengan forced upgrade. POST idempotency key tetap future improvement.

Kontrak: [Appointment API](../api/appointments.md). Keputusan: [ADR 0005](../decisions/0005-booking-cancellation.md). Query diagnostik: [reconciliation](../operations/appointment-reconciliation.sql).
