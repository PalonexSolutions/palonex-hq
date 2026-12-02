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
