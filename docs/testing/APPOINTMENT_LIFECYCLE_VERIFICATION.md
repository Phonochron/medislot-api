# Stage 6 verification: Reschedule dan lifecycle

Tanggal: 2026-10-07. PostgreSQL native 17, loopback port 55432. Integration suite memakai dedicated `medislot_test` dan runtime role `medislot_test_app`. Fixtures synthetic; tidak ada reset/TRUNCATE, penghapusan data pengguna, atau database deletion.

| Check | Hasil |
| --- | --- |
| npm run typecheck | Lulus |
| npm run lint | Lulus |
| npm test | 66 tests, 8 suites lulus |
| npm run test:integration | 101 tests, 7 suites lulus |
| npm run build | Lulus |
| npm run format:check | Lulus |
| git diff --check | Lulus |
| Fresh migration replay | Enam migrations berhasil dari database kosong |

23 unit tests baru: 14 retry classification/bounds tests dan 9 reschedule/attendance state/cutoff tests. Unit boundaries memeriksa reschedule sebelum/tepat startTime, attendance satu millisecond sebelum/tepat endTime, same-state repeat, dan terminal-state rejection. Retry tests membedakan structured native SQLSTATE, Prisma P2010 meta.code/P2034, serta business/unknown/timeout errors; tidak ada parsing error message.

32 HTTP/database integration tests baru menggunakan aplikasi/configuration/guards/DTO/envelope sebenarnya dan Prisma runtime role:

- Reschedule mempertahankan appointment id, patient, createdAt, reason, dan CONFIRMED; snapshot UTC berubah mengikuti target; source AVAILABLE, target BOOKED; audit RESCHEDULED mencatat actor/old/new slot serta previous/new status.
- Slot lama tetap memiliki history melalui audit: physical deletion/time changes ditolak SCHEDULE_HAS_HISTORY; booking ulang yang valid membuat appointment baru.
- Same-slot no-op dan request ulang ke target saat ini tidak mengubah updatedAt/audit/slot. Ownership, state, cutoff, dan participants tetap diperiksa.
- Patient sendiri/admin dapat reschedule; doctor 403; patient lain/missing resource 404. UUID, required fields, unknown identity/time overrides, serta missing token divalidasi.
- Target BOOKED/UNAVAILABLE, beda doctor, past target, dan overlap patient mengembalikan code PRD 409; snapshot appointment, kedua slot, dan audit tetap sama setelah gagal. Cancelled/started/terminal appointments ditolak.
- Inactive doctor/patient menggagalkan reschedule admin tanpa mengubah history. Request menunggu concurrent deactivation lalu membaca ulang activity sesudah lock.
- COMPLETED oleh related doctor dan NO_SHOW oleh admin sesudah endTime menghasilkan terminal record, BOOKED historical slot (active occupancy nol), dan satu audit; repeat state yang sama tidak mengubah updatedAt/audit. Perubahan terminal berbeda, cancellation/reschedule terminal, premature attendance, unrelated doctor, patient role, invalid status/extra fields ditolak.
- Reschedule/terminal persistence failures diinjeksi setelah real audit INSERT: appointment, slot, dan audit seluruhnya rollback; response 500 tersanitasi.
- Dua reschedule bersamaan ke target sama: dua 200, satu RESCHEDULED audit (request kedua no-op).
- Target booking racing reschedule: tepat satu winner; request kalah 409 SLOT_UNAVAILABLE; original booking tetap berlaku jika move kalah.
- Reschedule racing cancellation: appointment akhir CANCELLED dan slot saat ini dibebaskan; audit mengikuti operasi yang berhasil, tanpa dangling BOOKED slot.
- Reschedule racing overlapping booking patient sama/doctor berbeda: maksimal satu CONFIRMED pada target interval; request kalah PATIENT_TIME_CONFLICT.
- Dua cross-slot swaps menggunakan sorted production locks: keduanya business conflict SLOT_UNAVAILABLE, kedua booking lama tetap utuh.
- Opposing concurrent terminal statuses: satu 200, satu 409 INVALID_STATE_TRANSITION, satu terminal audit; slot historis tetap BOOKED.
- Reschedule menunggu concurrent target closure kemudian membaca UNAVAILABLE yang committed; booking lama tidak berubah.
- Transient SQLSTATE 40001 setelah real reschedule audit INSERT memaksa rollback attempt pertama: attempt kedua berhasil dengan satu audit move, tanpa partial occupancy.
- Tiga SQLSTATE 40P01 fault-injected attempts setelah audit INSERT: tepat tiga aborted attempts, response 503 TRANSACTION_RETRY_EXHAUSTED dengan requestId/pesan generik, snapshot sebelum/sesudah identik.
- Actual Repeatable Read conflict: runtime transaction membaca snapshot, owner connection memperbarui row, runtime update menghasilkan PostgreSQL serialization failure; retry kedua berhasil.
- Actual PostgreSQL deadlock: dua runtime transactions sengaja mengambil kedua slot dengan urutan berlawanan hanya dalam test; detector membatalkan satu korban, shared retry menyelesaikan kedua workers dengan tiga total attempts dan satu transient failure. Production helpers tetap memakai UUID ascending.
- Direct SQL reschedule helper melaporkan constraint appointments_one_active_per_schedule secara terstruktur, tanpa kehilangan booking lama.
- Reconciliation query menerima moved appointment dan terminal history yang konsisten.
- Reschedule yang menunggu appointment lock sampai source atau target mulai ditolak APPOINTMENT_TIME_RESTRICTION, tanpa perubahan snapshot/audit/slot. Database clock diperiksa setelah lock diperoleh.

69 integration regression tests tahap sebelumnya tetap lulus, termasuk 20 simultaneous bookings (1 sukses/19 conflicts), direct SQL patient exclusion tanpa Patient lock, snapshots/immutability, cancellation/rebooking/history, auth/ownership, schedule mutations dan runtime privilege boundaries. Unit/HTTP regression sebelumnya juga tetap lulus. Expected 500/503 error logs dari fault tests hanya mencatat event/requestId, tanpa SQL, consultation reason, token, atau credential.

Migration `20261007000200_appointment_reschedule_result` berhasil di medislot_test dan medislot_local. Fresh replay membuat `medislot_lifecycle_replay_60e78574_test`, menerapkan keenam migrations, serta memeriksa function reschedule_appointment tersedia dan `prosecdef=false` (SECURITY INVOKER). Migrations sebelumnya tidak diubah.

Build native tahap 6 menggantikan proses development project yang identitasnya diverifikasi. API pada `http://localhost:3100/api/v1`, PID 28252 saat verifikasi. Native probe: live 200, ready 200 degraded/database up/Redis down, register 201/login 200/profile 200, own appointments 200, patient admin list 403, missing-slot booking 404, missing-appointment reschedule 404, patient terminal status 403, missing token 401. Native probe memeriksa startup/route boundaries; successful lifecycle/concurrency dibuktikan pada integration suite. Logs `.local-db/api-stage6.stdout.log`/stderr diabaikan Git; credential/token tidak dicetak.

AC05 reschedule/snapshot portion, AC07, serta lifecycle/cutoff/idempotence portion AC08 terverifikasi; AC02 ownership regressions tetap lulus. Ini hasil lokal, bukan benchmark atau bukti deployment/CI. Swagger, Docker fresh runtime, coverage target MVP, P95 benchmark, caching, notification, dan GitHub publishing belum diverifikasi pada tahap ini. Dependency audit findings tahap 3 belum diselesaikan dengan forced upgrade. POST idempotency key tetap future improvement. Request dapat melewati cutoff saat retry dan kemudian mendapat business conflict sesuai state terbaru.

Kontrak: [Appointment API](../api/appointments.md). Keputusan: [ADR 0006](../decisions/0006-appointment-lifecycle.md). Tahap selanjutnya: caching/failure handling dan final MVP verification sesuai implementation plan.

## TypeScript configuration follow-up

Konfigurasi module/moduleResolution dimigrasikan dari CommonJS/node (alias node10 yang deprecated pada TypeScript 6) ke Node16 dengan isolatedModules untuk kompatibilitas ts-jest; output aplikasi tetap CommonJS. SDK settings mencakup js/ts.tsdk.path untuk VS Code terbaru. Deferred application loading di test memakai typed jest.requireActual setelah environment test disiapkan, sehingga tidak membutuhkan native ESM/experimental VM. Dependency TypeScript tetap terpin 5.9.3.

Setelah perbaikan konfigurasi, typecheck, lint, format check, build, 66 unit/HTTP tests, dan 101 integration tests dijalankan ulang dan lulus. Temporary compiled API probe pada port 3101 menghasilkan live ok dan readiness degraded/database up/Redis down; hanya proses probe yang dihentikan. Panel Problems VS Code tidak diverifikasi secara visual. Laporan ini mencatat verifikasi lokal sebelum publishing; status GitHub CI diperiksa terpisah.
