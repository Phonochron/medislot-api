# Booking dan cancellation API

Prefix `/api/v1`, bearer token wajib. Semua ID UUID. Success memakai `{ success, data, message }`; list menambahkan `meta`. Unknown fields dan `null` pada input ditolak. Private responses memakai `Cache-Control: no-store` dari konfigurasi aplikasi.

| Method | Path                           | Permission                                                             |
| ------ | ------------------------------ | ---------------------------------------------------------------------- |
| POST   | /appointments                  | PATIENT sendiri; ADMIN wajib memilih patientId; DOCTOR 403             |
| GET    | /appointments/me               | PATIENT sendiri atau DOCTOR terkait; ADMIN memakai endpoint list admin |
| GET    | /appointments/me/next          | PATIENT sendiri; janji CONFIRMED mendatang terdekat atau null          |
| GET    | /appointments                  | ADMIN                                                                  |
| GET    | /appointments/:id              | PATIENT pemilik, DOCTOR terkait, ADMIN                                 |
| PATCH  | /appointments/:id/cancellation | PATIENT pemilik, DOCTOR terkait, ADMIN                                 |
| PATCH  | /appointments/:id/reschedule   | PATIENT pemilik atau ADMIN; DOCTOR 403                                 |
| PATCH  | /appointments/:id/status       | DOCTOR terkait atau ADMIN; PATIENT 403                                 |

Resource tidak ada atau di luar ownership mengembalikan `404 RESOURCE_NOT_FOUND`, termasuk doctor yang tidak terkait. Role yang dilarang mengembalikan 403. Account pemanggil nonaktif tetap ditolak 401 oleh authentication guard.

## Booking

Patient mengirim:

```json
{ "scheduleId": "<schedule UUID>", "reason": "Optional consultation reason" }
```

Admin menambahkan `patientId`. Patient tidak boleh mengirim patientId, sekalipun miliknya sendiri. DoctorId, status, dan snapshot waktu berasal dari server; client tidak boleh mengirimnya. Reason opsional, di-trim, maksimal 500 karakter; string kosong diterima sebagai optional reason, omission disimpan `null`.

Response 201 memuat appointment CONFIRMED dengan id, patientId, scheduleId, startTime/endTime UTC, reason, status, timestamps, patient summary (id/fullName), dan schedule/doctor/speciality summary. Tidak memuat email, licenseNumber, passwordHash, birthDate, atau phoneNumber. Reason hanya tersedia melalui endpoint appointment privat bagi pihak berwenang.

Booking hanya boleh untuk slot AVAILABLE sebelum startTime, tanpa appointment CONFIRMED, dengan kedua peserta aktif. Snapshot diisi trigger database. Schedule BOOKED, appointment, dan audit CREATED disimpan dalam satu transaksi. Conflict mengembalikan 409; tidak ada record/audit parsial.

## Retrieval

`GET /appointments/me/next` mengembalikan `data.appointment`, berupa appointment CONFIRMED dengan `startTime` mendatang paling dekat atau `null`. Hanya PATIENT yang dapat mengakses endpoint ini; data dibatasi ke pasien pemanggil. Urutan memakai `startTime` ascending lalu `id` ascending.

Filter `status`, `from`, `to`, `page`, `limit`; admin juga dapat mengirim `patientId`, `doctorId`. Own-list menolak kedua filter identitas tersebut agar scope tidak dapat diganti. Status: CONFIRMED/CANCELLED/COMPLETED/NO_SHOW. Date range opsional sebagai pasangan, positive, maksimal 31 hari; appointment harus sepenuhnya berada dalam range snapshot `[from,to]`. Default tanpa range mencakup semua history.

Timestamp memerlukan timezone eksplisit (Z atau offset) dan maksimal tiga digit fraction. Pagination default page 1/limit 20, limit maksimal 100. Sort createdAt descending, id descending. Count dan rows memakai snapshot Repeatable Read dengan permission filter yang sama.

## Cancellation

```json
{ "reason": "Cancellation reason required" }
```

Reason di-trim, wajib 1–500 karakter. CONFIRMED hanya dapat dibatalkan sebelum startTime; tepat pada atau setelah startTime ditolak. Response 200 memuat record CANCELLED; consultation reason tetap utuh. Alasan cancellation disimpan pada audit CANCELLED bersama actor, previous/new status, dan oldScheduleId.

Cancellation mengunci appointment lalu slot, menyimpan CANCELLED, mengubah slot menjadi AVAILABLE, dan membuat audit secara atomik. History tidak dihapus. Request ulang pada CANCELLED mengembalikan record yang sama tanpa audit atau perubahan updatedAt/slot, termasuk setelah cutoff atau setelah slot dibooking patient lain. Validasi payload dan ownership tetap berlaku pada repeat request. COMPLETED/NO_SHOW menghasilkan INVALID_STATE_TRANSITION.

## Business errors

| Code                         | HTTP | Kondisi                                                        |
| ---------------------------- | ---- | -------------------------------------------------------------- |
| VALIDATION_ERROR             | 400  | Payload/filter/UUID invalid, identity override, reason invalid |
| RESOURCE_NOT_FOUND           | 404  | Record tidak ada atau di luar ownership                        |
| SLOT_UNAVAILABLE             | 409  | Slot tidak AVAILABLE atau sudah memiliki active booking        |
| PATIENT_TIME_CONFLICT        | 409  | Patient mempunyai CONFIRMED pada interval overlap              |
| PARTICIPANT_INACTIVE         | 409  | Doctor atau patient nonaktif saat booking                      |
| APPOINTMENT_TIME_RESTRICTION | 409  | Booking/cancellation pada atau setelah start                   |
| INVALID_STATE_TRANSITION     | 409  | Cancellation dari terminal state selain CANCELLED              |

Authentication/role/rate-limit/database/unexpected errors mengikuti tabel PRD. Tidak ada POST idempotency key pada MVP; request ulang POST dapat menghasilkan conflict, lalu client memeriksa own history. Appointment dan availability tidak dicache.

## Reschedule

```json
{ "scheduleId": "<target schedule UUID>" }
```

Response 200 menggunakan private appointment DTO yang sama. Appointment id, createdAt, patient, consultation reason, dan status CONFIRMED tetap; scheduleId dan snapshot startTime/endTime berubah melalui trigger database. Target harus AVAILABLE, mendatang, doctor sama, dan tidak bertabrakan dengan appointment CONFIRMED lain milik patient. Appointment asal juga harus CONFIRMED dan belum dimulai. Doctor/patient harus aktif, termasuk jika admin yang meminta perubahan.

Existing appointment dikunci terlebih dahulu; kedua schedules dikunci dengan UUID ascending. Setelah validasi terbaru, target menjadi BOOKED, slot lama AVAILABLE, dan audit RESCHEDULED mencatat actor, old/new schedule serta status CONFIRMED. Semua commit bersama. Jika target tidak ada/konflik, appointment, slot lama, dan audit tetap utuh. History slot lama tidak boleh dihapus atau diubah waktunya meskipun appointment telah pindah.

Permintaan ke scheduleId yang saat ini dipakai adalah no-op: 200 tanpa perubahan updatedAt, status slot, atau audit. Ownership, CONFIRMED, cutoff, dan active participants tetap divalidasi; no-op tidak mengizinkan perubahan terminal appointment atau bypass cutoff. Target beda doctor: `409 RESCHEDULE_DOCTOR_MISMATCH`. Slot tidak tersedia: SLOT_UNAVAILABLE; overlap patient: PATIENT_TIME_CONFLICT; terminal appointment: INVALID_STATE_TRANSITION; cutoff asal/target: APPOINTMENT_TIME_RESTRICTION.

## Terminal attendance

```json
{ "status": "COMPLETED" }
```

Status input hanya COMPLETED atau NO_SHOW. Doctor terkait/admin dapat mengubah CONFIRMED pada atau setelah endTime. Sebelum endTime: 409 APPOINTMENT_TIME_RESTRICTION. CANCELLED atau terminal state berbeda: 409 INVALID_STATE_TRANSITION. Tidak ada transisi kembali ke CONFIRMED dan endpoint cancellation tidak boleh mengubah terminal attendance.

Response 200 memuat record terminal. Slot historis tetap BOOKED, active occupancy menjadi nol, dan audit action COMPLETED/NO_SHOW mencatat previous/new status serta old/new scheduleId yang sama. Repeat status yang sama mengembalikan record tanpa audit, updatedAt, atau slot mutation baru. Permission/ownership selalu diperiksa. Account peserta nonaktif tidak menghapus history; admin tetap dapat mencatat attendance setelah endTime.

## Transient transaction failures

Seluruh appointment mutations dan schedule writes memakai bounded retry untuk PostgreSQL deadlock `40P01`, serialization `40001`, atau Prisma `P2034`. Raw Prisma `P2010` dibaca dari `meta.code`, tanpa parsing SQL message. Maksimal **tiga total attempts**, dengan backoff 20/40 ms, maxWait 5 s dan transaction timeout 20 s per attempt. Retry menjalankan ulang transaksi lengkap setelah rollback, termasuk membaca ulang state, ownership, availability, participants, dan cutoff.

Unique/exclusion conflicts, validation/business errors, timeout, serta unknown failures tidak diretry. Setelah attempt ketiga gagal transient, response adalah **503 TRANSACTION_RETRY_EXHAUSTED** dengan requestId dan pesan generik; database connection outage tetap DATABASE_UNAVAILABLE. Tidak ada notification/network side effect di dalam retry callback. Client dapat mencoba lagi dan memeriksa own history; POST tetap tanpa idempotency key.

Reconciliation read-only tersedia di [appointment-reconciliation.sql](../operations/appointment-reconciliation.sql). Query mendeteksi status slot yang menyimpang, termasuk BOOKED tanpa confirmed/terminal appointment. Query tidak memperbaiki data otomatis; fixtures direct SQL pada test lama sengaja tidak selalu menyinkronkan status slot.
