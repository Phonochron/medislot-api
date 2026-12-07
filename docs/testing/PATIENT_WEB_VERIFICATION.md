# Verifikasi pengalaman pasien

Tanggal: 9 Oktober 2026. Frontend lokal pada `http://127.0.0.1:5173`;
backend demo aktual pada `https://medislot-api-demo.vercel.app` dengan Neon.
Frontend belum dideploy atau dipush. Pemeriksaan GitHub Actions belum dijalankan
untuk perubahan ini; job `patient-web` sudah disiapkan di workflow existing.

## Implementasi

- React/TypeScript/Vite sebagai package `frontend/` tersendiri; backend tidak
  diimpor ke browser. Dependencies exact dan lockfile terpisah.
- Fitur dipisahkan menjadi auth, doctors, appointments, dan profile. Request
  policy, API types, session, route protection, format WIB, serta UI reusable
  berada di modul bersama. Satu stylesheet memakai design tokens yang sama.
- Pencarian dokter/spesialisasi dan pagination, profil dokter dan jadwal, daftar
  pasien/login, review booking, detail/riwayat dengan filter status, review
  reschedule pada dokter yang sama, konfirmasi cancellation, serta edit profil.
- Loading, empty, error/retry, success, session expiry, dan slot conflict memiliki
  feedback Indonesia. Label input, focus keyboard, skip link, radio slot, status
  nonwarna, dan reduced motion disediakan.

## Bukti lokal

| Pemeriksaan                                   | Hasil                                                 |
| --------------------------------------------- | ----------------------------------------------------- |
| ESLint frontend dan browser tests             | Lulus                                                 |
| TypeScript source, configs, dan browser tests | Lulus                                                 |
| Prettier                                      | Lulus                                                 |
| Vitest                                        | 13 tests lulus                                        |
| Vite production build                         | Lulus                                                 |
| Playwright dengan API fixtures                | 11 scenarios lulus                                    |
| Browser dengan backend Vercel/Neon            | 12 langkah lulus, 0 page errors                       |
| Pemeriksaan visual                            | Directory desktop/mobile dan review booking diperiksa |

Layout directory juga diperiksa tanpa horizontal overflow pada lebar 320, 390,
dan 768 piksel. Container/backend CLI uploads mengecualikan package frontend.

Browser fixture tests mencakup patient lifecycle, slot conflict, expiry,
mobile/search/registration/reload, penolakan role nonpatient, dan pemulihan
registration jika auto-login gagal. Traffic diintercept: CI tidak memodifikasi
database hosted. Unit tests memeriksa UTC/WIB, batas lifecycle, bcrypt byte
limit, request policy, query escaping, serta error translation.

Verifikasi live memakai doctor, speciality, patient, dan schedules sintetis baru.
Browser mendaftar/login, membaca directory, mencari dokter, memilih/review jadwal,
booking, reschedule, cancellation, membaca history, mengubah profil, memeriksa
storage kosong, logout, dan memeriksa mobile tanpa horizontal overflow. Hasil
tersanitasi serta screenshots tersedia lokal di `.demo-output/` yang diabaikan
Git. Credentials bootstrap hanya dipakai oleh setup privat, tidak dimasukkan
ke browser frontend atau laporan publik.

## Batas dan keputusan

### Beranda pasien - prioritas 1

Setelah login/registration normal, pasien diarahkan ke `/home`; login dari
halaman protected mempertahankan tujuannya. Beranda menampilkan janji temu
terkonfirmasi yang belum mulai dan paling dekat, tombol buat janji baru,
detail, history, profil, serta refresh. Empty/error/loading dibedakan.

Loader beranda membaca semua halaman CONFIRMED (100 records/request), karena
API existing mengurutkan berdasarkan waktu dibuat. Hanya kandidat terdekat
yang disimpan. Untuk history berskala besar, perlu query backend yang langsung
memfilter dan mengurutkan startTime; endpoint/backend tidak diubah di tahap ini.

Tiga unit tests tambahan memeriksa nearest lintas halaman, data past/terminal,
serta kegagalan halaman berikutnya. Tiga skenario browser tambahan memeriksa
nearest di halaman kedua, detail navigation, empty/error/retry, protected route,
mobile 320/390, dan reduced motion. Tes lifecycle juga memeriksa beranda setelah
booking/cancellation. Screenshot beranda desktop/mobile diperiksa dari fixtures.
Animasi masuk 180 ms dan hover 150 ms menghormati reduced motion. Bukti live
12 langkah di atas berasal dari pengujian patient flow awal; beranda tambahan
diverifikasi menggunakan API fixtures.

### Informasi klinik, jadwal, konfirmasi - prioritas 2-4

`src/config/clinic.ts` menyimpan informasi sintetis satu lokasi. `/clinic`, profil
dokter, review, dan detail memakai konfigurasi yang sama. Alamat/jam/kontak diberi
label demo; contact bukan tautan email/telepon aktif. Backend belum memiliki
model clinic/location, jadi data ini bukan field atau snapshot Appointment.
Informasi klinik nyata belum diberikan; penggunaan multi-klinik memerlukan
kontrak backend tambahan.

Slot picker mengelompokkan waktu menurut tanggal WIB dan menampilkan ringkasan
pilihan. Filter tanggal/clear/page resets selection. Review dan detail berbagi
AppointmentSummary. Konfirmasi sukses hanya tampil setelah API booking berhasil;
data response di-cache, lalu detail tetap dibaca ulang. Reference dan arrival
guidance disediakan; sesudah cancellation guidance tidak ditampilkan lagi.

Dua unit tests baru memeriksa grouping pada pergantian tanggal UTC/WIB serta
range filter. Dua browser scenarios baru memeriksa clinic public/demo, date
filter/reset, keyboard radio selection, review dan kembali mengubah pilihan.
Lifecycle test memeriksa confirmation/reference/location/arrival dan layout
mobile. Screenshot clinic, jadwal, review dan confirmation diperiksa. Tidak
ada perubahan backend atau deployment pada tahap ini; bukti tahap ini memakai
API fixtures. Typography 400/500/600, panel lebih ringkas, dan elemen dekoratif
pencarian dihapus agar sesuai palet navy.

Token dan private query results berada di memory; refresh membutuhkan login.
Logout membersihkan browser, bukan mencabut token server. Mutations tidak
diulang otomatis: koneksi putus meminta pasien memeriksa riwayat sebelum retry.
Database/backend tetap otoritas untuk availability, ownership, dan lifecycle.

Kontrak backend belum menyediakan refresh/reset password, perubahan email,
penghapusan field optional tersimpan, atau payment. Dashboard dokter/admin dan
notification delivery tidak masuk tahap pasien. Ini demo data sintetis, bukan
layanan klinis produksi. Verifikasi browser memakai Chromium; browser lainnya
belum diuji. Full accessibility audit dan performance/load audit frontend
belum dilakukan.

Cara run dan struktur: [frontend README](../../frontend/README.md).
