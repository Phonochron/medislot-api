# Booking dan cancellation API

Prefix `/api/v1`, bearer token wajib. Semua ID UUID. Success memakai `{ success, data, message }`; list menambahkan `meta`. Unknown fields dan `null` pada input ditolak. Private responses memakai `Cache-Control: no-store` dari konfigurasi aplikasi.

| Method | Path | Permission |
| --- | --- | --- |
| POST | /appointments | PATIENT sendiri; ADMIN wajib memilih patientId; DOCTOR 403 |
| GET | /appointments/me | PATIENT sendiri atau DOCTOR terkait; ADMIN memakai endpoint list admin |
| GET | /appointments | ADMIN |
| GET | /appointments/:id | PATIENT pemilik, DOCTOR terkait, ADMIN |
| PATCH | /appointments/:id/cancellation | PATIENT pemilik, DOCTOR terkait, ADMIN |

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

Filter `status`, `from`, `to`, `page`, `limit`; admin juga dapat mengirim `patientId`, `doctorId`. Own-list menolak kedua filter identitas tersebut agar scope tidak dapat diganti. Status: CONFIRMED/CANCELLED/COMPLETED/NO_SHOW. Date range opsional sebagai pasangan, positive, maksimal 31 hari; appointment harus sepenuhnya berada dalam range snapshot `[from,to]`. Default tanpa range mencakup semua history.

Timestamp memerlukan timezone eksplisit (Z atau offset) dan maksimal tiga digit fraction. Pagination default page 1/limit 20, limit maksimal 100. Sort createdAt descending, id descending. Count dan rows memakai snapshot Repeatable Read dengan permission filter yang sama.

## Cancellation

```json
{ "reason": "Cancellation reason required" }
```

Reason di-trim, wajib 1–500 karakter. CONFIRMED hanya dapat dibatalkan sebelum startTime; tepat pada atau setelah startTime ditolak. Response 200 memuat record CANCELLED; consultation reason tetap utuh. Alasan cancellation disimpan pada audit CANCELLED bersama actor, previous/new status, dan oldScheduleId.

Cancellation mengunci appointment lalu slot, menyimpan CANCELLED, mengubah slot menjadi AVAILABLE, dan membuat audit secara atomik. History tidak dihapus. Request ulang pada CANCELLED mengembalikan record yang sama tanpa audit atau perubahan updatedAt/slot, termasuk setelah cutoff atau setelah slot dibooking patient lain. Validasi payload dan ownership tetap berlaku pada repeat request. COMPLETED/NO_SHOW menghasilkan INVALID_STATE_TRANSITION.

## Business errors

| Code | HTTP | Kondisi |
| --- | --- | --- |
| VALIDATION_ERROR | 400 | Payload/filter/UUID invalid, identity override, reason invalid |
| RESOURCE_NOT_FOUND | 404 | Record tidak ada atau di luar ownership |
| SLOT_UNAVAILABLE | 409 | Slot tidak AVAILABLE atau sudah memiliki active booking |
| PATIENT_TIME_CONFLICT | 409 | Patient mempunyai CONFIRMED pada interval overlap |
| PARTICIPANT_INACTIVE | 409 | Doctor atau patient nonaktif saat booking |
| APPOINTMENT_TIME_RESTRICTION | 409 | Booking/cancellation pada atau setelah start |
| INVALID_STATE_TRANSITION | 409 | Cancellation dari terminal state selain CANCELLED |

Authentication/role/rate-limit/database/unexpected errors mengikuti tabel PRD. Tidak ada POST idempotency key pada MVP; request ulang POST dapat menghasilkan conflict, lalu client memeriksa own history. Transient transaction retry, reschedule, dan terminal attendance endpoints dilengkapi pada tahap 6. Appointment dan availability tidak dicache.

Reconciliation read-only tersedia di [appointment-reconciliation.sql](../operations/appointment-reconciliation.sql). Query mendeteksi status slot yang menyimpang, termasuk BOOKED tanpa confirmed/terminal appointment. Query tidak memperbaiki data otomatis; fixtures direct SQL pada test lama sengaja tidak selalu menyinkronkan status slot.
