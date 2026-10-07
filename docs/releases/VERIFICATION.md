# Kandidat release portofolio v1.0.0

Status: **prepared locally, unpublished**. Versi 1.0.0 pada manifests/Swagger adalah metadata kandidat. Belum ada tag/release GitHub. Finalisasi/demo dari task sebelumnya dipertahankan sebagai bagian kandidat; LOCAL_RUN.md dan output privat tidak menjadi release content.

## Scope

Backend MVP + demo notification provider + finalization/demo tooling + portfolio documentation. Tidak mengubah API routes, database schema atau business rules dalam persiapan release ini. API prefix tetap /api/v1. Versi backend dan notification package diselaraskan untuk first repository release; dependencies tidak di-upgrade.

Release title: **MediSlot API v1.0.0 — Backend Portfolio MVP**. Ready-to-review body: [v1.0.0.md](v1.0.0.md). Portfolio overview: [PORTFOLIO.md](../../PORTFOLIO.md).

## Evidence boundary

CI baseline [270156e](https://github.com/Phonochron/medislot-api/actions/runs/37626636505) passed 196 MVP tests and 13 notification tests, real Redis/RabbitMQ integration and fresh core Compose. Itu bukan CI untuk uncommitted candidate tree saat ini. [Finalization report](../testing/FINALIZATION_VERIFICATION.md) mencatat local demo evidence.

## Local candidate checks — 2026-10-07

| Check                                                                                 | Result                                                                                                                                               |
| ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run release:check`                                                               | Passed: root/service manifests, lockfiles, Swagger version and release documents are consistent with v1.0.0.                                         |
| `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm run build`          | Passed.                                                                                                                                              |
| `npm run test:mvp`                                                                    | 193 passed, 3 skipped; 21 suites passed, 1 skipped. Real PostgreSQL exercised; Redis integration skipped because `TEST_REDIS_URL` is not configured. |
| MVP coverage gates                                                                    | Passed: statements 97.70%, branches 85.27%, functions 98.75%, lines 98.76%.                                                                          |
| `npm run test:notifications`                                                          | 12 passed, 1 skipped. Real PostgreSQL cases passed; real RabbitMQ integration skipped locally.                                                       |
| `npm run test:demo`                                                                   | 3 passed, no skips. These verify demo configuration and transcript privacy, not the full HTTP journey.                                               |
| `git diff --check` and relative Markdown links in the five release/overview documents | Passed; no missing targets.                                                                                                                          |

These checks cover the local release candidate. Dependencies were not changed: lockfile changes only align package versions. Existing local demo evidence remains in the finalization report; the previously running interactive server was not restarted to verify its runtime Swagger version. Candidate CI, standalone notification-worker containers and the new backend-demo Compose profile remain pending.

## Release content

Include source, SQL migrations, manifests/lockfiles, scripts/tests, Compose/Dockerfiles, architecture/API/decision docs, changelog, portfolio overview and reviewed synthetic sample result. Exclude `.env*` selain `.env.example`, `.demo-output`, `.prd-work`, `.local-db`, node_modules, dist, coverage, logs, DOCX source documents and machine-specific LOCAL_RUN.md.

Tidak ada LICENSE baru yang dipilih secara otomatis. Repository tetap private; persiapan release tidak mengubah visibility atau memberikan lisensi baru. `private:true` pada package mencegah accidental npm publishing dan tetap dipertahankan.

## Before publishing

1. Review candidate diff dan jalankan metadata/format/lint/typecheck/build serta tests/demo yang relevan.
2. Commit/push hanya release content yang diperlukan dan verifikasi final commit SHA.
3. Tunggu kandidat commit lulus CI, termasuk demo job baru. Catat run URL dan exact commit pada release evidence.
4. Review limitations/security dan release notes. Setelah persetujuan untuk publishing, buat tag v1.0.0 pada exact verified commit lalu GitHub Release memakai body yang disiapkan.

Publish/tag push, public visibility, deployment dan npm publishing tidak dilakukan dalam persiapan lokal ini. Tag tidak boleh diarahkan ke baseline 270156e karena baseline belum memuat finalization/demo/release files.
