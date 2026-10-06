# Database integrity dan migration ownership

Status: implemented.

Migrations mempertahankan schema relasional di Prisma serta integritas PostgreSQL yang tidak tersedia dalam ORM di SQL. Setiap snapshot appointment diambil database dari schedule, dengan exclusion constraint patient pada interval snapshot. Tidak digunakan range column Unsupported di Prisma; SQL tstzrange expression menghindari generated range field dalam client DTO.

Schedule history guard memeriksa appointment dan audit old/new slot. Menyentuh updated_at untuk row-version synchronization pada reference writes adalah redundancy yang disengaja guna mencegah stale snapshot writes pada REPEATABLE READ. Triggers tetap SECURITY INVOKER; runtime harus memiliki privileges table yang dibutuhkan tanpa menjadi owner.

Audit append-only ditegakkan oleh trigger dan grants; runtime tidak diberi permission menghapus appointments. Role/profile compatibility memakai row locking serta version writes. User tanpa profil sementara tetap diperbolehkan agar creation transaction dapat menulis user lebih dahulu.

Compose memakai migration job terpisah yang memiliki tools dan credential owner; API menerima hanya credential runtime. Migration job harus selesai sukses sebelum API dimulai. Seed tidak otomatis dijalankan pada startup. Admin bootstrap serialized dengan advisory transaction lock dan menolak overwrite; demo seed opt-in menggunakan data synthetic dan password acak yang tidak dipublikasikan.

Database native integration tests terpisah dari Foundation HTTP tests. TEST_DATABASE_URL harus menunjuk nama medislot*_test; tests tidak melakukan TRUNCATE/reset atau menghapus database. CI memakai disposable PostgreSQL service. Local Windows verification memakai cluster baru di .local-db pada port 55432, bukan PostgreSQL service pengguna yang sudah ada.
