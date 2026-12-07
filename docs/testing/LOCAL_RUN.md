# Local run verification

Tanggal: 2026-10-06. API hasil build dijalankan di background pada `http://localhost:3100/api/v1`, dengan native PostgreSQL 17 di loopback port 55432 dan database development `medislot_local`. Proses API dan cluster dibiarkan berjalan sesuai permintaan pengguna untuk mencoba aplikasi.

Masalah runtime yang ditemukan: credential pada `.env` ditolak oleh PostgreSQL system port 5432 (`28P01`), dan port API 3000 sudah digunakan proses lain. Tidak ada password PostgreSQL system atau proses port 3000 yang diubah. Database development baru memakai runtime role `medislot_local_app`; tiga migrations dan provisioning berhasil. Override `.env.native` menyimpan DATABASE_URL/PORT/NODE_ENV, diabaikan Git, dan tidak mengubah `.env` untuk Docker.

`npm run start:native` menjalankan build memakai `.env` dan `.env.native`, setelah cluster tersedia. Build perlu diperbarui dengan `npm run build` setelah source berubah. Setup native ini bersifat machine-local dan tidak menggantikan fresh Docker setup pada README.

Hasil HTTP nyata: live 200, ready 200 degraded (database up, Redis down), register synthetic PATIENT 201, login 200, own profile 200, patient mengakses user administration 403, request tanpa token 401. Credential probe acak tidak dicetak/disimpan; synthetic account hanya berada pada database development terpisah.

Typecheck, ESLint, format check, build, dan 29 unit/HTTP tests lulus pada pemeriksaan ini. `.vscode/settings.json` mengarahkan editor ke TypeScript project dan memunculkan pilihan workspace version. Panel Problems editor tidak tersedia melalui tools pada sesi ini; tidak ada klaim bahwa seluruh diagnostics extension editor telah diperiksa. Pesan spesifik editor diperlukan jika masih ada Problems setelah reload TypeScript server.

Log proses lokal ada di `.local-db/api.stdout.log` dan `.local-db/api.stderr.log` (ignored). Cluster native hanya untuk development loopback, dengan trust authentication; bukan configuration production.
