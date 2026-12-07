# Security and dependency review

Date: 2026-12-07 (Asia/Jakarta). Scope: the local working tree for the synthetic portfolio demo; this is not a healthcare security certification.

## Dependency updates

- Updated `@nestjs/platform-express` from 11.2.7 to 11.2.12. Its resolved `body-parser` 2.4.0 and `multer` 2.5.0 address the advisories reported for the previous versions.
- Updated the patient frontend's `react-router-dom` from 7.18.4 to 7.18.7 and its ESLint tooling to compatible patched versions.
- Updated backend `typescript-eslint` to 8.74.0 and applied non-major lockfile security updates. No forced major upgrade was used.

## npm audit results

These are dependency-tree findings, not counts of independently exploitable vulnerabilities. Registry results can change.

| Package | Before | After |
| --- | --- | --- |
| Backend, all dependencies | 39: 30 moderate, 7 high, 2 critical | 25: 21 moderate, 4 high |
| Backend, `--omit=dev` | 8: 1 moderate, 7 high | 4 high |
| Patient frontend | 12: 9 moderate, 2 high, 1 critical | 0 |
| Notification service | 0 | No dependency changes |

The four remaining production-audit entries are `prisma`, `@prisma/config`, `deepmerge-ts`, and `effect`, representing two underlying advisories: [recursive object exhaustion](https://github.com/advisories/GHSA-ggr8-5vv4-36mx) and [schema regular-expression denial of service](https://github.com/advisories/GHSA-7589-6fvf-x4pw). `npm explain` identifies the path through Prisma CLI/config, with Prisma also an optional peer of the runtime client. The audited tree still reports this path with `--omit=dev`; do not assume it is absent from a deployment artifact. A Prisma major migration and packaging/reachability verification need a separate compatibility review, including database migration replay and integration tests. Remaining moderate findings are in Jest/Nest CLI glob-related development dependencies. Do not use `npm audit fix --force` as a substitute for that review.

## Verification and limits

- Backend formatting, lint, TypeScript, build, and 78 Jest unit/HTTP tests passed after the updates.
- Frontend formatting, lint, build, 13 unit tests, and 11 Chromium browser tests with API fixtures passed after the updates.
- The previous commit `751a3b8` passed [GitHub Actions](https://github.com/Phonochron/medislot-api/actions/runs/47753178877), including quality, patient web, and core Compose jobs. That run predates these dependency changes.
- This machine did not run the updated dependencies against dedicated PostgreSQL, Redis, RabbitMQ, or Docker. Those regression checks are still needed before deployment; the frontend browser tests did not exercise a live backend.
- The review did not verify real medical-data readiness, penetration testing, backups, recovery, or current hosted settings. The prior [security review](SECURITY_REVIEW.md) remains historical evidence, not a current audit result.
