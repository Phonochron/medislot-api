# Core Domain API

Prefix `/api/v1`. Protected routes memakai bearer token. Semua ID UUID. Success/list/error envelopes sama dengan Authentication; DELETE yang berhasil mengembalikan 204 tanpa body. Unknown fields dan `null` pada field wajib/required-on-present ditolak.

| Method | Path | Permission |
| --- | --- | --- |
| GET | /specialities | Public |
| POST | /specialities | ADMIN |
| PATCH, DELETE | /specialities/:id | ADMIN |
| GET | /doctors | Public, active doctors saja |
| GET | /doctors/:id | Public, inactive/missing doctor 404 |
| POST | /doctors | ADMIN |
| GET, PATCH | /doctors/me | DOCTOR, profil sendiri |
| PATCH | /doctors/:id | ADMIN |
| GET, PATCH | /patients/me | PATIENT, profil sendiri |
| GET | /doctors/:id/schedules | Public, active doctor dan future available slots |
| POST | /schedules | DOCTOR sendiri, ADMIN memilih doctor |
| GET | /schedules/me | DOCTOR sendiri |
| GET | /schedules | ADMIN |
| PATCH, DELETE | /schedules/:id | DOCTOR sendiri atau ADMIN; doctor lain 404 |

## Speciality dan profil

Speciality POST: `name` (trimmed, 1–100 karakter), optional `description` (maksimal 2000 karakter). PATCH menerima field yang sama, semuanya optional. `description: null` menghapus deskripsi. Nama unik mengikuti case-sensitive constraint schema; email saja yang dinormalisasi lowercase. Speciality yang direferensikan doctor tidak boleh dihapus: 409 `SPECIALITY_IN_USE`.

Doctor POST membuat User DOCTOR dan profil dalam satu transaksi:

```json
{
  "email": "doctor@example.com",
  "password": "use-your-own-strong-password",
  "fullName": "Doctor Name",
  "specialityId": "<speciality UUID>",
  "licenseNumber": "YOUR-LICENSE-NUMBER",
  "bio": "Doctor biography"
}
```

Password mengikuti kebijakan registrasi patient (minimal 12 karakter, maksimal 72 byte UTF-8, bcrypt cost 12). Email normalized unik; license unik, trimmed 1–100 karakter. Full name trimmed 1–200 karakter; bio optional maksimal 2000 karakter. ID speciality harus ada. Duplicate email/license atau missing speciality membatalkan seluruh create, tanpa orphan User.

PATCH `/doctors/me` menerima hanya `fullName` dan `bio`. Admin PATCH `/doctors/:id` juga menerima `specialityId` dan `licenseNumber`. `bio: null` menghapus bio. Role/userId/isActive/password tidak diatur melalui doctor profile. Deactivation tetap melalui `/users/:id`.

Public doctor DTO hanya mengambil id, fullName, bio, createdAt/updatedAt, dan speciality summary. Private doctor DTO untuk own profile serta admin mutations juga mengambil userId, licenseNumber, dan user email/isActive; tidak mengambil passwordHash. Admin user detail tetap melalui `/users/:id`.

Patient GET/PATCH `/patients/me` mengembalikan profil patient sendiri: id, fullName, birthDate date-only, phoneNumber. PATCH mengikuti field/validation `/users/me`; field nullable patient belum dapat dihapus menggunakan null. Tidak ada public patient directory.

## Directory dan pagination

Semua list menerima `page` (default 1, 1–100000) dan `limit` (default 20, 1–100). Meta: page, limit, total, totalPages. Doctor/speciality sort createdAt DESC lalu id DESC; schedule sort startTime ASC lalu id ASC. Total dan rows dibaca dalam transaction REPEATABLE READ agar konsisten.

Doctor directory juga menerima `specialityId`, `name` (literal case-insensitive substring, trimmed 1–200 karakter), `availableFrom`, `availableTo`. `%`, `_`, dan backslash diperlakukan literal. Availability wajib berpasangan, from di masa depan, from < to, maksimal 31 hari. Doctor cocok jika punya slot AVAILABLE yang **sepenuhnya berada** dalam rentang dan tidak memiliki appointment CONFIRMED. Filter availability tidak dijalankan lewat cache.

## Schedule

Doctor POST hanya menerima waktu; doctorId berasal dari principal dan ditolak jika dikirim oleh doctor. Admin POST wajib menyertakan doctorId. Status awal selalu AVAILABLE.

```json
{
  "startTime": "2030-01-01T09:00:00+07:00",
  "endTime": "2030-01-01T09:30:00+07:00"
}
```

Gunakan waktu masa depan saat mencoba contoh. Timestamp harus tanggal kalender valid, memiliki detik dan Z/offset, serta presisi maksimal tiga angka desimal (sesuai millisecond schema). API menormalisasi response menjadi UTC. Interval `[startTime,endTime)` harus positif; adjacent intervals diperbolehkan. Overlap doctor ditolak termasuk terhadap UNAVAILABLE slots.

PATCH menerima startTime, endTime, dan status AVAILABLE/UNAVAILABLE; doctorId dan BOOKED ditolak. Field waktu yang tidak dikirim mempertahankan nilai saat ini, kemudian interval efektif divalidasi. Slot yang telah dimulai tidak dapat dimutasi/dihapus. Appointment aktif menghalangi perubahan waktu, penutupan, dan deletion (409 `SCHEDULE_HAS_ACTIVE_APPOINTMENT`). History appointment atau old/new schedule audit menghalangi perubahan waktu dan deletion (409 `SCHEDULE_HAS_HISTORY`), tetapi slot kosong di masa depan masih dapat ditutup. Status BOOKED hanya diatur appointment lifecycle; client tidak dapat membuka kembali record BOOKED (409 `SLOT_UNAVAILABLE`). DELETE slot kosong/future tanpa history menghasilkan 204.

Public `/doctors/:id/schedules` menerima from/to berpasangan (optional, maksimal 31 hari), page/limit; hanya future AVAILABLE tanpa active appointment yang tampil. Public DTO berisi field schedule saja, tanpa booking identity/reason. `/schedules/me` dan admin `/schedules` juga menerima status, doctorId, from/to dan dapat menampilkan historical/unavailable slots. Doctor tidak dapat memakai doctorId lain pada own list (404). Rentang from/to memilih slot yang sepenuhnya berada di dalam batas. Admin boleh mengelola slot milik account doctor nonaktif; public reads menyembunyikannya dan booking participant-active validation tetap menjadi scope tahap 5.

## Error codes

400 VALIDATION_ERROR; 401 UNAUTHENTICATED; 403 FORBIDDEN; 404 RESOURCE_NOT_FOUND; 409 EMAIL_ALREADY_EXISTS / LICENSE_ALREADY_EXISTS / SPECIALITY_ALREADY_EXISTS / SPECIALITY_IN_USE / SCHEDULE_TIME_CONFLICT / SCHEDULE_HAS_ACTIVE_APPOINTMENT / SCHEDULE_HAS_HISTORY / SLOT_UNAVAILABLE / APPOINTMENT_TIME_RESTRICTION; 429 RATE_LIMIT_EXCEEDED; 503 DATABASE_UNAVAILABLE / TRANSACTION_RETRY_EXHAUSTED. Internal/unknown SQL constraints gagal sebagai 500 tanpa SQL detail. Sejak tahap 6, schedule create/update/delete memakai shared databaseTransaction dengan maksimal tiga attempts pada deadlock/serialization dan backoff 20/40 ms; business conflicts tidak diretry. Lihat [ADR lifecycle](../decisions/0006-appointment-lifecycle.md).
