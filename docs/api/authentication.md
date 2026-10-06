# Authentication dan user accounts

Semua path memakai prefix `/api/v1`. Protected routes menerima `Authorization: Bearer <accessToken>`. Success memakai `{ success, data, message }`; list user menambahkan `meta` pada level yang sama dengan `data`.

| Method | Path | Permission | Hasil |
| --- | --- | --- | --- |
| POST | /auth/register | Public | 201, User PATIENT dan profil dibuat atomik |
| POST | /auth/login | Public | 200, accessToken, tokenType, expiresIn (detik), user |
| GET | /auth/profile | Account aktif | Profil account sendiri |
| GET | /users/me | Account aktif | Profil account sendiri |
| PATCH | /users/me | Account aktif | Update field profil sesuai role |
| GET | /users?page=1&limit=20 | ADMIN | User list, meta page/limit/total/totalPages |
| GET | /users/:id | ADMIN | Detail account atau 404 |
| PATCH | /users/:id | ADMIN | Update isActive dan field profil sesuai role |

Registrasi:

```json
{
  "email": "patient@example.com",
  "password": "use-your-own-strong-password",
  "fullName": "Patient Name",
  "birthDate": "2000-02-29",
  "phoneNumber": "+628123456789"
}
```

`birthDate` dan `phoneNumber` opsional. Email di-trim dan lowercase. Password tidak di-trim, minimal 12 karakter, maksimal 72 byte UTF-8. Tanggal harus tanggal kalender yang benar dengan format YYYY-MM-DD dan tidak di masa depan. Nama di-trim, 1–200 karakter; nomor telepon di-trim, 1–30 karakter. Format nomor telepon belum dibatasi ke satu negara.

Login menerima hanya `email` dan `password`. JWT memakai HS256, issuer/audience `medislot-api`, subject UUID account, dan expiry default 900 detik (`JWT_EXPIRES_IN=15m`). Client memakai nilai `expiresIn` dari response. Role pada token tidak dipakai untuk authorization.

PATCH profil PATIENT menerima `fullName`, `birthDate`, `phoneNumber`. DOCTOR menerima `fullName`; bio/speciality/license dikelola melalui feature doctor pada tahap berikutnya. ADMIN tidak mempunyai profil doctor/patient dan hanya memakai administrasi `isActive`. Field opsional yang dikirim harus mempunyai nilai valid; `null` untuk menghapus field belum didukung. PATCH kosong menjadi no-op tanpa perubahan profil. Email change, password change, role change, account deletion, refresh token, logout, dan password reset tidak tersedia pada tahap ini.

Admin dapat menonaktifkan/mengaktifkan account lain dengan `{"isActive": false}` / `{"isActive": true}`. Admin tidak dapat menonaktifkan diri sendiri. Account nonaktif ditolak pada login dan semua protected request, termasuk dengan token lama. Reactivation membuat token lama yang belum expired dapat dipakai kembali: MVP tidak menyimpan token revocation/version.

Role, `isActive`, passwordHash, userId, dan field lain di luar DTO ditolak pada public registration/own profile. Semua profile/list response menggunakan Prisma select yang tidak mengambil passwordHash atau licenseNumber. Credential hanya diambil pada proses login.

| HTTP | Code | Kondisi |
| --- | --- | --- |
| 400 | VALIDATION_ERROR | Body/query/path invalid atau field tidak diizinkan |
| 401 | INVALID_CREDENTIALS | Login gagal, termasuk account nonaktif |
| 401 | UNAUTHENTICATED | Bearer token missing/invalid/expired atau account tidak aktif/tidak ditemukan |
| 403 | FORBIDDEN | Role tidak memenuhi permission route |
| 404 | RESOURCE_NOT_FOUND | Admin mencari user yang tidak ada |
| 409 | EMAIL_ALREADY_EXISTS | Email normalized sudah terdaftar |
| 409 | SELF_DEACTIVATION_NOT_ALLOWED | Admin menonaktifkan diri sendiri |
| 429 | RATE_LIMIT_EXCEEDED | Batas request tercapai |
| 503 | DATABASE_UNAVAILABLE | Database connection/pool tidak tersedia |

Public register dibatasi 5 request/menit/IP, login 10 request/menit/IP, endpoint lain mengikuti baseline 100 request/menit/IP per route. Limiter berada dalam memory per process; horizontal scaling memerlukan limiter terdistribusi. Health dikecualikan. Trust proxy belum diaktifkan; deployment harus menetapkan proxy tepercaya agar IP limiter sesuai client, dan wajib memakai HTTPS untuk credential/token.

Admin pertama dibuat melalui `npm run db:seed:admin`, dengan credential privat sesuai README. Tidak ada password admin default atau public endpoint pembuatan ADMIN.
