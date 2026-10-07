# Demo backend MediSlot

Demo memakai **database sintetis baru setiap run**, account/password acak, serta API dengan runtime role terbatas. Migration dan bootstrap memakai owner hanya saat setup. Database existing, akun existing, API development yang sedang berjalan, dan private `.env` tidak diubah. Tidak ada email/SMS nyata.

## Demo otomatis dengan Docker

Prasyarat: Docker engine berjalan dan `.env` project sudah dibuat. Dari root repository:

```powershell
# Hanya pada checkout baru yang belum memiliki .env:
node scripts/setup-env.mjs
docker compose --profile backend-demo run --build --rm backend-demo
```

Profile menjalankan PostgreSQL dan container demo dengan build API terbaru. Script membuat database `medislot_demo_<uuid>_test`, menerapkan migrations/grants, melakukan bootstrap admin sintetis, lalu menjalankan skenario HTTP. Compose demo tidak memerlukan Redis/RabbitMQ. API sementara berhenti setelah demo selesai; database sintetis dipertahankan. Perintah ini belum dijalankan lokal karena Docker Desktop belum dapat start; core Compose sebelumnya sudah lulus pada CI yang ditautkan dalam laporan final.

## Demo otomatis dengan PostgreSQL yang sudah tersedia

Gunakan Node sesuai `.nvmrc`. Owner membutuhkan CREATE DATABASE/CREATE ROLE dan izin migration. `DEMO_DATABASE_URL` harus memiliki nama `medislot*_test`; script hanya memakai koneksi owner ke database administrasi `postgres`, kemudian membuat database baru. Database pada URL input tidak diubah.

```powershell
npm ci
npm run prisma:generate
npm run build
$env:DEMO_DATABASE_URL = 'postgresql://OWNER:PRIVATE_PASSWORD@127.0.0.1:5432/medislot_demo_test'
npm run demo:backend
```

Jangan menyalin owner credential ke README, screenshots, atau command history publik. Gunakan environment privat. Alternatif di CI: script menerima `TEST_DATABASE_URL` bila `DEMO_DATABASE_URL` tidak disediakan. Script menolak NODE_ENV=production, input database di luar namespace test, dan protocol yang salah sebelum membuat database.

Pada **workspace Windows ini**, PostgreSQL project sudah berjalan di loopback 55432 dengan development trust authentication. Command berikut sudah diverifikasi untuk koneksi lokal ini; bukan contoh konfigurasi production:

```powershell
$env:DEMO_DATABASE_URL = 'postgresql://medislot_test_admin@127.0.0.1:55432/medislot_test'
npm run demo:backend
```

## Alur presentasi

| Bagian | Perilaku yang ditunjukkan |
| --- | --- |
| Readiness | Database up; Redis unavailable menghasilkan degraded dengan HTTP 200 |
| Provisioning | Admin login, membuat speciality dan doctor; doctor login dan membuat dua future slots |
| Authentication | Dua pasien register/login melalui endpoint biasa, tanpa JWT bypass |
| Directory | Public doctor/schedule reads mengecualikan field private |
| Booking | Patient booking slot A menghasilkan CONFIRMED |
| Concurrency rule | Booking kedua untuk slot yang terisi menghasilkan 409 |
| Ownership | Patient lain mendapat 404 untuk private appointment |
| Doctor access | Doctor terkait dapat membaca reason appointment miliknya |
| Reschedule | Appointment yang sama pindah dari A ke B |
| Cancellation | Appointment CANCELLED, dua slots kembali AVAILABLE |
| Idempotence | Cancellation ulang tidak membuat audit/outbox tambahan |
| Notification intent | Tepat 3 events: created, rescheduled, cancelled; reason/recipient tidak masuk event |

Output menunjukkan **22 HTTP steps** dengan status, lalu ringkasan outbox. Result disimpan di `.demo-output/latest.json`. Transcript memakai route templates dan tidak berisi JWT, password, email account, maupun response body. Folder ini diabaikan Git dan Docker build. [Contoh hasil terukur](sample-result.json) merupakan salinan yang sudah diperiksa dari run lokal, bukan target atau mock.

Tanpa broker: outbox PENDING dan **0 demo receipts**, sehingga tidak disebut delivered. Redis sengaja dinonaktifkan pada demo supaya skenario tetap bisa dicoba tanpa dependency cache; suite Redis nyata diverifikasi secara terpisah.

## Swagger interaktif

```powershell
$env:DEMO_INTERACTIVE = 'true'
npm run demo:backend
```

Script menjalankan skenario, lalu mempertahankan API **pada port loopback acak**. Buka URL `/api/docs` yang dicetak terminal. `.demo-output/session.json` menyimpan baseUrl dan credentials account **privat** untuk sesi interaktif terbaru; buka file lokal, jangan commit atau share isinya. Mode permission 0600 digunakan pada POSIX; Windows mengikuti ACL folder pengguna. Jangan menyertakan file ini dalam screenshot/demo recording. Run otomatis berikutnya tidak memperbarui session.json; selalu periksa tanggal/baseUrl sesi yang sedang berjalan.

Di Swagger:

1. POST `/api/v1/auth/login` memakai patient account dari file privat.
2. Copy accessToken response ke Authorize. JWT berlaku 15 menit; login ulang bila expired.
3. GET `/api/v1/doctors`, lalu GET `/api/v1/doctors/{id}/schedules`.
4. POST `/api/v1/appointments` dengan scheduleId yang AVAILABLE; reason boleh sintetis.
5. GET `/api/v1/appointments/me`, kemudian PATCH `/reschedule` ke slot lain.
6. PATCH `/cancellation` dengan reason, lalu periksa history dan available schedules.

Account admin/doctor juga tersedia untuk memperagakan role lain. Request untuk doctor/schedule creation tidak perlu diulang kecuali ingin menambahkan data baru. Rate limits normal tetap aktif. Ctrl+C menutup API demo; database tetap tersedia untuk inspeksi. Hapus `DEMO_INTERACTIVE` dari environment bila kembali ke mode otomatis.

Sesi yang dijalankan di background pada workspace juga mencatat `processId` di session.json. Untuk menghentikannya di Windows, gunakan `Stop-Process -Id <processId-demo>` setelah memastikan PID tersebut adalah proses demo yang masih aktif. API development di localhost:3100 adalah proses terpisah.

## Notification melalui RabbitMQ, opsional

```powershell
npm ci --prefix services/notification-service
# URL privat untuk broker demo yang sudah berjalan:
$env:DEMO_RABBITMQ_URL = 'amqp://USER:PRIVATE_PASSWORD@127.0.0.1:5672?heartbeat=10'
npm run demo:backend
```

Demo memakai queue baru dan kelas publisher/consumer/provider yang sama dengan notification service. Ia memverifikasi 3 published events dan 3 demo receipts. Broker yang dikonfigurasi tetapi unavailable menyebabkan demo gagal; tidak ada fallback yang mengklaim delivery sukses. Queue sintetis dan database dipertahankan; tidak menghapus resource existing.

Ini demonstrasi in-process dengan inbox di database fixture yang sama dan owner untuk setup/inspection, **bukan verifikasi deployment service terpisah**. Compose profile `notifications` menjalankan worker terpisah dengan limited roles dan notification database sendiri; ikuti [notification runbook](../operations/notifications.md). Skenario demo RabbitMQ baru dijadwalkan dalam CI setelah build; sampai commit tersebut diuji, bukti live broker yang sudah tersedia adalah integration suite tahap 9.

Laporan final dan batas verifikasi: [FINALIZATION_VERIFICATION.md](../testing/FINALIZATION_VERIFICATION.md).
