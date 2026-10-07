# ADR 0007: Cache metadata publik dan dependency optional

Tanggal: 2026-10-07. Status: diimplementasikan; validasi Redis asli lokal masih tertunda.

PostgreSQL tetap menjadi source of truth. `MetadataCacheService` menjalankan cache-aside; service domain menentukan key, TTL, decoder, serta loader. `RedisService` hanya menangani transport. Tidak ada dependency baru atau Redis lock untuk booking.

| Read | Key / eligibility | TTL |
| --- | --- | --- |
| Public doctor detail | `doctor:{uuid-lowercase}` | 300 detik |
| Speciality list | `specialities:list`, seluruh catalogue lalu pagination | 1800 detik |
| Doctor directory | speciality UUID/all, name-none, page, limit, sort tetap | 60 detik |

Directory hanya dicache untuk page 1–5 tanpa name maupun availability filter. Hasil dengan total nol tidak dicache, sehingga arbitrary speciality UUID tidak mengisi Redis dengan empty entries. Page/limit divalidasi DTO; sort tetap createdAt DESC, id DESC. Catalogue speciality dibatasi 1000 rows; catalogue lebih besar menggunakan pagination PostgreSQL tanpa cache. Payload SET dibatasi 1 MiB. Environments harus mempunyai Redis database terpisah karena key tidak memakai environment namespace.

Decoder cache memvalidasi bentuk data, memilih field publik, mengembalikan timestamp sebagai Date, dan merekonstruksi `PaginatedResult`. Cache hit dan miss mempertahankan HTTP envelope/pagination. Invalid JSON/schema dianggap miss. Null/missing doctor tidak dicache.

Doctor update menghapus key detail setelah transaksi selesai, termasuk update fullName/isActive melalui UsersService. Speciality create/update/delete menghapus key list setelah commit. Failed writes tidak menghapus cache. Directory memakai TTL saja: nama, speciality, atau membership dokter aktif dapat tertinggal sampai 60 detik sejak SET. Public detail tetap memeriksa doctor aktif di PostgreSQL pada setiap request. Embedded speciality pada detail dapat tertinggal sampai 300 detik setelah speciality mutation. Ini metadata publik; protected principal/isActive, private profile, schedules, availability, dan appointment selalu membaca database.

Concurrent cache fill setelah mutation dapat memasang metadata lama lagi hingga TTL sejak SET berakhir. Tidak ada namespace versioning, KEYS scan, distributed fill lock, atau invalidation lintas directory. Invalidation yang gagal tidak membatalkan commit. Client tidak menjanjikan metadata real-time.

Redis connect dan command masing-masing dibatasi 150 ms. Concurrent initial connects berbagi satu promise. Setelah failure, client ditutup dan cooldown 1000 ms mencegah reconnect storm; request berikutnya sesudah cooldown mencoba lagi. Offline queue dan automatic replay dinonaktifkan. Shutdown menutup client dan menghentikan akses selanjutnya. Cache errors ditelan pada boundary cache; loader/database errors tetap diteruskan ke exception filter.

Readiness tetap 200/degraded ketika hanya Redis gagal; PostgreSQL failure tetap 503. Cache warnings dibatasi satu per 10 detik per process dan hanya berisi event/operation, tanpa key, URL, raw error, atau payload. HTTP JSON logs memuat requestId, event, route template, method, statusCode, durationMs tanpa concrete path/query/body/token. Tidak ada cache hit metrics atau klaim P95 pada tahap ini.

Rate limiter tetap in-memory per process: umum 100/menit, register 5/menit, login 10/menit per tracker. Ia tetap berjalan saat Redis mati. Beberapa API replicas tidak berbagi quota; deployment multi-instance perlu keputusan limiter terpisah.

SET memakai EX untuk menyimpan nilai dan TTL secara atomik, sesuai [Redis SET](https://redis.io/docs/latest/commands/set/). Opsi transport mengikuti dependency ioredis 5.8.1 yang sudah dipin; upgrade major tidak termasuk perubahan ini.
