# ADR 0004: Core Domain dan structured schedule writes

Status: accepted, 2026-10-06.

Gunakan module Doctor, Patient, Speciality, dan Schedule yang terpisah, controller untuk HTTP/DTO/permission, service untuk rules/transaksi, shared pagination/time validation, dan explicit public/private Prisma selects. PasswordModule mengekspor password handling yang dipakai Auth dan doctor provisioning. Shared databaseOperation menerjemahkan persistence failures yang dikenal; unknown errors tetap fail closed.

Prisma 6 tidak mengekspos constraint name secara terstruktur pada semua exclusion/check violations. Parsing `database_error` atau pesan SQL dapat salah memetakan internal errors. Migration `20261006000100_schedule_write_result` menambahkan fungsi SECURITY INVOKER `write_schedule`: tiga static SQL branches (create/update/delete), dan PostgreSQL subtransaction menangkap integrity violation untuk mengembalikan SQLSTATE serta CONSTRAINT_NAME. Function tidak membawa API code/message atau menambah privilege caller. Application hanya memetakan nama constraint yang dikenal; unknown constraint menjadi INTERNAL_ERROR dan outer transaction rollback.

Parameter binding memakai Prisma tagged `$queryRaw`; tidak ada dynamic SQL atau Unsafe API. Function berjalan pada transaction client yang sama dengan row lock, ownership, time/history checks, dan readback. Schedule create mengunci Doctor row untuk menserialisasi writers aplikasi pada doctor yang sama. Existing mutations mengunci Schedule sesuai ownership lalu membaca history/active appointment; tidak mengambil Appointment lock. Trigger/constraints tetap melindungi direct SQL writers. Row lock tidak dicache atau dipindahkan ke Redis.

Slot dengan CONFIRMED disembunyikan dari public availability walaupun Schedule.status salah akibat direct writes. BOOKED tidak dapat diubah client menjadi AVAILABLE/UNAVAILABLE; appointment lifecycle tahap 5–6 mengelolanya. Public doctor queries menyaring account aktif dan tidak memilih private fields. Admin tetap dapat mengelola metadata/schedule doctor nonaktif; check participant aktif pada booking menjadi tahap berikutnya.

List rows/count memakai REPEATABLE READ dengan deterministic ordering. Offset pagination dibatasi; cursor pagination/query tuning dapat dipertimbangkan setelah benchmark. Date ranges dibatasi 31 hari, availability from wajib future, timestamps wajib timezone dan maksimal millisecond precision. Description/bio nullable dapat dikosongkan; patient nullable clearing tetap mengikuti kontrak tahap 3.

Known unique collision pada nested User.create(Doctor.create) dipetakan berdasarkan metadata `modelName: User`, `target: license_number`, yang diverifikasi pada PostgreSQL nyata. Tidak menggunakan isi error message.

Referensi: [PostgreSQL exception diagnostics](https://www.postgresql.org/docs/17/plpgsql-control-structures.html#PLPGSQL-EXCEPTION-DIAGNOSTICS), [PostgreSQL error codes](https://www.postgresql.org/docs/17/errcodes-appendix.html). API project tetap Prisma 6.19.3; dokumentasi Prisma major terbaru tidak menjadi alasan mengganti transaction API yang sudah dipin.
