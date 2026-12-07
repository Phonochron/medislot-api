# Vercel Hobby + Neon demo

Deploy the existing NestJS API as a Vercel Function using the native `nestjs`
framework preset and `src/main.ts`. The database stays in the dedicated Neon
`medislot-demo` project (`medislot_demo` database). No Docker wrapper, duplicate
authentication implementation or frontend is required.

## Scope and configuration

- Use the existing Hobby account/workspace; do not enable a Pro trial or paid
  resource. Hobby is for personal non-commercial projects and has usage caps.
- Use Node.js 24.x. `vercel.json` generates Prisma Client before building and
  selects Singapore (`sin1`), near the existing Neon database.
- Install with `npm ci --include=dev` so Nest CLI and TypeScript are available
  during the build even when `NODE_ENV=production` is configured.
- `src/config/swagger-ui-assets.ts` explicitly reads and serves Swagger browser
  assets from the installed package so serverless file tracing retains them.
  Missing assets produce a blank Swagger UI even when documentation HTML and
  OpenAPI JSON return 200. The native NestJS preset rejects `functions.includeFiles`
  overrides in this deployment; no separate function wrapper is required.
- Migrations and role provisioning have already run separately against Neon.
  Never run privileged migrations from a function or during Vercel builds.
- Upload only the restricted runtime database URL, with `connection_limit=3`.
  The owner URL and administrator credentials stay private locally.
- Redis is unavailable for this profile. Existing PostgreSQL fallback remains
  active; readiness can return HTTP 200 with `status: degraded` and Redis down.
- RabbitMQ and notification workers are not deployed. Outbox records remain
  pending. A stateless function is not a continuously running queue consumer.
- `.vercelignore` excludes local credential files, local database files,
  development tool configuration, build outputs and machine-specific notes.
  `.vercel/` is also ignored by Git.

See [NestJS support](https://vercel.com/docs/frameworks/backend/nestjs) and
[Hobby limits](https://vercel.com/docs/plans/hobby). A successful local build
does not prove function bundling, account access or public API behavior.

## Project setup

Use a project named `medislot-api-demo` linked to
`Phonochron/medislot-api`, production branch `main`, repository root directory.
Confirm the workspace and Hobby plan before creating the project. Give Vercel's
GitHub integration access to this private repository if required.

Set these environment variables for the intended deployment environment:

| Key              | Value                                                         |
| ---------------- | ------------------------------------------------------------- |
| `NODE_ENV`       | `production`                                                  |
| `DATABASE_URL`   | Private restricted URL from `.demo-output/render-runtime.env` |
| `REDIS_URL`      | `redis://127.0.0.1:0`                                         |
| `JWT_SECRET`     | Independent random secret of at least 32 characters           |
| `JWT_EXPIRES_IN` | `15m`                                                         |
| `CORS_ORIGINS`   | Assigned HTTPS API origin; add frontend origin later          |
| `LOG_LEVEL`      | `info`                                                        |

Store secret values as encrypted/sensitive environment variables. Do not upload
`render-neon.env`, owner/publisher credentials, bootstrap credentials, or raw
request files. Allow the platform to supply its listen port.

## Account access

The connector may read a user profile while lacking access to the user's default
workspace. HTTP 403 on project/workspace reads is an authorization blocker, not
an application error. Do not switch to another workspace or create a paid team
to work around it.

If using CLI instead, authenticate deliberately, then verify the intended target
with `vercel project inspect --non-interactive` before project mutations. When
the project does not yet exist, create/link the specifically authorized project
and verify the resulting owner and project before adding environment variables.
Keep any private access token in `.demo-output/vercel-access.env`, never in Git,
command arguments, deployment source or chat.

## Verification

After observing a successful cloud build, verify the production URL:

```powershell
$env:DEMO_BASE_URL = 'https://YOUR-API.vercel.app'
$env:DEMO_REQUIRE_REDIS = 'false'
$env:DEMO_TIMEOUT_MS = '90000'
npm run demo:verify:deployed
```

This performs twelve read-only HTTP checks, including Swagger JavaScript/CSS assets, PostgreSQL readiness,
Swagger/OpenAPI release metadata, the patient home endpoint and private-route rejection. It requires the
actual API response; a Vercel authentication/protection page is not a pass.
Do not claim a public demo until these checks succeed without bypass credentials.

Then use the private synthetic admin credentials in Swagger to verify login and
the authenticated booking/cancellation/reschedule flow with synthetic users and
future schedules. Never publish tokens or account records. Notification delivery
requires separate hosting and separate end-to-end evidence.

Record the deployed commit, deployment ID, URL and sanitized verification result
after observing them. Roll back application code through Vercel deployment
history; do not reset the database or delete the Neon project.
