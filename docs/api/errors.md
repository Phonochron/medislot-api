# Error contract

Global envelope: `success=false`, `statusCode`, `code`, `message`, dan server-generated `requestId`. Message validation dapat berupa array; 500/503 selalu generic tanpa SQL/credential/stack. Private resource di luar ownership mengembalikan 404; role yang salah 403. Body lebih dari 32 KiB mengembalikan 413 VALIDATION_ERROR.

| Code | HTTP | Kondisi |
| --- | --- | --- |
| VALIDATION_ERROR | 400 / 413 | DTO, unknown field, atau rentang tanggal invalid |
| INVALID_CREDENTIALS | 401 | Login salah atau account nonaktif; pesan generik |
| UNAUTHENTICATED | 401 | Token invalid/expired atau user nonaktif pada protected request |
| FORBIDDEN | 403 | Role tidak diizinkan |
| RESOURCE_NOT_FOUND | 404 | Tidak ada atau di luar ownership |
| EMAIL_ALREADY_EXISTS | 409 | Email normalized sudah digunakan |
| LICENSE_ALREADY_EXISTS | 409 | License number duplikat |
| SPECIALITY_ALREADY_EXISTS | 409 | Nama speciality duplikat |
| SPECIALITY_IN_USE | 409 | Speciality masih direferensikan doctor |
| SLOT_UNAVAILABLE | 409 | Slot BOOKED/UNAVAILABLE atau active unique constraint |
| SCHEDULE_TIME_CONFLICT | 409 | Exclusion constraint overlap doctor |
| PATIENT_TIME_CONFLICT | 409 | Exclusion constraint overlap patient |
| SCHEDULE_HAS_ACTIVE_APPOINTMENT | 409 | Doctor/admin mengubah waktu, menutup, atau menghapus slot aktif |
| SCHEDULE_HAS_HISTORY | 409 | Menghapus slot atau mengubah doctor/waktu dengan history |
| INVALID_STATE_TRANSITION | 409 | Transisi terminal tidak sah |
| APPOINTMENT_TIME_RESTRICTION | 409 | Booking/cancel/reschedule/status di luar batas waktu |
| RESCHEDULE_DOCTOR_MISMATCH | 409 | Target slot bukan doctor yang sama |
| PARTICIPANT_INACTIVE | 409 | Doctor/patient nonaktif saat booking atau reschedule |
| SELF_DEACTIVATION_NOT_ALLOWED | 409 | Admin mencoba menonaktifkan diri |
| RATE_LIMIT_EXCEEDED | 429 | Rate limit terlampaui |
| INTERNAL_ERROR | 500 | Unexpected error atau pelanggaran internal snapshot sync |
| DATABASE_UNAVAILABLE | 503 | Database tidak tersedia |
| TRANSACTION_RETRY_EXHAUSTED | 503 | Transient database conflict setelah bounded retry |
| CONFLICT | 409 | Generic conflict fallback; domain routes memakai code khusus bila diketahui |

Schema dan enum code juga tersedia di `/api/docs-json`. Detail endpoint ada di authentication.md, core-domain.md, dan appointments.md.
