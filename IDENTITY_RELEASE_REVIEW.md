# Identity and Account Control Center release review

## Security boundaries and route matrix

Public and staff Better Auth instances use independent secrets, cookies and
database tables. The public guard requires an active, verified account without
a pending reset requirement. The staff guard requires a live staff session
and enabled membership. Sensitive staff writes reread the exact session and
capability inside the mutation and require freshness within five minutes.
Browser writes require the canonical Origin and reject cross-site fetch
metadata. Structured body readers cap bytes and reject unknown fields.

| Surface | Membership and capability | Additional checks and outcome |
|---|---|---|
| Accounts directory, detail and API list | Enabled staff with Accounts `read` | List API uses account lookup limits. Only lifecycle staff can find masked soft-deleted accounts. |
| Security status and audit | `security_read`, `audit_read` respectively | Origin and valid account ID on API requests. |
| Revoke sessions and require reset | `revoke_sessions`, `require_password_reset` respectively | Fresh re-authentication, fixed reason, public account row lock, atomic audit. |
| Email status and email audit | `email_read` | Safe account-scoped results. |
| Queue reset, resend verification, manual verification | `send_password_reset`, `resend_verification`, `verify_email` respectively | Active account, fresh re-authentication, per-action limits, reason and atomic queue or status change. Manual verification requires independent proof of mailbox control. |
| Lifecycle and retention reads | `read_lifecycle`, `retention_read` respectively | Scoped history and retention blockers. |
| Suspend, reactivate, soft delete, authorize recovery | `suspend`, `reactivate`, `soft_delete`, `recover` respectively | Expected lifecycle version, fresh re-authentication, reason, rate limit and atomic audit. Recovery additionally requires a verified mailbox. |
| Activity, event detail, mail state | `activity_read`, `activity_detail`, `operations_read` respectively | Independent staff permissions, account-bound event keys and signed cursors, rate limits and allowlisted projections. |
| Staff session and re-authentication | Independent staff authentication and enabled membership | Rate-limited login and password confirmation. Replacement sessions start without freshness. |
| Public register, login, resend and forgot | Public entry points with canonical origin and database-backed limits | Normalized email, validated credentials and generic recovery responses. Login issues a new session only for an active verified account without a pending reset. |
| Public verify, reset and suspended-account recovery | Purpose-bound link proof with hashed lookup and limits | Lock account, check state, expiry and generation. Recovery also requires current password and current approval version. |
| Profile, password, logout and email change | Verified public session scoped to the account | Profile rechecks live session and access inside the account lock. Email change requires the current password and confirmation on the originating account. |
| InternHub, Connect and inbox | Public owner or separately scoped staff capability | Public eligibility uses the shared guard. Staff actions check the relevant product role. Already admitted product work can complete across lifecycle transitions. |
| Public liveness and readiness | Liveness is public. Database readiness requires the operator bearer. | Readiness reports a generic result and works while mail is paused. SQL ledger and privilege diagnostics remain operator-only. |
| Identity and enquiry workers | Operator bearer, explicit mail enablement, provider configuration | Lease claims, recipient binding, idempotency and bounded retries. Provider acceptance is distinct from inbox delivery. |

Accounts roles remain operator-assigned. Existing managers keep directory
management access. Security, email and lifecycle roles own their respective
writes. Activity viewer and operator roles provide read-only access, with the
operator role adding event detail and mail state. Other staff modules retain
their roles and do not inherit Accounts privileges. Anonymous and public
sessions receive no staff privileges, and disabled or expired staff sessions
fail the guard.

## Data, grants, audit and migration

- `palonex_runtime` can read required relations, insert account and audit data,
  update scoped public account fields, revoke sessions and handle queues.
  Staff role assignments, schema creation, schema ownership, private storage metadata, and
  audit mutation are outside its permissions. The shared application role
  still has the credential reads Better Auth requires.
- `palonex_maintenance` reads selected expiry columns and deletes approved
  short-lived artifacts. Migration, grants, staff assignment and any future
  purge require distinct owner-controlled procedures. Both runtime and
  maintenance lack account DELETE and TRUNCATE privileges.
- The canonical account audit retains server-derived account IDs, time, action,
  outcome, correlation ID and allowlisted reasons or counts. It records
  committed security, email, lifecycle and recovery events. Slice 6 adds
  successful public session issuance, actual profile changes and successful
  self-service verification in the same transactions as the actions. It
  stores no passwords, session IDs, email addresses, request bodies or link
  material. Failed anonymous attempts stay in bounded operational logging
  without account-attributed audit rows. Logout and routine reads generate no
  durable entries. Monitor audit growth before approving archival policy.
- The legacy lifecycle audit retains its original IDs, actor attribution and
  timestamps. Migration 015 removes the cascading public-account foreign
  key. Transition writers still lock the source account before appending.
  Historical audit targets may outlive their account. The timeline remains
  account-scoped, deduplicates known mirror rows, labels missing historical
  fields, and requires a refresh for late-arriving events.
- Migration 015 extends the canonical action check, indexes verification
  ownership, and adds an approver version and a narrow trigger on staff
  role and enabled-state changes. Old recovery challenges lack a version
  and need an authorized reissue. Rotation of staff permission or membership
  invalidates earlier approvals even when permission is restored. The worker cancels obsolete recovery jobs before provider submission. No existing
  audit rows are rewritten. DDL takes table locks and index creation scans
  the verification table. Schedule a maintenance window. Existing account
  purge restrictions remain. Reinstating the old FK would require checking
  for orphan references, and the older action constraint cannot be restored
  once new events exist without a separate data-preservation plan.
- InternHub and Connect retain their independently scoped product records.
  The existing prune job covers expiring session, token, queue and rate-window
  data and approved enquiry retention. Soft-deleted accounts retain their
  reserved address. Product records, private documents and audit retention
  require owner policy review before any future purge.

## Production environment inventory

All values require operator verification. Keep credentials out of terminals,
screenshots, egress traces, application logs and release evidence.

| Variable | Purpose | Runtime | Build | Secret | Validation |
|---|---|---|---|---|---|
| `APP_ORIGIN` | Better Auth and canonical browser origin | Required | No | No | Exact HTTPS apex for Production, without trailing path or slash |
| `DATABASE_URL` | Restricted pooled runtime connection | Required | No | Yes | Neon pooler, runtime role, TLS verify-full, pinned host |
| `NEON_RUNTIME_HOST` | Pooled branch pin used by runtime and direct operator preflight | Required hosted | No | No | Exact host from approved Production branch |
| `DATABASE_POOL_MAX` | Connection pool limit | Optional | No | No | Hosted integer 1–5, default 2 |
| `BETTER_AUTH_SECRET` | Staff session signing | Required | No | Yes | At least 32 characters, independent from other secrets |
| `PUBLIC_AUTH_SECRET` | Public sessions, mail encryption, lookup and cursor protection | Required | No | Yes | At least 32 characters, independent |
| `ENQUIRY_SIGNING_SECRET` | Enquiry form and rate-limit signing | Required | No | Yes | At least 32 characters, independent |
| `CRON_SECRET` | Worker and authenticated readiness bearer | Required for operator probes and workers | No | Yes | At least 32 characters, independent. Match approved GitHub Actions secret only if retry is enabled. |
| `MAIL_WORKERS_ENABLED` | Enables automatic and authenticated worker delivery | Explicit release setting | No | No | Only literal `true` enables sending. Confirm approved state and queued backlog. |
| `RESEND_API_KEY` | Resend provider credential | Worker only | No | Yes | Required when enabled. Verify permission and authorized sender. |
| `IDENTITY_EMAIL_FROM` | Identity sender | Worker only | No | No | Verify address and domain in Resend. |
| `ENQUIRY_EMAIL_FROM`, `ENQUIRY_EMAIL_TO` | Enquiry sender and recipient | Worker only | No | No | Verify sender and approved recipient. |
| `DATABASE_URL_UNPOOLED` | Direct Neon connection for approved operator commands | Operator only | No | Yes | TLS verify-full and direct host matching the pooler pin. Keep out of Vercel runtime. |
| `ENQUIRY_RETENTION_DAYS` | Operator enquiry-pruning policy | Operator only | No | No | 30–3650 days, default 365 |
| `ENQUIRY_TRUSTED_IP_HEADER` | Optional non-Vercel proxy client IP header | Optional outside Vercel | No | No | Configure only when a trusted proxy overwrites it. Vercel uses its trusted forwarding header. |
| `NEON_PRODUCTION_HOST`, `PREVIEW_MAIL_TO` | Preview isolation and recipient restriction | Preview code only | No | No | No Preview environment is authorized. |
| `VERCEL`, `VERCEL_ENV` | Vercel environment metadata | Platform-managed | `VERCEL_ENV` sets Production HTTPS headers | No | Confirm Production context and public HTTPS response. |

There are no client-exposed environment secrets or database-dependent build
requirements. Node 24 is the repository runtime. Local test variables and
browser paths are fixture configuration.

## Findings and release decision

| ID | Severity and type | Evidence, impact and disposition |
|---|---|---|
| ID-01 | Medium, confirmed defect | Profile updates checked only active status after initial admission. This left a window for a revoked session to write. Fixed by locking and rechecking account and live session before the update. Queue and audit rollback regressions use restricted PostgreSQL. |
| ID-02 | Medium, confirmed authorization lifetime defect | Reinstating staff permissions could make an existing recovery approval usable again. Fixed by versioning the authorizing membership and checking it again after password verification. Pending pre-upgrade approvals require replacement. |
| ID-03 | Medium, operational retention risk | Legacy audit cascaded under an eventual owner purge. Migration 015 detaches the account reference without rewriting historical data. Runtime and maintenance remain unable to purge accounts or mutate audit entries. |
| ID-04 | Low, confirmed hardening gaps | Activity cursor lifetime, directory API throttling, and private recovery route headers were incomplete. Added bounded cursor lifetime, database-backed lookup limits, and private route headers. |
| ID-05 | Low, exposure minimization | Public readiness distinguished certain database failures. Public liveness is now application-only and readiness requires an operator bearer. Provider and database diagnostics remain elsewhere. |
| ID-06 | Informational, residual policy decisions | Shared application role, audit growth, future purge and legacy queue ambiguity require ongoing oversight. CSP restricts forms, frames, objects and inline handlers. The application still needs its current script behavior, so a nonce-based script CSP is deferred. |
| ID-07 | Medium, confirmed CI fixture defect | The existing CI workflow did not provision the restricted role required by activity tests and skipped restricted browser checks. Updated its disposable PostgreSQL setup and added the existing mocked built-endpoint suite. Remote CI remains unverified. |
| ID-08 | Release gate, unverified configuration | Production grants, backup availability, Preview suppression, Resend delivery and worker state require owner verification. See the coordinated runbook. |

Decision **READY WITH CONDITIONS** when the local validation gates pass. This
decision is for release review. Operational gates require explicit owner
verification and separate release approval.

## Local validation evidence

Validated on Node 24 and disposable PostgreSQL 17 in the Cloud Linux workspace.
The runtime-role browser and built-endpoint suites used synthetic accounts and
mocked Resend.

| Command | Result |
|---|---|
| `npm run lint`, `npm run typecheck`, `npm run build` | Passed |
| `npm run test:unit` | 30 passed |
| `npm run test:integration` | 21 passed |
| `npm run test:registration-endpoint` | 7 passed |
| `npm test -- --workers=2` | 102 passed, 51 desktop and 51 mobile on the clean fixture |
| `npm run db:migrate -- apply`, `npm run db:status`, repeat apply | Clean 001–015 and an upgrade from 014 passed. Existing legacy attribution and time survived. Status reported 15 applied and zero pending. Repeat applied nothing. |
| `psql -v ON_ERROR_STOP=1 < db/ops/grants.sql` and `psql -v ON_ERROR_STOP=1 < db/ops/verify-grants.sql` | Passed on the local owner connection. Restricted test calls also verified audit mutation and account purge denial. |
| `npm run db:prune -- --apply` | Restricted maintenance role pruned one expired synthetic verification row. |
| `npm run deploy:check` | Passed against synthetic Production-shaped configuration with mail paused. No Neon connection was opened. |
| Quality workflow YAML and embedded shell syntax | Passed locally. Hosted CI still requires separate evidence. |

An initial typecheck found an incorrect variable name in the new readiness
assertion. After correction the build, typecheck and full browser suite passed.
The clean built-endpoint run and expanded race regressions also passed.
Migrations 001–014 matched their starting Git blobs by SHA-256.
