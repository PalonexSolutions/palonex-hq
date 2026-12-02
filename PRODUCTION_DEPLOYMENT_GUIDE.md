# Production deployment

PaLoNex HQ uses Vercel's Next.js preset, Node.js 24 and the standard
`npm run build`. Production releases require explicit approval and use
GitHub `main`. Rehearse on disposable local PostgreSQL with synthetic
fixtures and mocked Resend. See the [coordinated release review](RELEASE_READINESS.md)
and [security checklist](PRODUCTION_SECURITY_CHECKLIST.md).

## Database and access

Use the pinned Neon pooled endpoint for the restricted Vercel runtime role.
Use direct operator and maintenance connections for their separate tasks.
Verify the branch, role, certificate and `sslmode=verify-full`. Check the
canonical `APP_ORIGIN=https://palonexsolutions.in` and runtime settings with
`npm run deploy:check` under the Production configuration. Keep deployment
metadata and direct operator credentials out of the runtime environment.

Confirm a tested, approved recovery point before applying migrations. Run
`npm run db:migrate -- dry-run` against a restored disposable fixture.
For the separately authorized real release, load the direct
`DATABASE_URL_UNPOOLED` with protected tooling and execute the following.

```sh
npm run db:migrate
npm run db:status
psql "$DATABASE_URL_UNPOOLED" -v ON_ERROR_STOP=1 -f db/ops/grants.sql
psql "$DATABASE_URL_UNPOOLED" -v ON_ERROR_STOP=1 -f db/ops/verify-grants.sql
```

Migrations must reach 010 for this release, with an empty pending list.
Provision approved staff through the existing CLI. Public account management
requires `account-role <staff-email> manager`. No existing staff receive
that role automatically. See [Admin setup](ADMIN_SETUP.md).

## Application, mail and recovery

Verify the intended Production commit and Vercel deployment after an
approved push to main. Confirm DNS, HTTPS, runtime readiness, private
headers and access boundaries. Use the [operations runbook](PRODUCTION_OPERATIONS_RUNBOOK.md)
for monitoring and recovery. Vercel Cron remains unused. The identity request
lifecycle attempts mail after the queue commit when enabled. GitHub Actions
retries due identity jobs through the protected worker route. The enquiry
worker and retention remain operator-invoked. Keep private document uploads
and downloads disabled.
