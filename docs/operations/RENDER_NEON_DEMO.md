# Render Free + Neon Free demo

This deployment uses one Docker web service and a dedicated Neon PostgreSQL
database. It is a synthetic portfolio demo. No patient data, payment processing,
email delivery or always-on availability is promised.

## Deployment decisions

- `render.yaml` explicitly selects `plan: free`, Singapore and manual deployment.
- Neon owns persistent database storage. Do not create a Render PostgreSQL service.
- Redis is intentionally unavailable (`redis://127.0.0.1:0`); existing PostgreSQL
  fallback remains active. Readiness returns HTTP 200 with `status: degraded` when
  PostgreSQL is ready and Redis is down. This is expected for this profile.
- Notification workers and RabbitMQ are deferred. Outbox records remain pending;
  no notification delivery claim is made for this demo.
- Migrations and privileged role provisioning run locally, before deployment.
  The runtime container receives only the restricted application database URL.
- No paid pre-deploy job, background worker, persistent disk or plan upgrade is
  included. Check both dashboards still show Free before creating resources.

Render Free services sleep after 15 minutes without incoming traffic and have a
shared monthly free-hours allowance. Wake-up requests can be slow. Neon also
scales to zero and imposes Free-plan quotas. Do not add keep-alive polling to
defeat idle suspension. See [Render Free](https://render.com/docs/free) and
[Neon pricing](https://neon.com/pricing) for current limits.

## 1. Create the dedicated Neon database

Use an isolated Free project named `medislot-demo`, PostgreSQL 17, and the nearest
available region to the Render service. Create a database named `medislot_demo`
owned by the default project owner. Do not reuse a database containing user data.

Obtain its **direct** connection URL (pooling disabled) with `sslmode=require`.
Keep this owner URL private. Runtime roles must be created by the SQL provisioning
script, not through Neon Console/API: console-created roles inherit
`neon_superuser` privileges. See [Neon roles](https://neon.com/docs/manage/roles).

The existing migration enables `btree_gist`. Successful cloud migration and role
provisioning must be confirmed against Neon; local PostgreSQL tests alone do not
prove provider compatibility.

## 2. Prepare schema, restricted roles and synthetic demo data

From the repository root, with the pinned Node version and dependencies installed:

```powershell
node scripts/setup-render-env.mjs
```

Open `.demo-output/render-neon.env` locally and replace only
`MIGRATION_DATABASE_URL` with the private direct URL. The generator creates
distinct runtime, publisher and synthetic administrator passwords, and refuses
to overwrite an existing file. `.demo-output/` is ignored by Git.

```powershell
node --env-file=.demo-output/render-neon.env scripts/prepare-hosted-demo.mjs
node --env-file=.demo-output/render-neon.env scripts/export-render-env.mjs
```

Setup requires explicit opt-in, restricts database names to the demo namespace,
applies existing migrations, grants restricted SQL permissions, preserves an
existing administrator and seeds synthetic records. It never resets a database.
If setup fails, resolve it before deploying. Raw child-process errors are withheld
to avoid credential disclosure; troubleshoot locally without publishing secrets.

The second command writes only `DATABASE_URL` to
`.demo-output/render-runtime.env`, with a three-connection pool. It refuses to
overwrite an existing output. After an intentional password rotation, update the
private runtime file and Render environment together.

Keep owner, publisher and administrator credentials local. Do not commit either
file or upload the setup file to Render. Windows file permissions follow the
workspace ACL; the `0600` creation mode is not a Windows ACL guarantee.

## 3. Create the Render web service

After the reviewed deployment files are committed and pushed, authorize Render
to read the private `Phonochron/medislot-api` repository. Use a Blueprint from
`render.yaml`. Review that it creates exactly one **Free** Docker web service.
Alternatively create a Web Service with these values:

| Field                | Value                  |
| -------------------- | ---------------------- |
| Name                 | `medislot-api-demo`    |
| Branch               | `main`                 |
| Runtime              | Docker                 |
| Dockerfile / context | `./Dockerfile` / `.`   |
| Instance             | Free                   |
| Region               | Singapore              |
| Health check         | `/api/v1/health/ready` |
| Auto deploy          | Off                    |

Use the environment keys in `render.yaml`. Supply `DATABASE_URL` from the private
runtime file. Let Render generate `JWT_SECRET`; use a strong independent random
secret if creating the service manually. Set `CORS_ORIGINS` to the assigned HTTPS
service origin once known. Swagger on the same origin does not need an external
frontend origin. Never add `MIGRATION_DATABASE_URL`, `DB_RUNTIME_PASSWORD`,
bootstrap credentials or publisher credentials to the service.

Confirm Free-plan selection before starting deployment. Do not add a payment
method, accept a paid upgrade or enable extra resources for this demo.

## 4. Verify the public deployment

Once the dashboard reports a successful deployment, open `/api/v1/health/ready`
to wake the service and database. If the initial request times out or reports a
database failure during cold start, wait for startup to finish and retry.
Persistent failures require log inspection; never treat them as a passing check.

```powershell
$env:DEMO_BASE_URL = 'https://YOUR-SERVICE.onrender.com'
$env:DEMO_REQUIRE_REDIS = 'false'
$env:DEMO_TIMEOUT_MS = '90000'
npm run demo:verify:deployed
```

The verifier checks seven read-only requests: liveness, database readiness,
Swagger HTML, release version and appointment/security declarations in OpenAPI,
public specialities/doctors, and unauthorized rejection of the private patient
route. It accepts Redis downtime only through the explicit opt-out above. It
does not prove the authenticated booking flow or notification delivery.

Use the private synthetic admin credentials in Swagger to validate login and the
booking/cancellation demo with synthetic accounts and future schedules. Do not
publish tokens, credentials or raw responses containing account data. Record
the deployed commit SHA and sanitized verification result only after observing
them. The earlier CI results describe CI, not this cloud environment.

## Verification and rollback

```powershell
npm run test:deployment
npm run lint
npm run typecheck
```

Set `TEST_DATABASE_URL` to the existing isolated test-owner database to enable
the hosted setup integration test. It creates a separate demo fixture, provisions
restricted roles, runs setup twice, verifies migrations and checks that existing
administrator credentials are preserved. Without that URL, the database test is
explicitly skipped. Existing test databases are not reset.

For an application regression, manually deploy the last known good commit in
Render. Do not roll back migration history or delete the Neon project as part of
application rollback. Resource deletion and database removal need separate review.

Deployment reference: [Render Blueprint specification](https://render.com/docs/blueprint-spec).
