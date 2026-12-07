# Baseline

Date: 2026-12-07 (Asia/Jakarta)

Scope: local inspection and verification of the current working tree for a synthetic portfolio demo. The frontend and several configuration/documentation changes were already uncommitted. No application source, database, or existing changes were modified for this review.

## Results

| Area | Check | Result |
| --- | --- | --- |
| Backend | Prettier, ESLint, TypeScript, Nest build | Passed |
| Backend | Jest unit and HTTP tests | 78 passed, 11 suites |
| Database | Prisma schema validation | Passed |
| Frontend | Prettier, ESLint, TypeScript and Vite build | Passed |
| Frontend | Vitest | 13 passed, 4 files |
| Frontend | Playwright Chromium with intercepted API fixtures | 11 passed |
| Notifications | Node tests without external services | 8 passed, 5 skipped |
| Supporting scripts | Benchmark metrics and demo configuration tests | 4 passed |
| Deployment scripts | Configuration tests | 9 passed, 1 hosted-database test skipped |

Windows used Node 26.1.0; the repository pins Node 24.11.1 for CI. These results do not replace a run on the pinned runtime. Vite, Playwright, Prisma validation and the Node test runner initially encountered sandbox process/network restrictions; the relevant checks passed when rerun outside the sandbox. Playwright initially lacked its matching Chromium executable; the browser was installed in a temporary cache for the successful run.

## Not verified in this run

- PostgreSQL integration, concurrency, migration replay and Redis/RabbitMQ integration: no dedicated test service URLs were configured. The five skipped notification cases require these services. Existing databases were not used or reset.
- Docker Compose: Docker Desktop's Linux engine was unavailable.
- Live hosted API and the real frontend-to-backend journey: browser tests used intercepted fixtures. Historical deployment reports are not proof of current health.
- Fresh dependency/security audit, full accessibility audit, production load testing and real notification delivery.

## Maintainability and next stage

The feature-oriented backend modules, shared infrastructure, independent frontend, and separate worker package provide clear boundaries. Appointment logic is split by rules, transactions, queries and auditing, reflecting its complexity. Naming varies between `appointment.*` and `appointments.*`; this is cosmetic and does not justify a risky rename during baseline verification. Historical verification documents should remain distinguishable from current results.

Next, run a fresh dependency audit, review its reachability and packaging impact, and address verified issues with proportional regression tests. Set up isolated test services before claiming the integration suite or Docker deployment verified. Keep the existing working-tree changes intact and review them before any commit or publication.
