# Reproducible MVP benchmark

Jalankan `npm run build`, siapkan dedicated TEST_DATABASE_URL owner (nama `medislot*_test`), kemudian `npm run benchmark:mvp`. Owner memerlukan CREATE DATABASE/ROLE/EXTENSION. Runner membuat database benchmark synthetic baru dan runtime role terpisah; tidak reset/drop database existing. Jangan memberikan production URL.

Reference profile mengikuti ukuran awal PRD: **100 doctor, 3000 slot, 1000 completed appointment history**, 20 clients, warmup 30 detik, measurement 120 detik per endpoint. Slot berisi 1000 historical + 2000 future AVAILABLE. Dataset counts diperiksa melalui SQL. Scenario directory, public schedules, dan POST appointment berjalan berurutan (~8 menit), memakai HTTP/Nest guards/services/Prisma/constraints/audit sebenarnya.

JSON result berada di `reports/` dengan timestamp UTC. Isinya hardware, Node/PostgreSQL/dependency versions, dataset, client count, cache condition, request/status counts, throughput, error rate, nearest-rank P50/P95/P99/max. `scenarios/metrics.test.mjs` memverifikasi percentile dan error calculation. `BENCHMARK_PROFILE=smoke` menggunakan 2 clients, warmup 1 detik, measurement 3 detik; ini hanya workload validation, bukan reference acceptance.

## Metode dan batas

- Load generator dan API benchmark berbagi Node process, listen pada port loopback ephemeral. Database native berjalan terpisah. Rate limiter diganti hanya dalam isolated testing module agar quota security tidak mendominasi latency test; limiter aplikasi normal tetap aktif dan diuji terpisah.
- Benchmark patient JWT ditandatangani untuk synthetic fixtures; principal/isActive guard tetap membaca PostgreSQL. Login bcrypt tidak termasuk POST booking latency. Satu hash bcrypt cost 12 dicatat terpisah sebagai smoke calibration, bukan statistical login benchmark.
- Setiap worker mempunyai pool slot disjoint. Booking yang berhasil dibatalkan sebelum request selanjutnya agar baseline tidak kehabisan slot atau sengaja berebut slot. Cancellation menambah database load tetapi durasinya dikecualikan dari POST samples. Throughput memakai elapsed wall time worker loops termasuk cleanup. History/audit tumbuh dan final appointment count dicatat.
- Contention tests terpisah membuktikan 20 requests satu slot: satu sukses dan sisanya controlled conflict. Latency baseline tidak dicampur dengan ratio conflict tersebut.
- Tanpa `BENCHMARK_REDIS_URL`, Redis sengaja unavailable (port 0) dan metadata reads memakai PostgreSQL fallback. Hasil ini tidak membuktikan warm Redis performance atau Redis cold-fill behavior. URL Redis, bila diberikan, harus menunjuk instance/database khusus benchmark; jangan pakai cache aplikasi bersama. Metadata warmup mengisi cache pada profile Redis-enabled.
- Warmup menghangatkan connections dan database; OS page cache tidak dibersihkan. Tidak ada klaim cold disk test, throughput saturation, benchmark production, atau SLA. Background processes dan machine contention dapat memengaruhi hasil.
- Raw samples in-memory mencakup semua measured attempts, termasuk non-2xx/network failures. Empty samples tidak memiliki P95. TargetMet mensyaratkan P95 di bawah target dan error rate 0. Cleanup failures menyebabkan exit nonzero. Target smoke tidak boleh disamakan dengan acceptance reference.

Hasil reference dan perbandingan target ada di [MVP report](../docs/testing/MVP_VERIFICATION.md). Raw reports berisi synthetic metadata/aggregate measurements, tidak berisi connection strings, JWT, password, patient reason, atau identifiers patient/user.
