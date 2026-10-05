# Healthcare Appointment Backend API
Product Requirements Document
MediSlot version 1.2
Tanggal revisi 4 Oktober 2026

## 1 Tujuan dan ringkasan produk
MediSlot adalah backend untuk pencarian dokter, pengelolaan slot konsultasi, booking, cancellation, reschedule, dan administrasi pengguna. Project ini ditujukan sebagai portfolio Backend Developer yang menunjukkan kemampuan desain API, authentication, authorization, database consistency, concurrency handling, caching, testing, dan containerization.
Implementasi utama menggunakan modular monolith dengan NestJS dan TypeScript. PostgreSQL menjadi source of truth, Prisma menjadi ORM, Redis menjadi cache, Jest menjadi test framework, dan Docker Compose menyediakan lingkungan development. RabbitMQ serta notification service masuk tahap lanjutan setelah core domain stabil.
Dokumen ini menetapkan perilaku target sistem. Status implementasi, hasil test, coverage, dan performa dicatat secara terpisah berdasarkan verifikasi aktual.

## 2 Scope dan non goals
MVP mencakup registrasi patient, login, JWT, role dan ownership authorization, profil pengguna, speciality, doctor directory, schedule, booking, cancellation, reschedule, appointment history, audit perubahan appointment, Redis cache, Swagger, tests, Docker, dan CI.
MVP tidak mencakup payment gateway, electronic medical records lengkap, AI diagnosis, prescription, insurance integration, telemedicine, real-time chat, mobile application, multi-hospital, atau Kubernetes. Notification asynchronous merupakan extension; core booking tidak bergantung pada broker maupun penyedia email.
Payment Service dan payment status pada brief awal sengaja dikeluarkan dari MVP agar transaksi appointment dan concurrency dapat diselesaikan terlebih dahulu. Appointment status hanya menyatakan lifecycle konsultasi, tidak menyatakan pembayaran. Notification dipertahankan sebagai extension terpisah. Tidak ada payment endpoint, entity, ataupun placeholder service yang dianggap selesai.

## 3 Definisi domain dan keputusan MVP
Schedule adalah satu slot konsultasi dengan satu doctor, startTime, dan endTime; bukan rentang availability yang otomatis dipecah menjadi slot. Durasi slot mengikuti input doctor dan harus positif. Slot berdampingan diperbolehkan; interval waktu menggunakan batas [startTime, endTime).
Appointment yang berhasil dibuat langsung berstatus CONFIRMED. PENDING dan approval doctor tidak digunakan dalam MVP. COMPLETED, CANCELLED, dan NO_SHOW adalah terminal states.
Appointment aktif berarti CONFIRMED. Satu schedule boleh memiliki banyak appointment historis, tetapi maksimal satu appointment aktif. Appointment CANCELLED tidak menghalangi booking baru pada slot mendatang yang AVAILABLE.
Patient tidak boleh memiliki appointment aktif dengan waktu overlap, termasuk dengan doctor berbeda. Doctor tidak boleh memiliki schedule yang overlap. Seluruh perbandingan waktu menggunakan instant UTC; API menerima ISO 8601 dengan offset atau Z. Timestamp tanpa timezone ditolak. Display timezone contoh adalah Asia/Jakarta.
Public registration hanya membuat role PATIENT. Doctor dibuat oleh admin. Admin pertama dibuat melalui bootstrap atau seed yang terdokumentasi, menggunakan credential dari environment dan tanpa password default yang dipublikasikan. Pembuatan admin tambahan melalui public API tidak termasuk MVP.
Refresh token, logout dengan token revocation, email verification, dan password reset ditunda. Access token berlaku singkat dengan default 15 menit. Setelah expired, pengguna login kembali. Status account aktif diperiksa langsung melalui PostgreSQL pada setiap protected request, tanpa cache Redis. Lookup primary key mengambil hanya id, role, dan isActive. Keputusan ini menghindari staleness authorization; beban query tersebut ikut diperhitungkan dalam benchmark protected endpoints. Deactivation berlaku pada request berikutnya setelah commit, bukan membatalkan request yang sudah berjalan.

## 4 Pengguna dan permissions
Patient dapat mencari doctor dan slot, mengelola profil sendiri, membuat appointment untuk dirinya, serta melihat, membatalkan, dan menjadwal ulang appointment sendiri sebelum startTime.
Doctor dapat mengelola profil doctor dan slot sendiri, melihat appointment yang ditugaskan kepadanya termasuk reason konsultasi, membatalkan appointment tersebut sebelum startTime, dan menetapkan COMPLETED atau NO_SHOW setelah endTime. Doctor tidak dapat membuat appointment sebagai patient.
Admin dapat mengelola user, doctor, speciality, schedule, dan appointment. Booking oleh admin harus menyertakan patientId dari patient aktif. Admin tunduk pada aturan waktu, overlap, terminal states, dan integritas transaksi yang sama.
Role guard menentukan jenis akses. Ownership check menentukan record yang boleh diakses. Private resource yang ada tetapi berada di luar cakupan pengguna menghasilkan 404 untuk membatasi enumeration; role yang tidak diizinkan pada suatu endpoint menghasilkan 403. Token tidak valid, expired, atau account nonaktif menghasilkan 401.
User tidak boleh mengubah role, isActive, passwordHash, atau relasi kepemilikan melalui profile update. Admin tidak boleh menonaktifkan dirinya melalui endpoint deactivation MVP.

| Operasi | Patient | Doctor | Admin |
| --- | --- | --- | --- |
| GET appointment detail dan reason | Milik sendiri; lainnya 404 | Doctor terkait; lainnya 404 | Semua |
| Booking | Untuk diri sendiri | 403 | Untuk patient aktif |
| Cancel | Milik sendiri sebelum start | Doctor terkait sebelum start | Semua sebelum start |
| Reschedule | Milik sendiri, doctor sama | 403 | Semua, doctor sama |
| COMPLETED atau NO_SHOW | 403 | Doctor terkait setelah end | Semua setelah end |
| Ubah schedule aktif | 403 | 409 SCHEDULE_HAS_ACTIVE_APPOINTMENT | 409 SCHEDULE_HAS_ACTIVE_APPOINTMENT |
| User administration | 403 | 403 | Diizinkan |

Reason appointment terlihat pada patient pemilik, doctor terkait, dan admin melalui private appointment DTO; tidak muncul pada public schedule/doctor responses. Ownership failure pada role yang diizinkan, termasuk doctor tidak terkait pada GET /appointments/:id, memakai 404 RESOURCE_NOT_FOUND.

## 5 User stories inti
Patient dapat register, login, mencari doctor berdasarkan speciality, memilih slot mendatang yang tersedia, booking, melihat history, cancel, dan reschedule.
Doctor dapat membuat slot yang tidak overlap, melihat appointment sendiri, menutup slot kosong, membatalkan appointment dengan alasan, serta mencatat hasil kehadiran sesuai state machine.
Admin dapat menyediakan account doctor, mengelola speciality, menonaktifkan account, dan memantau appointment dengan pagination serta filter.

## 6 Business rules
BR01 Email unik secara case-insensitive setelah normalisasi; password tidak pernah disimpan plaintext.
BR02 Satu User memiliki satu role dan satu profil sesuai role; User ADMIN tidak wajib memiliki profil Patient atau Doctor.
BR03 Doctor dan Patient yang terlibat booking harus memiliki account aktif.
BR04 Schedule wajib memiliki startTime lebih kecil dari endTime. Pembuatan dan perubahan waktu hanya untuk slot yang belum dimulai.
BR05 Schedule doctor tidak boleh overlap, termasuk schedule UNAVAILABLE. Untuk mengganti slot yang ditutup, doctor mengedit record yang sama; tidak membuat record overlap baru.
BR06 Maksimal satu appointment CONFIRMED per schedule. Patient tidak boleh memiliki appointment CONFIRMED yang overlap.
BR07 Booking hanya untuk schedule AVAILABLE dengan startTime di masa mendatang. scheduleId adalah sumber identitas doctor; client tidak mengirim doctorId pada booking.
BR08 Cancellation dan reschedule hanya berlaku pada CONFIRMED sebelum startTime. Tepat pada atau setelah startTime, kedua operasi ditolak. Tidak ada cancellation fee atau minimum lead time dalam MVP.
BR09 COMPLETED dan NO_SHOW hanya dapat ditetapkan doctor pemilik atau admin pada atau setelah endTime. Terminal states tidak boleh diubah kembali.
BR10 Schedule yang mempunyai appointment aktif tidak boleh diubah waktu, ditutup, atau dihapus; termasuk operasi oleh admin, dengan code SCHEDULE_HAS_ACTIVE_APPOINTMENT. Setelah mempunyai history, doctorId, startTime, dan endTime schedule menjadi immutable agar waktu dan doctor historis tidak berubah. Appointment harus dibatalkan terlebih dahulu dengan alasan. Schedule dengan history tidak boleh dihapus fisik.
BR11 Cancellation melepaskan slot dan mengubah status schedule menjadi AVAILABLE. Doctor yang ingin menutup slot melakukan perubahan berikutnya menjadi UNAVAILABLE; operasi penutupan tetap harus menolak jika slot sudah dibooking kembali.
BR12 Deactivation account tidak menghapus appointment atau otomatis membatalkannya. Record tetap tersedia bagi pihak berwenang; admin menangani appointment mendatang secara eksplisit. Booking dan reschedule baru yang melibatkan account nonaktif ditolak.
BR13 Appointment reason bersifat opsional, maksimal 500 karakter. Alasan cancellation wajib, 1 sampai 500 karakter. Data sensitif tidak dicatat di application logs.
BR14 Setiap create, cancel, reschedule, dan status transition menghasilkan audit event dalam transaksi yang sama.

## 7 State machine
Create menghasilkan CONFIRMED. Transisi yang diperbolehkan adalah CONFIRMED ke CANCELLED sebelum startTime, serta CONFIRMED ke COMPLETED atau NO_SHOW pada atau setelah endTime.
Reschedule bukan status baru. Appointment tetap CONFIRMED, tetapi scheduleId berubah dan audit mencatat slot lama serta baru. Dalam MVP, reschedule hanya ke slot doctor yang sama.
Permintaan cancellation ulang untuk appointment CANCELLED mengembalikan record saat ini tanpa audit atau notification duplikat. Penetapan terminal status yang sama juga tidak membuat side effect baru. Transisi terminal ke status berbeda menghasilkan 409.

## 8 API contract
Semua endpoint menggunakan prefix /api/v1. Semua ID menggunakan UUID. Directory doctor dan speciality serta slot doctor dapat dibaca tanpa login; response publik tidak memuat data patient, email pribadi, licenseNumber, atau reason appointment.
POST /auth/register membuat patient dan mengembalikan 201. Body: email, password, fullName; birthDate dan phoneNumber opsional. Role dari client ditolak.
POST /auth/login mengembalikan 200 dengan accessToken, tokenType Bearer, expiresIn, dan user summary. GET /auth/profile mengembalikan profil account aktif. POST /auth/refresh tidak tersedia pada MVP.
GET /users/me dan PATCH /users/me tersedia untuk account sendiri. PATCH hanya menerima field profil yang diizinkan. Password change berada di luar scope MVP.
GET /users dan GET /users/:id khusus admin. PATCH /users/:id khusus admin untuk isActive dan field profil yang diizinkan; perubahan role ditolak. Deactivation memakai PATCH, bukan DELETE fisik.
GET /specialities bersifat publik. POST /specialities dan PATCH /specialities/:id khusus admin. DELETE /specialities/:id hanya untuk speciality tanpa referensi doctor; lainnya menghasilkan 409.
GET /doctors dan GET /doctors/:id bersifat publik. Filter directory: specialityId, name, availableFrom, availableTo, page, limit. Filter availability memerlukan kedua batas dan mencari doctor dengan slot AVAILABLE yang sepenuhnya berada di dalam rentang mendatang tersebut.
POST /doctors khusus admin untuk membuat User DOCTOR dan profil dalam satu transaksi. GET /doctors/me dan PATCH /doctors/me khusus doctor. PATCH /doctors/:id khusus admin. License number unik dan dikelola admin; public DTO hanya memuat field directory.
GET /patients/me dan PATCH /patients/me khusus patient. Data patient administratif diakses melalui /users/:id; tidak ada public patient directory.
GET /doctors/:id/schedules bersifat publik dengan from, to, page, limit; default hanya slot AVAILABLE mendatang. from dan to opsional sebagai pasangan, rentang maksimal 31 hari. Public response hanya menampilkan informasi slot, tanpa identitas booking.
POST /schedules, GET /schedules/me, PATCH /schedules/:id, dan DELETE /schedules/:id tersedia bagi doctor untuk slot sendiri; admin dapat mengelola semua slot. GET /schedules khusus admin dengan doctorId, from, to, status, dan pagination.
POST /schedules menerima startTime dan endTime; admin wajib mengirim doctorId, sedangkan doctorId untuk doctor berasal dari authenticated principal. Status awal AVAILABLE. PATCH menerima startTime, endTime, atau status AVAILABLE/UNAVAILABLE; BOOKED tidak boleh diatur client.
DELETE /schedules/:id hanya untuk slot kosong tanpa appointment history dan yang belum dimulai. Status 204 jika berhasil; slot dengan referensi menghasilkan 409.
POST /appointments menerima scheduleId dan reason; admin juga wajib mengirim patientId. PatientId untuk patient berasal dari authenticated principal. Response 201 memuat appointment CONFIRMED.
GET /appointments/me tersedia bagi patient dan doctor sesuai kepemilikan. GET /appointments khusus admin. GET /appointments/:id tersedia bagi patient pemilik, doctor terkait, dan admin. Filter mencakup status, from, to, page, limit; admin juga dapat memakai patientId dan doctorId.
PATCH /appointments/:id/cancellation menerima reason. PATCH /appointments/:id/reschedule menerima scheduleId baru. PATCH /appointments/:id/status menerima COMPLETED atau NO_SHOW. Pemisahan subresource membuat izin dan payload eksplisit. DELETE /appointments/:id tidak digunakan agar cancellation tidak disalahartikan sebagai penghapusan history.

## 9 Validation dan response format
Gunakan global ValidationPipe, class-validator, dan class-transformer. Unknown fields ditolak; validasi UUID, enum, panjang string, email, tanggal, serta pagination dilakukan sebelum business logic. Password memiliki panjang 12 sampai 72 byte UTF-8 untuk batas input bcrypt; password tidak di-trim atau diubah diam-diam.
page minimal 1, limit default 20 dan maksimal 100. Sort default createdAt descending dengan id sebagai tie breaker; slot diurutkan startTime ascending kemudian id. birthDate berupa YYYY-MM-DD, bukan timestamp, dan tidak boleh di masa mendatang. Pagination tidak menampilkan record di luar permission scope.
Success memakai envelope { success: true, data, message }; list menambahkan meta { page, limit, total, totalPages }. Token dan private response tidak boleh dicache di shared HTTP cache. Response 204 tidak memiliki body.
Error memakai envelope { success: false, statusCode, code, message, requestId }. code adalah identifier stabil seperti SLOT_UNAVAILABLE, PATIENT_TIME_CONFLICT, INVALID_STATE_TRANSITION, atau VALIDATION_ERROR. Validation error dapat menambahkan details yang aman.
400 untuk input malformed atau DTO invalid; 401 untuk authentication; 403 untuk role; 404 untuk record yang tidak ditemukan atau di luar ownership; 409 untuk constraint, overlap, dan state conflict; 429 untuk rate limit; 500 untuk unexpected error; 503 untuk dependency utama yang tidak tersedia. 422 tidak digunakan agar kontrak tidak ambigu.
Global exception filter menyembunyikan stack trace, SQL, credential, dan internal error detail. Swagger mendokumentasikan success envelope, pagination, dan seluruh error contract.

Daftar code MVP berikut adalah kontrak lengkap. Error baru harus ditambahkan ke kontrak, Swagger, dan tests; database constraint names dipetakan secara eksplisit, bukan berdasarkan pesan SQL bebas.

| Code | HTTP | Kondisi |
| --- | --- | --- |
| VALIDATION_ERROR | 400 | DTO, unknown field, atau rentang tanggal invalid |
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

Contoh: admin PATCH /schedules/:id untuk mengubah waktu slot dengan appointment CONFIRMED menerima HTTP 409, code SCHEDULE_HAS_ACTIVE_APPOINTMENT, message yang aman, dan requestId. Tidak ada data yang berubah. Trigger snapshot errors akibat internal programming bug dipetakan ke INTERNAL_ERROR, dicatat tanpa data sensitif, dan menyebabkan rollback.

## 10 Model data
User: id UUID, email normalized unique, passwordHash, role PATIENT/DOCTOR/ADMIN, isActive, createdAt, updatedAt.
Doctor: id UUID, userId unique foreign key, fullName, specialityId foreign key, licenseNumber unique, bio nullable, createdAt, updatedAt.
Patient: id UUID, userId unique foreign key, fullName, birthDate nullable date, phoneNumber nullable, createdAt, updatedAt.
Speciality: id UUID, name unique, description nullable, createdAt, updatedAt.
Schedule: id UUID, doctorId foreign key, startTime timestamptz, endTime timestamptz, status AVAILABLE/BOOKED/UNAVAILABLE, createdAt, updatedAt.
Appointment: id UUID, patientId foreign key, scheduleId foreign key, startTime timestamptz NOT NULL, endTime timestamptz NOT NULL, reason nullable, status CONFIRMED/COMPLETED/CANCELLED/NO_SHOW, createdAt, updatedAt. startTime/endTime adalah snapshot terkontrol dari Schedule, bukan input client. Database trigger mengisi snapshot dari scheduleId pada INSERT atau perubahan scheduleId. Reschedule memperbarui scheduleId dan snapshot dalam transaksi yang sama. UPDATE tanpa perubahan scheduleId yang mencoba mengubah snapshot ditolak. Trigger pada Schedule menolak perubahan doctorId atau waktu jika ada appointment history, dan menolak penutupan slot dengan appointment aktif. Semua operasi perubahan referensi appointment mengunci row schedule terkait sehingga pemeriksaan history tidak mengalami write race. doctorId diturunkan melalui Schedule untuk menghindari nilai doctor yang bertentangan. Response dapat menyertakan doctor summary hasil join.
AppointmentAudit: id UUID, appointmentId foreign key, actorUserId foreign key, action CREATED/CANCELLED/RESCHEDULED/COMPLETED/NO_SHOW, previousStatus nullable, newStatus, oldScheduleId nullable, newScheduleId nullable, cancellationReason nullable, createdAt. Record bersifat append-only melalui application layer dan hanya tersedia bagi pihak berwenang.
User memiliki 0..1 Doctor dan 0..1 Patient sesuai role. Speciality memiliki banyak Doctor; Doctor banyak Schedule; Schedule banyak Appointment historis; Patient banyak Appointment; Appointment banyak audit records.
Foreign keys pada history memakai RESTRICT, bukan cascading deletion. Constraint startTime < endTime wajib. Email, userId, dan licenseNumber memiliki unique constraint. Schedule memakai exclusion constraint berdasarkan doctorId dan interval [startTime, endTime) untuk mencegah overlap.
Appointment memakai partial unique index pada scheduleId WHERE status = CONFIRMED dan exclusion constraint GiST (patientId WITH =, tstzrange(startTime, endTime, '[)') WITH &&) WHERE status = 'CONFIRMED'. CHECK startTime < endTime dan kolom NOT NULL wajib agar interval invalid atau NULL tidak melewati invariant. Migration pertama menjalankan CREATE EXTENSION IF NOT EXISTS btree_gist sebelum exclusion constraints. Trigger sinkronisasi snapshot, guards Schedule, serta constraints dinamai stabil untuk error mapping. SQL khusus untuk constraint atau index yang belum terwakili oleh ORM disimpan dalam versioned migrations. Index query mencakup Schedule doctorId/startTime, Appointment patientId/createdAt, scheduleId, dan status; tambahan index ditentukan dari query plan.

## 11 Concurrency dan transaksi
Semua booking, cancellation, reschedule, dan perubahan schedule dijalankan dalam transaksi PostgreSQL. Redis tidak menjadi lock maupun dasar keputusan booking. Partial unique index menjaga satu booking aktif per slot; exclusion constraints menjaga overlap doctor dan patient, termasuk ketika application code tidak mengambil lock Patient.
Booking mengunci row Schedule melalui SELECT FOR UPDATE pada transaction client, memeriksa waktu dan status AVAILABLE, lalu membuat appointment CONFIRMED serta audit dan mengubah schedule menjadi BOOKED sebelum commit. Trigger database mengambil snapshot waktu dari schedule. Precheck patient overlap berguna untuk error yang ramah; exclusion constraint tetap menjadi pertahanan akhir terhadap request bersamaan.
Row lock Patient boleh digunakan untuk mengurangi contention, tetapi bukan satu-satunya perlindungan AC05. Integration tests wajib melakukan direct SQL writes tanpa lock Patient dan membuktikan database menolak overlap.
Cancellation mengunci appointment dan slot, memeriksa ulang state, waktu, dan ownership, lalu menyimpan CANCELLED, melepaskan slot, dan menambah audit dalam satu transaksi. Reschedule mengunci appointment dan kedua schedule dalam urutan UUID, memvalidasi doctor serta waktu, memperbarui scheduleId dan snapshot melalui trigger, mengklaim slot baru dan melepaskan slot lama. Konflik unique/exclusion mengakibatkan rollback seluruh transaksi; booking lama tetap berlaku.
Urutan lock untuk existing appointment mutations adalah appointment kemudian schedule dengan UUID ascending. Schedule mutation tidak mengambil appointment row lock setelah memperoleh schedule lock; pemeriksaan history dan active appointment dilakukan dengan query biasa dan database guards. Jika lock Patient dipakai, selalu diambil sebelum appointment. Deadlock/serialization failure memiliki maksimal tiga percobaan dengan backoff pendek. Konflik bisnis unique/exclusion tidak diretry sebagai transient error.
Schedule.status BOOKED tetap disimpan pada MVP untuk state slot yang eksplisit. Ini merupakan redundancy yang disengaja: transaksi menjaga BOOKED pada booking/reschedule dan AVAILABLE pada cancellation; terminal attendance mempertahankan BOOKED untuk slot historis. CHECK, unique, dan exclusion constraints tidak dengan sendirinya membuktikan kesetaraan status lintas tabel. Integration tests menguji seluruh mutation paths; invariant reconciliation query mendeteksi status yang menyimpang. Deriving occupancy dari EXISTS appointment CONFIRMED merupakan alternatif sebelum implementation, tetapi memerlukan definisi tambahan untuk slot COMPLETED/NO_SHOW. Perubahan model ini harus dicatat dalam ADR.
Raw SQL menggunakan parameter binding melalui tagged-template $queryRaw/$executeRaw di dalam transaction client yang sama, bukan interpolasi string atau Unsafe API. Prisma dipakai untuk CRUD, relations, dan transaction orchestration; SELECT FOR UPDATE, exclusion constraints, triggers, dan extension dikelola sebagai SQL spesifik PostgreSQL. Partial index tetap memakai migration SQL manual agar tidak bergantung pada preview feature. Dukungan ORM harus diperiksa terhadap versi yang dipin pada foundation.
Keputusan ORM tetap Prisma; mengganti ke TypeORM atau query builder tidak menghapus kebutuhan SQL constraints dan migrations. SQL untuk operasi kompleks ditempatkan sebagai helper terfokus di module terkait dengan input/output types dan integration tests, bukan generic repository wrapper. Jika kompleksitas query meningkat, pilihan ORM ditinjau melalui ADR sebelum implementasi meluas.

## 12 Arsitektur aplikasi
Struktur feature modules: auth, users, doctors, patients, specialities, schedules, appointments. Shared infrastructure: config, database, cache, common decorators/guards/filters/interceptors/pipes, dan main.ts.
Controller menangani HTTP dan DTO, service menangani business rules serta transaksi, dan database layer menangani persistence. Hindari generic repository abstraction yang hanya mengulang Prisma API. Shared code hanya untuk kebutuhan yang benar-benar lintas module.
JWT guard memvalidasi token dan status account. Role guard serta ownership checks diterapkan pada semua protected operations. Database migrations menjadi satu-satunya cara perubahan schema yang direproduksi.

## 13 Redis caching
MVP menggunakan cache-aside untuk doctor detail dengan key doctor:{id} dan TTL 300 detik, speciality list dengan key specialities:list dan TTL 1800 detik, serta directory tanpa filter availability dengan TTL 60 detik. Directory key mencakup specialityId, name, page, limit, dan sort yang dinormalisasi. Hanya page 1 sampai 5 tanpa name filter dicache agar cardinality terkendali; request lain langsung ke PostgreSQL.
Query directory dengan availableFrom/availableTo serta semua public schedule queries langsung ke PostgreSQL pada MVP. Keputusan ini menghindari cache keys dengan rentang waktu arbitrer dan invalidation availability lintas query. Caching schedule dapat ditambahkan setelah benchmark menunjukkan kebutuhan nyata.
Doctor update menghapus key detail per entity setelah commit. Speciality mutation menghapus key list. Cached directory pages mengandalkan TTL pendek; maximum TTL dihitung sejak SET, bukan sejak waktu mutation. Tidak ada namespace versioning, KEYS scan, atau distributed cache-fill lock pada MVP.
Cache fill yang bersamaan dengan mutation dapat mengembalikan data lama sampai TTL berakhir setelah SET; ini diterima untuk metadata directory dan tidak mencakup availability, account authorization, atau booking decisions. Invalidation failure dicatat; database commit tidak dibatalkan. Response tidak menjanjikan metadata real-time.
Private profiles, appointment data, authentication responses, dan isActive tidak dicache. Redis error/timeout menghasilkan fallback PostgreSQL. Uji timeout serta fallback memastikan cache outage tidak menggagalkan operasi core.

## 14 Security dan observability
Password hashing menggunakan bcrypt dengan work factor minimal 10 yang dibenchmark pada runtime target. JWT_SECRET wajib, tidak memakai default development pada production. Startup memvalidasi environment. .env diabaikan Git; .env.example hanya placeholder.
Gunakan Helmet, CORS allowlist dari environment, parameterized ORM queries, batas ukuran body, rate limit khusus register/login, serta rate limit umum. Rate limiting tetap memiliki fallback yang terdokumentasi ketika Redis mati. Token dan password tidak dicatat di logs.
Gunakan structured logging dengan requestId, route, status, duration, dan event type. Hindari request body penuh, reason konsultasi, tanggal lahir, nomor telepon, access token, dan password. Audit bisnis tersimpan terpisah dari application logs.
GET /health/live memeriksa proses. GET /health/ready memeriksa PostgreSQL; kegagalan Redis dilaporkan sebagai degraded tetapi tidak membuat readiness gagal karena cache optional. Endpoint health tidak mengungkap connection string atau credential.
Data development menggunakan synthetic fixtures. Kepatuhan regulasi healthcare dan kesiapan operasional layanan medis nyata tidak diklaim sebagai hasil project portfolio ini.

## 15 Testing dan acceptance criteria
Unit tests memverifikasi AuthService, ScheduleService, AppointmentService, dan DoctorService. Integration tests memakai PostgreSQL terpisah dengan migration yang sama; database mock tidak menjadi bukti concurrency safety. E2E tests menjalankan register, login, directory, slot, booking, retrieval, cancel, dan reschedule.
AC01 Registrasi hanya menghasilkan PATIENT, email duplikat ditolak, dan password tersimpan sebagai hash.
AC02 Token invalid/expired serta account nonaktif ditolak; patient tidak dapat mengakses admin routes; ownership diuji lintas dua patient dan dua doctor.
AC03 Schedule invalid dan overlap ditolak, termasuk concurrent schedule creation; adjacent slots diterima.
AC04 Minimal 20 request concurrent dari patient berbeda ke satu slot menghasilkan tepat satu booking sukses, satu appointment aktif, dan response conflict untuk request kalah.
AC05 Dua concurrent booking untuk patient yang sama pada slot overlap dengan doctor berbeda menghasilkan maksimal satu appointment aktif pada interval tersebut. Direct SQL insert/update tanpa Patient lock juga ditolak exclusion constraint. Tests memverifikasi snapshot dari trigger, reschedule synchronization, serta penolakan perubahan snapshot/time schedule secara langsung.
AC06 Cancellation menyimpan history dan audit serta melepaskan slot. Booking ulang menghasilkan record historis tambahan tanpa melanggar active uniqueness.
AC07 Reschedule berhasil memperbarui slot secara atomik. Jika target slot konflik, appointment dan slot lama tetap berlaku.
AC08 Terminal transition, cutoff waktu, idempotent cancellation, account deactivation, dan schedule update saat BOOKED memiliki tests.
AC09 Redis hit, miss, entity invalidation, directory TTL, dan outage fallback diverifikasi. Schedule dan availability-filtered directory tidak memakai cache. Account-active lookup tetap memakai database saat Redis tersedia maupun mati.
AC10 Swagger menjelaskan payload, roles, responses, pagination, dan errors. README memberikan setup, migrations, bootstrap admin, tests, serta batas scope.
AC11 docker compose up --build menjalankan API, PostgreSQL, dan Redis dari fresh setup tanpa langkah database manual. CI lint, typecheck, tests, dan build lulus.
AC12 Coverage business logic minimal 70 persen dengan target 70 sampai 80 persen. Jumlah awal 20 sampai 30 meaningful tests merupakan pedoman; acceptance cases tidak dikurangi demi mengejar angka tersebut.

## 16 Performance dan reliability
Target local/test: GET doctor directory dan schedule P95 di bawah 300 ms; POST appointment P95 di bawah 500 ms. Ini bukan production SLA dan bukan hasil benchmark yang sudah tercapai.
Benchmark reference memakai dataset synthetic 100 doctor, 3000 slot, dan 1000 appointment history; 20 concurrent clients, warmup 30 detik, lalu measurement 120 detik. Catat hardware, runtime/dependency versions, cache warm/cold, throughput, error rate, dan P95 per endpoint. Booking memakai slot berbeda untuk latency baseline; contention benchmark terpisah mencatat success/conflict ratio.
Reliability wajib: tidak ada double booking dalam pengujian, rollback utuh pada error, controlled responses, fallback Redis, dan tidak ada dependency notification pada transaksi core. Retry jaringan client tanpa idempotency key dapat menghasilkan conflict meskipun operasi awal berhasil; client memeriksa appointment history. Idempotency key untuk POST menjadi future improvement.

## 17 Docker environment dan CI
Docker Compose MVP memuat API, PostgreSQL, dan Redis dengan health checks serta persistent volume PostgreSQL. Migration selesai sebelum API menerima traffic. PostgreSQL Docker image harus menyediakan btree_gist; migration account memerlukan izin CREATE EXTENSION pada database development, test, production, dan shadow database Prisma. Runtime account memakai privilege lebih terbatas. Fresh-volume Docker/CI setup harus menguji extension dan migration otomatis; init scripts Docker saja tidak cukup karena hanya berjalan pada volume baru. Seed data demo bersifat opt-in dan tidak dijalankan otomatis di production.
Environment: NODE_ENV, PORT, DATABASE_URL, REDIS_URL, JWT_SECRET, JWT_EXPIRES_IN, CORS_ORIGINS, LOG_LEVEL; bootstrap admin memakai variabel khusus yang tidak dicatat di logs. RABBITMQ_URL hanya dibutuhkan saat advanced notification diaktifkan. Runtime versions dan dependencies dipin melalui project configuration dan lockfile pada implementation phase.
Development, test, dan production memiliki konfigurasi terpisah. Tests tidak memakai production database. GitHub Actions menjalankan dependency install dari lockfile, lint, typecheck, unit/integration tests, lalu build. Deployment bersifat optional dan terpisah dari acceptance lokal.
Gunakan conventional commits feat, fix, test, docs, refactor, chore. Feature branches digabung melalui pull request; develop optional untuk solo project. Jangan menyimpan secret, database dump sensitif, atau token pada repository.

## 18 Notification extension
Setelah MVP stabil, tambahkan transactional outbox pada PostgreSQL. Appointment transaction menyimpan outbox event bersama appointment dan audit. Worker mempublish ke RabbitMQ dan retry terpisah sehingga crash setelah commit tidak menghilangkan event.
Event memiliki eventId, eventType, appointmentId, occurredAt, dan schemaVersion dengan payload minimal. Consumer idempotent berdasarkan eventId; delivery diperlakukan sebagai at-least-once, bukan exactly-once. Terapkan bounded retries, backoff, dead-letter queue, dan status delivery yang dapat diperiksa.
Email/SMS failure tidak mengubah appointment yang sudah committed. Recipient data diambil melalui mekanisme internal berizin; jangan menyebarkan medical reason pada event. Acceptance extension mencakup broker outage, duplicate event, worker restart, dan provider failure.

## 19 Roadmap dan deliverables
Tahap 1 Foundation: NestJS, config validation, Prisma schema/migrations, Docker database, auth, role/ownership conventions, dan baseline tests. Selesai ketika register/login/account deactivation terverifikasi.
Tahap 2 Core domain: doctor, patient, speciality, schedule, validation, serta database overlap constraints. Selesai ketika permissions dan schedule invariants terverifikasi.
Tahap 3 Appointment: booking, cancel, reschedule, terminal states, audit, transactions, dan concurrency tests. Selesai ketika AC04 sampai AC08 lulus pada PostgreSQL nyata.
Tahap 4 Cache dan quality: Redis, invalidation/fallback, E2E, Swagger, structured logging, README, dan CI. Selesai ketika seluruh acceptance MVP lulus dan benchmark report tersedia.
Tahap 5 Advanced: outbox, RabbitMQ, notification service, retry, dan duplicate handling. Tahap ini tidak menghalangi release MVP.
Rencana 14 hari adalah timebox: hari 1 sampai 4 foundation; 5 sampai 6 domain; 7 sampai 9 appointment dan concurrency; 10 sampai 12 cache, integration/E2E, documentation; 13 sampai 14 CI, benchmark, dan polishing. Docker serta testing dimulai sejak awal. Notification extension dijadwalkan setelah seluruh acceptance MVP terpenuhi, bukan dipaksakan dalam timebox.
Deliverables MVP: source code, migrations, .env.example, Dockerfile/Compose, automated tests, CI workflow, Swagger, README, ERD, architecture diagram, benchmark report, dan engineering decision notes. Portfolio menjelaskan scope yang selesai serta hasil yang benar-benar diverifikasi.

## 20 Risks dan future improvements
Risiko utama adalah race condition, permissions terlalu luas, stale cache, scope creep, dan tests yang hanya menggunakan mock. Mitigasinya adalah database constraints, transaksi dan lock protocol, ownership checks, TTL/invalidation, roadmap bertahap, dan integration/concurrency tests pada PostgreSQL.
Future improvements meliputi refresh-token rotation, password reset, email verification, idempotency keys, notification delivery tracking, configurable cancellation window, recurring availability, doctor ratings, tracing, metrics, dan horizontal scaling. Payment serta fitur klinis memerlukan PRD dan review tersendiri.

## 21 Riwayat revisi
Versi ini menggantikan PENDING dengan direct confirmation; memperjelas slot, waktu, patient overlap, registration roles, serta terminal states; mengubah relasi Schedule ke banyak historical Appointment dengan satu active booking; menetapkan cancellation/reschedule contract; menambahkan appointment audit; dan membuat concurrency serta acceptance criteria dapat diuji.
Response contract, endpoint admin, refresh-token scope, deactivation, caching, Docker setup, performance benchmark, serta roadmap juga diselaraskan. Dokumen versi 1.0 tetap menjadi arsip referensi.
Versi 1.2 menambahkan patient exclusion constraint, snapshot waktu dengan trigger database, kebutuhan btree_gist di migration/setup, batas penggunaan SQL pada Prisma, keputusan menyimpan BOOKED, account-active lookup tanpa cache, cache MVP yang lebih sederhana, scope payment yang disengaja, permission matrix, serta katalog error lengkap. Versi 1.1 tetap disimpan sebagai arsip.

## 22 Referensi teknis
PostgreSQL constraints dan exclusion constraints: https://www.postgresql.org/docs/current/sql-createtable.html
PostgreSQL partial indexes: https://www.postgresql.org/docs/15/indexes-partial.html
Prisma transactions dan transaction conflicts: https://docs.prisma.io/docs/orm/v7/prisma-client/queries/transactions
PostgreSQL btree_gist UUID dan GiST operator classes: https://www.postgresql.org/docs/15/btree-gist.html
Prisma unsupported features dan dukungan partial indexes: https://www.prisma.io/docs/orm/v7/prisma-schema/data-model/unsupported-database-features
Prisma indexes dan partialIndexes preview flag: https://www.prisma.io/docs/orm/prisma-schema/data-model/indexes
