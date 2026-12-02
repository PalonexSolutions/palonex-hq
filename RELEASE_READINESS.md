# Coordinated Production release review

## Architecture audit

Reviewed the App Router page, layout and API inventory. Public Better Auth
accounts supply verified candidate and applicant identities. Staff has a
separate secret, cookie prefix, session table and enabled-staff check. Public
sessions expire after seven days and staff sessions after eight hours. Session
caching is disabled in both configurations. Suspension, reset and logout revoke
the relevant sessions. Authorization is checked again on each protected call.

Operations scopes agent records by assignment. Insights restricts writers to
their own drafts. Product editors can edit private entries. InternHub and
Connect bind applicant reads and mutations to the account's ID, and allow
cross-applicant review only through explicit module roles. Confirm field-level
disclosure using candidate and applicant case tests. Public discovery queries
use publication and availability predicates. Private responses disable caching;
search terms with personal details travel in POST bodies. Mutations use
bounded JSON, Zod and origin checks. Identity and public intake writes have
PostgreSQL-backed quotas. Existing permission and activity histories remain
domain-scoped.

| Severity | Finding | Treatment |
|---|---|---|
| Critical | ESLint depended on vulnerable Windows-only cross-spawn 7.0.6 (GHSA-ghv9-86vm-4v8m) | Lockfile updated to 7.1.2; final dependency audit reports zero known advisories |
| High | Any enabled staff session could view and suspend public accounts | Page and API now require an explicit Accounts manager role; no automatic grants |
| High | No evidence of the live Neon recovery window or successful hosted restore | Release gate; local logical restore rehearsed using synthetic data |
| Medium | Batch verification retry could include already-verified accounts | Eligibility checked during claiming and again before provider handoff |
| Medium | Applying the grant script alone did not verify effective privileges | Operator verification now checks ownership, role attributes, memberships and protected-table privileges |
| Medium | Storage activation lacks a verified provider, scanner and deletion process | Transfers remain disabled |
| Medium | Current CSP has no script source allowlist or nonce requirement | Inline event handlers are now blocked; stage a separate observed nonce policy before enforcement |
| Medium | Connect and recruitment retention decisions are still pending | Confirm approved lifecycle and request handling before collecting real records |
| Low | Some lists use bounded offset paging or substring search | Monitor query plans and pool wait at actual volume before changing indexes |
| Informational | Shared runtime SQL role executes app-layer authorizations | Credential compromise is a broad exposure; scope database access and rotate credentials as needed |

### Capability matrix

| Module | Roles and scope |
|---|---|
| Accounts | Explicit manager lists, suspends and reactivates public accounts |
| Operations | Agent works assigned enquiries; manager handles organization-wide assignments, reports and export |
| Insights | Writer works owned drafts; editor publishes; administrator manages categories |
| Products | Editor works private entries; publisher manages lifecycle and published entries; operator approves destinations |
| InternHub | Candidate accesses own records; reviewer can review; manager also decides, assigns and schedules |
| Connect | Applicant accesses own requests; viewer reads submitted proposals; reviewer handles review; manager decides, schedules and exports |
| Shared core | Verified public account owns inbox and preferences; storage remains disabled |

## Release gates and sequence

1. Obtain approval for the exact Git SHA and verify a fast-forward against
   remote main. A push to main can trigger Vercel Production, so complete the
   database gates first. Use a disposable local PostgreSQL fixture for rehearsal.
2. Confirm the actual Neon plan, branch recovery window and restore rights.
   Record an approved recovery point and a known-good Vercel deployment ID.
   Verify backup integrity and demonstrate a restore to a separate target.
3. On a restored disposable copy, run `npm run db:migrate -- dry-run`.
   Expect a rollback and unchanged migration ledger. Apply for real on that
   copy, rerun apply to verify no pending work, then run status.
4. At the separately approved release window, with the direct schema-owner
   connection, apply pending migrations in order: 004 Insights, 005
   Operations, 006 Products, 007 InternHub, 008 Connect, 009 Core Services,
   and 010 Accounts management. Do not edit applied migrations. The runner
   verifies checksums under an advisory lock and rolls back an unsuccessful
   apply. Its short lock wait protects against indefinite DDL contention.
5. Reapply `db/ops/grants.sql` and execute `db/ops/verify-grants.sql` with
   `psql -v ON_ERROR_STOP=1` as the operator. Resolve effective grant drift
   before release. A passing check does not cover every possible cluster
   privilege; review the provider's role inventory and external access.
6. Provision named staff through the existing CLI. For Accounts, use
   `npm run admin:staff -- account-role <staff-email> manager`. Revoke with
   `none`. Migration 010 grants nobody access. Keep document transfers off.
   Confirm the mail gate, matching worker secret, Resend sender and scheduled
   retry visibility. No live mail test is needed for this rehearsal.
7. After explicit publication approval, release the exact SHA to main.
   Verify the Vercel Production SHA independently. Check canonical URL,
   HTTPS, public pages, database readiness, private response headers, and
   expected denials. Check public and staff session behavior using approved
   test accounts. Observe scheduled retry results without manually dispatching
   a live worker. Monitor 5xx, instance/connection saturation, queue age and
   link expiry using aggregate data and sanitized request or job IDs.
8. For app regression, restore the last known-good Vercel deployment and
   leave additive schema and history intact. Restore database data only
   for a confirmed data incident and only after rehearsing recovery on a
   separate target. A database restore can discard writes after its recovery
   point. Retain evidence and coordinate catch-up and verification. See the
   incident steps in [Production operations](PRODUCTION_OPERATIONS_RUNBOOK.md).

## Recovery and privacy

Neon is the intended Production PostgreSQL provider. The actual recovery
window, configured backups, and point-in-time restore rights remain
unverified here. Target **RPO ≤1 hour** and **RTO ≤4 hours**. These are planning
targets. Confirm whether the provider's recovery frequency meets them, use an
approved encrypted logical export before major changes, and track the backup
timestamp, digest, restoration time, owner and expiry. Repeat a restore drill
before major schema releases and quarterly if approved. Keep credentials and
dumps in protected storage. Never use customer records in developer fixtures.

| Records | Purpose and access | Lifecycle |
|---|---|---|
| Accounts and sessions | Auth and security; user and explicitly authorized staff | Expiry, invalidation and approved account removal. Coordinate dependencies and avoid reactivating old sessions after a restore |
| Candidate profiles, applications and interviews | Recruitment; candidate-owned application updates and authorized reviewers | Withdrawal preserves history. Approve retention by recruitment outcome and legal holds before collecting real applications |
| Connect proposals and organization snapshots | Collaboration; owner and authorized Connect staff | Withdrawal preserves history. Approve distinct retention and verified request handling |
| Contact enquiries and private notes | Enquiry processing; assigned agents and managers | Existing 365-day policy governs eligible enquiries, with private child records removed by cascade |
| Audit and in-app activity | Accountability and workflow updates | Keep audit append-only during ordinary operation. Approve legal-hold, retention and access rules per domain |
| Private documents | Future owner-scoped business documents | Disabled. Verify private provider, dedicated grants, quarantine/scanning, quotas, integrity, deletion and audited downloads before activation |

Verify the requester's identity through the existing data-request process,
identify linked records, review legal holds, and scope removals before an
operator executes an approved action. Do not purge recruitment or Connect data
automatically without an approved policy. See [Admin setup](ADMIN_SETUP.md)
for the file-activation checklist and [Privacy](/privacy) for the website notice.

## Local validation baseline

A synthetic PostgreSQL 17 fixture at schema 003 was dumped, its SHA-256
verified, and restored into a separate local database in 336 ms. The
dry-run preserved its three ledger entries. Applying 004–010 preserved
the fixture records, and repeating apply reported no pending migrations.
Role provisioning and revocation were audited. The grant verifier rejected
an intentionally widened audit column grant inside a rolled-back transaction.

Local production-build HTTP timings use 20 sequential requests per route
after three warmups, including reading the response body. These measurements
exclude Vercel cold starts, real workloads, provider network latency and
concurrent user traffic.

| Route | p50 | p95 |
|---|---:|---:|
| Home | 11.4 ms | 20.4 ms |
| Products | 7.7 ms | 12.8 ms |
| Connect opportunities | 5.6 ms | 10.4 ms |
| InternHub opportunities | 5.5 ms | 6.6 ms |
| Database readiness | 2.8 ms | 6.4 ms |

Chromium passed 30 keyboard and layout smoke checks across Home, Contact,
Connect opportunities, InternHub opportunities and staff login at 1440,
768 and 390 pixels in both themes. The checks cover the visible primary
heading, skip-link focus, horizontal overflow and staff form labels. Manual
assistive-technology, contrast and announcement verification remains open.

## Milestone 9 release decision

**BLOCKED** for scheduling. The release candidate and the disposable upgrade
are independently verifiable. The actual Production branch, recovery window,
restorability, effective grants, staff assignments and hosted delivery require
owner evidence. The measurements above are from Milestone 8. See
[Milestone 9 evidence](RELEASE_EVIDENCE.md) for the current rehearsal.

| Gate | Status | Acceptance evidence |
|---|---|---|
| Candidate lineage | VERIFIED | Read-only comparison of eight milestone commits against GitHub main |
| Local upgrade and recovery | VERIFIED | Synthetic PostgreSQL 17 dump restored to a different database; dry-run, apply and repeat apply checked against the ledger |
| Production branch and recovery | OWNER ACTION REQUIRED | Console-confirmed project, branch, database and recovery window, plus an evidenced isolated restore |
| Production grants and staff access | OWNER ACTION REQUIRED | Effective ACL and ownership review, grant checks and an approved named-staff matrix |
| Canonical runtime and hosted mail | OWNER ACTION REQUIRED | Owner confirms Vercel Production target, paused testing, approved worker policy and recent existing Actions and provider telemetry |
| Document transfers | BLOCKED | No deployed transfer routes, dedicated runtime grants or verified malware scanning. Keep disabled for this release |
| Retention and monitoring | OWNER ACTION REQUIRED | Named operational owners, escalation path, approved privacy handling and alert review |

### Owner recovery checklist

1. In the Neon Console, record the Production project, branch ID, database
   name, PostgreSQL version and direct/pooled endpoint correspondence. Verify
   deployment metadata through the owner console without copying credentials.
2. Confirm plan, actual restore window, earliest recoverable time, backup
   frequency and retention, restore permissions and available capacity. Record
   the approved pre-release recovery point in UTC, using the transaction or
   wall-clock reference supported by the provider.
3. With explicit owner approval, restore into an isolated destination with a
   separate connection and access boundary. Restrict operator access and set
   deletion and retention ownership. Exclude schedulers, live provider keys,
   and outbound integrations. Do not connect the deployed Production app.
4. Record backup integrity evidence, restore start and finish, and time to
   application readiness separately. Compare counts and representative
   integrity checks for accounts, sessions, enquiries, audit, and migration
   ledger without exporting identifiable data. Verify restricted runtime
   connectivity, canonical test origin, private headers, safe read-only
   application requests and effective grants against the isolated restore.
   Record actual RPO and RTO evidence against the planning targets above.
5. Have the owner approve the recovery point and authorize either an app
   rollback, forward repair, or database recovery. Sign off on any data-loss
   window and reconciliation plan before switching connections.

### Staff provisioning and revocation

Every row is an explicit assignment to an already enabled staff account.
The role columns start NULL. No general staff role inherits another module;
migration 010 contains no backfill. The capability registry and the service
queries jointly define permissions. A public candidate or applicant has an
independent public session and owns only their own records.

| Module and CLI command | Role | Allowed and visible | Denied |
|---|---|---|---|
| Accounts, `account-role` | manager | List public accounts, suspend and reactivate; suspension revokes sessions | Staff provisioning, other modules |
| Operations, `operations-role` | agent | Assigned enquiries, notes and permitted workflow changes | Unassigned or other agents' records, assignment management, reports/export |
| Operations | manager | All enquiries, assignments, follow-ups, reporting and aggregate CSV | Staff role changes and unrelated modules |
| Insights, `publishing-role` | writer | Own articles, draft edits and submission for review | Others' articles, publication, featuring, category management |
| Insights | editor | Editorial access across articles; review, schedule, publish and archive under transition constraints | Category management |
| Insights | administrator | Editorial actions and category management | Staff role changes and unrelated modules |
| Products, `product-role` | editor | Create and work with unpublished entries | Editing published entries, publishing, changing feature/order controls, approving destinations |
| Products | publisher | Published and private catalog, lifecycle, categories and presentation controls; use approved destinations | Approving destinations through the app; a database operator uses the separate CLI approval command |
| InternHub, `recruitment-role` | reviewer | Recruitment review and permitted transitions on staff-visible applications | Decisions, assignments, interview scheduling, opportunity management, reporting; transfers disabled |
| InternHub | manager | Recruitment review, decisions, assignments, interview and opportunity management, reporting | Transfers disabled; no access to other modules by inheritance |
| Connect, `connect-role` | viewer | Submitted proposals in staff views | Private drafts, editing, assignments, decisions, meetings and export |
| Connect | reviewer | Submitted proposals, permitted updates and review actions | Private drafts, manager-only decisions, assignments, meetings, listings and export |
| Connect | manager | Submitted proposals, decisions, assignments, meetings, listings and reports/exports | Private drafts and document transfer; no access to other modules by inheritance |

The owner establishes the named roster, approves the minimum role per module,
and uses `npm run admin:staff -- <command> <staff-email> <role>` from approved
operator tooling. Use `none` for that module to revoke it. The CLI audits role
changes and the app rechecks them on each protected request. For complete
offboarding use `npm run admin:staff -- disable <staff-email>`, which disables
staff and revokes sessions. Confirm expected denial with authorized accounts
after release. No operational staff roles were assigned for this review.
See [Admin setup](ADMIN_SETUP.md) and [the capability registry](lib/server/staff-capabilities.ts).

### Execution and recovery decision

- Before the release window, freeze the exact SHA, verify remote ancestry,
  approve the recovery point and prove isolated restoration and upgrade.
  Review runtime/maintenance roles and effective ACLs. The grant script
  adds privileges and cannot reconcile historical table-level drift by itself.
- At the approved window, run Production ledger status using the direct owner
  connection. An exit code of 1 with an explicit pending list is expected
  before apply. A checksum mismatch, unexpected pending set or wrong target
  stops the release. Run apply once, in order 004 through 010, then status.
  Verify the grant script, effective privileges and named staff provisioning
  before publishing the application SHA. A dry-run takes real locks, so use
  the isolated restore for rehearsal.
- On migration failure, preserve sanitized evidence, confirm the ledger and
  database state, and correct the blocker before retrying. Never edit an
  applied migration. After a committed migration, prefer auditable forward
  repair for schema or data problems. For an app-only regression, verify old
  deployment compatibility and revert the app while retaining the schema.
- For data loss or corruption, stop affected writes with owner approval,
  measure the loss window, restore to an isolated target, verify integrity,
  and make an explicit cutover or forward-repair decision. Inventory restored
  sessions and queued mail before reconnecting. PostgreSQL restore does not
  reverse external mail or other provider effects.

### Production smoke tests and go/no-go

After explicit delivery approval, confirm the independently reported hosted
SHA, canonical HTTPS, public navigation and product/opportunity visibility,
and `/api/health/database` returning 200 with a correlation ID. Verify private
no-store responses, anonymous API denials, intended staff boundaries, and
owner-scoped inbox state with approved identities. Check logs, 5xx and 429
rates, database/pool saturation, queue age, and existing Actions and Resend
outcomes. Do not dispatch an email worker or submit a real enquiry as part of
these checks.

Go requires every mandatory owner gate above to have recorded evidence,
acceptable restore times, verified runtime ACLs and staff denials, a named
incident lead, and approval for the exact release SHA. Stop on target mismatch,
uncertain recovery, migration drift, unexpected grants, elevated errors or a
failed smoke test. Storage remains disabled. Keep recruitment and Connect
intake subject to approved retention and data-request handling.
