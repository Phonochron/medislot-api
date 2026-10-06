# ADR 0003: Authentication dan authorization MVP

Status: accepted, 2026-10-06.

Gunakan `@nestjs/jwt` dengan custom Nest guards; Passport belum diperlukan karena hanya satu strategi bearer access token. JWT tidak menyimpan credential atau role untuk authorization. Verification mengunci algoritma HS256, issuer, audience, subject UUID, dan keberadaan expiry. Lifetime dikonversi ke detik dan ditolak saat startup jika invalid/overflow.

Global authentication guard mengamankan setiap route yang tidak mempunyai `@Public()`. Global role guard memakai `@Roles()`, sedangkan `@CurrentUser()` memberikan principal yang sudah diverifikasi. Setiap protected request membaca id/role/isActive dari PostgreSQL tanpa cache. Database failure menjadi 503, bukan 401; token invalid berhenti sebelum database lookup. Authorization tidak menjamin request yang sudah berjalan dibatalkan bila account dinonaktifkan secara concurrent.

AuthModule mengelola login, token, dan password. UsersModule mengelola persistence/profil/admin access. PasswordService memakai bcrypt cost 12, batas 72 byte UTF-8 untuk mencegah truncation, dan dummy hash untuk unknown email. Login memakai error yang sama untuk unknown email, wrong password, dan inactive account; ini mengurangi perbedaan timing tetapi bukan jaminan waktu respons konstan.

Nested User+Patient create bersifat atomik. Database unique email tetap menjadi penentu duplicate, sehingga concurrent requests tidak bergantung pada pre-check application. Profile dan isActive update admin memakai satu transaksi. DTO whitelist menolak privilege injection. Safe select tidak mengambil passwordHash untuk profile/list response; serializer mengubah birthDate menjadi date-only string.

MVP memakai access token singkat tanpa revocation store. Deactivation menghalangi token lama lewat lookup isActive. Reactivation mengizinkan kembali token lama sampai expired. Refresh/logout/password reset/email change di luar scope. Admin self-deactivation ditolak; pencegahan dua admin saling menonaktifkan dan recovery operator memerlukan kebijakan operasional berikutnya.

Referensi: [Nest guards](https://docs.nestjs.com/guards), [Nest JWT authentication example](https://docs.nestjs.com/v9/security/authentication), [Nest JWT module](https://github.com/nestjs/jwt). Project tetap menggunakan Nest 11 dan versi dependency yang dipin.
