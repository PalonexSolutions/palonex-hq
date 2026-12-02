# Milestone 9 release evidence

Verification date **3 December 2026 (IST)**. The reviewed application SHA is
`eb2b7daffaa3ffadc87b73d0aebadd3674737370`. The only deliverables modify
release documentation. All executable checks used synthetic local fixtures.

## Repository evidence

**VERIFIED** — `git status --short --branch`, `git rev-parse HEAD origin/main`,
`git log -10 --oneline`, `git rev-list --left-right --count origin/main...HEAD`
and `git ls-remote origin refs/heads/main`. The checked-out branch was clean
before review, and GitHub and the local remote-tracking ref both identified
`f46e577acf45b63cde21254ccf617bd4ffe99ae2`. The comparison returned
`0 8`. The eight unpublished application commits are:

| Milestone | Commit | Scope |
|---|---|---|
| 1 | `ea92a86` | Company and PaLoLabs |
| 2 | `c8e9688` | Insights |
| 3 | `9c2b3d7` | Operations and enquiry CRM |
| 4 | `41b0b31` | Product management |
| 5 | `9ee4cd3` | InternHub |
| 6 | `574ac7e` | Connect |
| 7 | `00f8376` | Shared core services |
| 8 | `eb2b7da` | Security, reliability and recovery |

## Migration and recovery evidence

| Reviewed source | Dependency and preservation evidence |
|---|---|
| [004_insights.sql](db/migrations/004_insights.sql) | Adds nullable publishing role to existing staff, new articles/categories/audit, indexes, public view and category seeds. Existing staff gain no role |
| [005_operations.sql](db/migrations/005_operations.sql) | Extends the existing enquiry and audit constraints while retaining legacy enum values and audit event shapes. Adds default `NORMAL`, nullable assignment and follow-ups. Existing row counts, constraint validity, and lock duration on realistic data still need checking in an approved restore |
| [006_products.sql](db/migrations/006_products.sql) | Adds nullable product role, product/catalog views and audit, and inserts built-in catalog seeds into newly created tables. Confirm public seed content and dates before release |
| [007_internhub.sql](db/migrations/007_internhub.sql) | References identity users and staff, adds public opportunity view and scoped applications, interviews, audit and document references. Active application/interview uniqueness is enforced by partial indexes |
| [008_connect.sql](db/migrations/008_connect.sql) | References identity users and staff, adds organization and proposal state, notes, meetings and audit. Submitted and published query boundaries are enforced in service queries and public view |
| [009_core_services.sql](db/migrations/009_core_services.sql) | Adds staff audit, account-owned inbox/preferences and private document metadata. Account deletion may be restricted by metadata references |
| [010_account_management.sql](db/migrations/010_account_management.sql) | Depends on 009's staff-access audit constraint; adds `account_role` nullable with no default or backfill and expands accepted audit modules. Local information schema returned `YES` for nullable and true for absent default |
| [db/migrate.ts](db/migrate.ts), [database.ts](lib/server/database.ts) | Ledger is an ordered SHA-256 prefix of the contiguous migration filenames. Apply holds an advisory lock and runs DDL and ledger writes in one transaction. The five-second lock timeout and 60-second statement timeout are distinct. Repeat safety comes from the ledger. Executing the raw migration files twice is unsupported. Status uses exit 1 for pending migrations |

**VERIFIED** — Docker `postgres:17` reported 17.12. The loopback-only
container loaded 001–003 with a SHA-256 ledger and synthetic enquiry and audit
records. `pg_dump -Fc`, `sha256sum -c` and `pg_restore --exit-on-error`
restored a 45,061-byte dump to another local database in **172 ms**. This
measures the restore command through completion, excluding dump time,
application startup, network transfer and any provider operation.

- `npm run db:status` listed 004–010 and exited 1 before apply.
- `npm run db:migrate -- dry-run` listed all seven pending files, rolled back,
  and left all three ledger rows and checksums unchanged.
- `npm run db:migrate -- apply` applied those files in order and retained the
  first three ledger entries. A query joining the synthetic enquiry and audit
  rows confirmed the expected existing record and new default and null column.
- Repeat apply returned an empty applied list; ledger equality and final
  status (10 applied, 0 pending) were checked. The production build served
  the database readiness endpoint under the restricted local runtime role.

The first rehearsal reached 10 ledger rows but its fixture assertion used
`normal` instead of the SQL-defined `NORMAL`. The reported measurements
and results are from the corrected fresh rehearsal.

**OWNER ACTION REQUIRED** — The repository documents Neon and separate pooled
runtime/direct operator paths. It records planning targets of RPO ≤1 hour
and RTO ≤4 hours. The actual project, branch, database, endpoint matching,
plan, PITR coverage, backup schedule and retention, restore entitlement,
authorized recovery point, and restoration to an isolated hosted branch
are unknown. The owner must follow the recovery checklist and retain sanitized
Console and restoration evidence. A synthetic local restore supplies no
evidence of successful Production recovery. See
[deployment configuration](lib/server/deployment.ts),
[production runbook](PRODUCTION_OPERATIONS_RUNBOOK.md) and
[release decision](RELEASE_READINESS.md).

## Effective grants and staff

**VERIFIED** — Applied [grants.sql](db/ops/grants.sql) twice and ran
[verify-grants.sql](db/ops/verify-grants.sql) successfully on the restored
database. A transaction that granted `UPDATE(action)` on `enquiry_audit`
made verification fail, then rolled back on session exit. A clean verification
passed again. Effective catalog checks for both login roles returned false
for database CREATE, public schema CREATE and private schema CREATE.
Both inherited TEMP through the database default ACL. The grant script
adds no ownership, persistent DDL permissions, role-management privileges,
or direct audit mutation permissions to those two roles.

| Runtime scope | Required privileges from grants.sql |
|---|---|
| Schema and staff | Private schema USAGE; SELECT on staff membership and credential relations; bounded session insert/delete and throttle changes |
| Identity | Read/insert accounts; column-limited user and password updates; read/insert/delete session and verification rows; read roles; update throttles and mail queue; append audit |
| CRM | Read/insert enquiries and follow-ups; named lifecycle updates; append notes and audit; read/write rate and notification queues |
| Insights and Products | Read filtered public views; write managed content and categories; read approved product destinations; append audit |
| InternHub | Read public view and case data; update profiles, listings and named case/interview columns; append audit; application insert excludes document references |
| Connect | Read public view; write organization/listings and named submitted-case and meeting fields; append notes, updates and audit |
| Shared core | Preferences read/insert/update; inbox select/insert and UPDATE only on `read_at`; no private document, staff-access-audit or ledger privileges |
| Maintenance | Delete only eligible rows through separate operator pruning workflow, with read grants on timestamp predicates. Enquiry deletion cascades into linked history even though the role has no direct audit DELETE grant |

The verifier checks its declared invariants. It does not prove a fully
minimal ACL, enumerate all function/default ACLs, or reject all grants through
PUBLIC. The shared runtime SQL login has table-level visibility needed for
the application; end-user isolation is enforced by the app. Owner review
should compare effective table, column, sequence, database and schema ACLs,
PUBLIC, default ACLs, role attributes and memberships, external schemas,
and ownership. Resolve discrepancies by approved targeted changes, since
rerunning the grant script will not remove historical broad ACLs.

**VERIFIED (source)** — The role matrix follows
[staff-capabilities.ts](lib/server/staff-capabilities.ts),
[Accounts API](app/api/admin/accounts/route.ts),
[operations-access.ts](lib/server/operations-access.ts),
[insights.ts](lib/server/insights.ts), [products.ts](lib/server/products.ts),
[internhub.ts](lib/server/internhub.ts) and [connect.ts](lib/server/connect.ts).
[db/admin.ts](db/admin.ts) uses the operator database connection, accepts
`none` to revoke a module role, and delegates to an audited transaction.
No operational account or role was provisioned. Automated tests use
temporary synthetic identities only. **OWNER ACTION REQUIRED** — Review
and approve the actual staff roster and provision approved minimum roles.

## Operational evidence and remaining actions

| Scope | Status | Evidence and remaining work |
|---|---|---|
| Identity delivery | VERIFIED | [Queue service](lib/server/identity-mail.ts), [internal route](app/api/internal/identity-mail/route.ts) and [GitHub workflow](.github/workflows/identity-mail-retry.yml) implement encrypted queued payloads, lease-based immediate/scheduled delivery, expiry, retry, a stable provider idempotency key, bearer authentication, a pause gate, five-minute GitHub schedule and manual dispatch. Workflow shell body passed `bash -n`; browser checks exercised anonymous/invalid denial and paused responses |
| Hosted identity delivery | OWNER ACTION REQUIRED | Verify the approved mail policy, secret alignment, Resend sender and existing Actions run history without revealing credentials. Observe existing queue age, failures and provider outcomes. No dispatch, live request or message was used as evidence |
| Inbox | VERIFIED | [Service](lib/server/platform-notifications.ts) and [API](app/api/account/notifications/route.ts) scope reads and changes to the authenticated owner. Integration exercises owner isolation and scoped updates. Inbox activity is distinct from external delivery |
| Readiness and tracing | VERIFIED | [Health route](app/api/health/database/route.ts) verifies existence/select access for selected relations and existence of `account_role`. [Response helper](lib/server/http.ts) supplies correlation IDs. The browser suite asserted restricted local runtime readiness, private response headers and ID format. A health 200 is a connectivity/schema signal covering selected reads |
| Monitoring and incident response | OWNER ACTION REQUIRED | Confirm owners, thresholds and destinations for 5xx/429, DB connections, queue age and dead jobs, private-route denials, and unexpected privilege changes. Use sanitized correlation IDs. Assign incident and rollback owners. Validate revocation and session invalidation under approved procedure. See [runbook](PRODUCTION_OPERATIONS_RUNBOOK.md) and [staff CLI](db/admin.ts) |
| Document transfer | BLOCKED | [Server abstraction](lib/server/private-storage.ts), [grant script](db/ops/grants.sql) and [activation checklist](ADMIN_SETUP.md#private-storage-activation) show documented size/format/integrity checks, unavailable transfer routes and absent regular runtime grants. Keep disabled until private provider/quarantine, scanning, lifecycle and isolated recovery are approved |
| Recruitment and Connect retention | OWNER ACTION REQUIRED | [Recovery and privacy](RELEASE_READINESS.md#recovery-and-privacy) records role and ownership scopes and existing enquiry retention. Approve separate candidate/application, proposal, audit and document retention and legal holds. Verify data-request identity, scope linked data and backups, and require operator approval before any removal. [Pruning CLI](db/prune.ts) covers its existing enquiry/session/rate/link scopes |

## Automated checks and accessibility

| Command | Result |
|---|---|
| `npm run lint`, `npm run typecheck`, `NEXT_TELEMETRY_DISABLED=1 npm run build` | Passed |
| `npm run test:unit` | 30 passed |
| `npm run test:integration` | 19 passed, 0 skipped; loopback PostgreSQL |
| `npm test -- --workers=2` | 92 passed, 0 skipped; Chromium desktop and mobile |
| `npm run test:registration-endpoint` | 3 passed; dedicated local PostgreSQL and mocked Resend |
| `git diff --check` | Passed |

**VERIFIED** — A second loopback server running the production build was
checked programmatically with Playwright Chromium. For each of Home, Contact,
Connect opportunities, InternHub opportunities and staff login, it checked
one visible primary heading, first Tab reaching the skip link, Enter moving
focus to main, and no horizontal overflow at 1440, 768 and 390 px in both
themes. Staff email/password labels were verified. All 30 route/width/theme
combinations passed. The browser suite also exercised keyboard navigation on
the homepage and tablet product action layout.

**OWNER ACTION REQUIRED** — Manual screen-reader/assistive-technology use,
WCAG contrast measurements in both themes, dynamic form-error/status
announcements, touch targets on physical devices, and keyboard focus order and
recovery across the complete signed-in workflows remain open. Label presence
and keyboard smoke evidence cover only the named flows.

The smoke run measured 20 sequential warm HTTP responses per route after
three warmups, including the response body, while separate tests ran on
the same local machine. Production performance remains unmeasured.

| Local route | p50 | p95 |
|---|---:|---:|
| Home | 21.3 ms | 35.8 ms |
| Products | 20.7 ms | 39.2 ms |
| Connect opportunities | 9.5 ms | 21.4 ms |
| InternHub opportunities | 14.2 ms | 21.1 ms |
| Database readiness | 5.1 ms | 8.1 ms |

No Production environment variables, databases, settings, secrets, roles or
integrations were accessed or changed. No mail or document was sent through
a live service. No release write, push, merge, deployment or Preview occurred.
