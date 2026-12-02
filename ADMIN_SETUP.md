# PaLoNex HQ administration

Use `/admin` for the overview, `/admin/enquiries` for the work queue, and `/admin/notifications` for delivery monitoring.

## Authentication and access

Better Auth handles password hashing, credential verification and signed session cookies. PostgreSQL stores the session and authorized staff record. The server checks both on every protected page and API request. Sessions expire after eight hours without renewal. Logout deletes the database session. Disabling an administrator revokes all their sessions. Production cookies are Secure, HttpOnly and SameSite=Strict. Plain HTTP sign-in is allowed only on loopback for local development.

Provision staff from a trusted workstation or maintenance environment using the CLI. There is no public registration, hosted identity provider, browser database connection, public password reset or generic Better Auth endpoint. Keep passwords in a staff password manager and handle resets administratively. This release uses passwords as the only authentication factor.

All mutations and the private search API require the exact configured origin. Request bodies are JSON, size-limited and validated with Zod. The login endpoint applies PostgreSQL-backed quotas per account and network, plus a global quota. A deployment proxy must overwrite any configured trusted client-IP header. Private routes disable caching, indexing and referrer sharing. Search terms travel in POST bodies to avoid placing names or email addresses in URLs. Configure infrastructure logs to omit private request bodies and cookies.

Status updates and notes are stored atomically with an audit record. Audit changes have no application endpoint. A least-privilege production role can only read and append audit and note records. Both are removed under the existing enquiry retention policy. Notification monitoring is read-only, and “accepted” means the provider accepted a send request. Delivery attempts remain under the existing scheduled worker.

## Local setup

From the repository root:

```sh
npm ci
docker compose up -d --wait
cp -n .env.example .env.local
```

In `.env.local`, set `APP_ORIGIN=http://localhost:3000`, ensure `DATABASE_URL` points to the local database, and set separate random `ENQUIRY_SIGNING_SECRET` and `BETTER_AUTH_SECRET` values using `openssl rand -hex 32`. Keep the file out of Git.

```sh
npm run db:migrate
read -rsp 'New administrator password: ' PALONEX_STAFF_PASSWORD
printf '\n'
printf '%s' "$PALONEX_STAFF_PASSWORD" | npm run admin:staff -- create staff@example.test "Local Administrator"
unset PALONEX_STAFF_PASSWORD
npm run dev
```

Use a unique password of 14 to 128 characters. Visit `http://localhost:3000/admin` and sign in with the provisioned staff account. Replace the example email with the intended staff address. To revoke access, run `npm run admin:staff -- disable staff@example.test` using the maintenance database connection.

## Production

Use the [production deployment guide](PRODUCTION_DEPLOYMENT_GUIDE.md). Run migrations and staff provisioning from a trusted workstation with the direct Neon operator URL. Keep the runtime role separate and apply `db/ops/grants.sql` after migration. The maintenance role can prune expired sessions and login-rate windows. Enquiry access also requires an Operations role. MFA and self-service staff recovery remain future work.

## Tests

Use a dedicated empty local PostgreSQL database. These tests create synthetic staff and enquiry fixtures and do not send real emails.

```sh
export PALONEX_DB_PORT=55435
docker compose -p palonex-admin-test up -d --wait
export TEST_DATABASE_URL=postgresql://palonex@127.0.0.1:55435/palonex
DATABASE_URL="$TEST_DATABASE_URL" npm run db:migrate
npm run lint
npm run typecheck
npm run test:unit
npm run test:integration
npm run build
npx playwright install chromium
DATABASE_URL="$TEST_DATABASE_URL" APP_ORIGIN=http://127.0.0.1:3100 \
  ENQUIRY_SIGNING_SECRET="$(openssl rand -hex 32)" BETTER_AUTH_SECRET="$(openssl rand -hex 32)" npm test
```

If system Chromium is available, set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to its path instead of installing the Playwright browser.

## Insights publishing

Apply migration `004_insights.sql` through the normal operator migration process, then reapply
`db/ops/grants.sql` before releasing the application code. It adds the publishing role
column, private content tables, the public eligibility view and six editable category
names. It creates no articles and grants no existing staff publishing access.

From the operator workstation, use the existing staff CLI with an operator database connection.

```sh
npm run admin:staff -- publishing-role staff@example.test writer
npm run admin:staff -- publishing-role editor@example.test editor
npm run admin:staff -- publishing-role publisher@example.test administrator
npm run admin:staff -- publishing-role staff@example.test none
```

Writers can create and edit their own drafts and submit them for review. Editors can edit,
publish, schedule, feature and archive articles. Publishing administrators can also create
categories and change their display names. Role assignments remain an operator-only action
through the existing staff CLI. Admin preview requires a staff session and publishing role.
Publishing changes create append-only audit rows and use version checks to reject stale edits.

Schedule times in UTC. A scheduled article becomes public at its database publication time
without a worker. Public pages and the sitemap query the same eligibility view at request
time, so an archive or edit takes effect on a fresh request. Published or scheduled slugs are
locked, and archived articles are read-only. Full revision history and rollback are deferred.

There is no upload service. For a cover, review and commit a PNG, JPEG or WebP under
`public/insights/media/` with a lowercase slug filename, up to 2 MB. Deploy the asset before
referencing its site-relative path in the editor. Use only media approved for public access,
even when its article is still a draft. Enter meaningful alt text in the editor. The server
checks the path, file size and format signature. No remote image URLs or inline Markdown
images are accepted. The editor and public reader render Markdown with raw HTML discarded.

Run `npm run test:integration` and the Playwright suite against a disposable database
migrated through 004. Publishing fixtures are generated by the tests.

## Operations Center

From a trusted workstation, apply migrations through `005_operations.sql` with the
direct operator connection, then reapply `db/ops/grants.sql` before releasing the code.
Migration 005 preserves submissions, old statuses, notes and audit rows. Existing records
start at normal priority, and existing staff keep their current sign-in and publishing
access. Staff receive CRM access only after explicit provisioning. Before releasing, assign
at least one appropriate staff member the manager role.

```sh
npm run db:migrate
psql "$DATABASE_URL_UNPOOLED" -v ON_ERROR_STOP=1 -f db/ops/grants.sql
npm run admin:staff -- operations-role manager@example.test manager
npm run admin:staff -- operations-role agent@example.test agent
# Revoke CRM access without disabling the staff account.
npm run admin:staff -- operations-role agent@example.test none
```

Managers can view the full inbox, assign work, record outcomes, monitor the enquiry mail
outbox, view reports and export aggregates. Agents work only on enquiries assigned to
them. They can change working statuses and priority, add notes and manage follow-ups
assigned to themselves. Unassigned or transferred enquiries require a manager. An enquiry
transfer preserves existing follow-up assignments. Managers can explicitly reassign pending
tasks. Reassign open work before removing an agent's access. Operations and publishing
roles are independent. Existing public-account administration access is unchanged.

New enquiries can move to Reviewing or In progress. Reviewing leads can be Qualified,
moved into In progress, Closed or flagged Spam. Qualified and In progress enquiries can
be Converted or Closed. Managers can reopen Closed and Spam to Reviewing, or archive
records. Archived status is final. Closure and spam require a reason. Resolved remains
available for legacy workflows. The original submission remains read-only and supplies the
initial activity event. Notes and mutation history use the existing append-only audit
tables, and follow-ups remain linked after completion. All staff scheduling inputs are UTC.
There is no outbound follow-up automation. Existing enquiry retention still applies,
including cascading cleanup of notes, audit events and follow-ups.

Reports count retained enquiries by **submission date** over an inclusive UTC period.
Ever-converted counts include enquiries later archived. Conversion rate is ever-converted
divided by received for that cohort, with current outcomes rather than a historical
as-of snapshot. Open means New, Reviewing, Qualified or In progress. Closed includes
Converted, Closed, Spam, legacy Resolved and Archived. Follow-up completion uses the
follow-up creation date and its current completion state. CSV exports contain only
aggregate counts and labels, with no contact records or internal notes. Run the existing
local test commands against a disposable database migrated through 005.

## Product portfolio

On the direct operator connection, run migrations through `006_products.sql` before
deploying the catalog. Pending releases include Insights (004), Operations (005), and
Products (006). Migration 006 seeds the existing seven concept pages and records their
existing artwork variants, portfolio order, and featured placement. It seeds zero
application destinations and grants no staff publishing access.

```sh
npm run db:migrate
psql "$DATABASE_URL_UNPOOLED" -v ON_ERROR_STOP=1 -f db/ops/grants.sql
npm run admin:staff -- product-role staff@example.test editor
npm run admin:staff -- product-role publisher@example.test publisher
# Revoke access using: product-role <staff-email> none
```

Editors create private concepts and edit private product copy. Publishers manage all
entries, categories, featured placement, public visibility, lifecycle transitions, and
selections from approved destinations. Preview displays the last saved page under the
protected admin route. Public slugs are immutable after creation. To remove a page
from public browsing, unpublish it. Keep public discontinued pages when retaining
context and inbound links is useful.

Product roles are independent of Operations and Insights. Audit records identify the
staff actor for content and category changes, and identify the database operator
channel for destination approval and revocation. The runtime can read approved
destinations and append audit records. Only the operator can change approvals.

Review ownership, authorization, the final redirect destination, and the live service
before approving any URL. Use exact canonical HTTPS URLs on public hostnames and
omit user information, credentials, ports, queries, and fragments. On the direct
operator connection, use the existing staff CLI subcommands below with the verified URL.

```text
npm run admin:staff -- product-approve-url <product-slug> <verified-canonical-https-url>
npm run admin:staff -- product-revoke-url <product-slug> <previously-approved-https-url>
```

Approval does not publish a product. A publisher still has to choose the destination
and save the product. Revocation removes the link from public pages immediately on a
fresh request. Revoking a live beta or available product's application URL moves it
to Maintenance atomically. A publisher must select an approved destination before
returning it to Beta or Available.

## InternHub recruitment

Apply pending HQ migrations in order through `007_internhub.sql` using a direct
operator connection. Releases based on the current live branch also need 004
(Insights), 005 (Operations), and 006 (Products) if those migrations are pending.

```sh
npm run db:migrate
psql "$DATABASE_URL_UNPOOLED" -v ON_ERROR_STOP=1 -f db/ops/grants.sql
npm run admin:staff -- recruitment-role interviewer@example.test reviewer
npm run admin:staff -- recruitment-role recruiter@example.test manager
npm run admin:staff -- recruitment-role interviewer@example.test none
```

Migration 007 seeds zero opportunities, applications, and recruitment grants.
Reviewers can read applications, add private notes, and move applications through
review and shortlisting. Managers also manage listings, assignments, interviews,
selection, rejection, and reports. The scope is organization-wide within each
recruitment role. Reviewer assignment records responsibility and does not narrow
or extend permission. Recruitment privileges require an enabled staff account and
are independent of the public account, publishing, product, and operations roles.

Candidates use verified, active public accounts. The candidate application stores a
snapshot of the shared profile, name, verified email, and optional statement. Edits
to the profile apply only to future applications. An opportunity can be public only
within its published UTC window. Managers can end recruitment without changing
previously received applications. A candidate may withdraw an in-flight application.
A rejected or withdrawn record stays in history and permits a fresh submission if
the opportunity is still open. Selection is terminal and continues to block duplicates.

Enter interview times in UTC and choose the candidate's intended display time zone
such as `Asia/Kolkata`. A draft is private, and an invitation appears in the candidate
portal when staff enable it. Rescheduling cancels the previous record and keeps it
in staff history. A completed interview retains its private evaluation. Candidate
updates come from the committed, candidate-visible audit events. Identity verification
and recovery continue using the existing encrypted queue. Recruitment sends no email.
Any future delivery should reference committed audit event IDs with stable idempotency
keys and reuse a reviewed encrypted outbox contract.

The document table models opaque, candidate-owned references and leaves the runtime
role without access. No upload or download endpoint is available. Before enabling
resumes, configure approved private storage, file validation and scanning, short-lived
authorization on downloads, and a coordinated retention and deletion process.

Withdrawals preserve recruitment history. Authorized operators handle verified
correction and deletion requests under the applicable retention and legal-hold
policy. Review candidate profiles and submission snapshots, interviews, and notes
when fulfilling a request. Removing a candidate's public identity cascades to their
recruitment data as well as their other public-account data. Use that scope only for
approved account removal. A recruitment-only deletion can remove the candidate
applications and profile under the operator role while preserving the account.
No automatic recruitment purge or retention period is configured. Set the retention
policy and request-handling process before publishing real opportunities.

Reports are manager-only. They group retained applications by their submission date
over an inclusive UTC period, with current application statuses and interview
records. Catalog statuses are current and independent of the period. Reports do
not export candidate information.

## Connect collaboration

Apply pending migrations in order through `008_connect.sql` with the direct
operator database connection. This includes 004–007 if they are still pending.
Migration 008 introduces Connect tables and a published-opportunity view, with
zero seeded opportunities, organizations, proposals, or staff permissions.

```sh
npm run db:migrate
psql "$DATABASE_URL_UNPOOLED" -v ON_ERROR_STOP=1 -f db/ops/grants.sql
npm run admin:staff -- connect-role viewer@example.test viewer
npm run admin:staff -- connect-role reviewer@example.test reviewer
npm run admin:staff -- connect-role lead@example.test manager
npm run admin:staff -- connect-role viewer@example.test none
```

Viewers can read submitted proposals. Reviewers can move requests through
review and discussion, and write private notes, applicant-visible updates,
and requests for information. Managers also own assignment, final decisions,
meeting schedules, public opportunities, reports, and aggregate exports.
Assignment records responsibility. Roles apply across Connect and are independent
of other staff permissions. Verified applicants can access only their own records.

A draft is private and retries use its existing ID. Submission captures the
verified contact and opted-in organization snapshot. The first successful
submission changes the status and records one event. Withdrawal preserves the
record and cancels its active meeting. Later status changes and new schedule
records are stored alongside an append-only activity log. Applicant updates,
private notes and audit entries have separate tables. The runtime role cannot
edit or delete those histories. Enter meeting times in UTC and choose the
applicant's display zone. Rescheduling retains the previous schedule in staff
history. Staff can record meeting outcomes in private notes.

Reports use an inclusive UTC window by submission date. Review turnaround is
the mean elapsed time from submission to the first staff status change among
requests with such a change. Open pipeline counts submitted, under-review and
discussion requests. Acceptance and decline remain counted after closure.
Exports include aggregate labels and values only and escape spreadsheet formulas.

There is no private storage integration, and Connect accepts no file uploads or
document downloads. Supporting HTTPS links are unverified text and are never
fetched by the service. Communication is in-app. A future email integration
should consume committed event IDs using stable idempotency keys and a reviewed
encrypted outbox contract. Existing identity mail and enquiry delivery are unchanged.
Set a Connect retention policy and verified data-request
process before publishing real opportunities. Account deletion cascades to
owned Connect records. There is no automatic Connect purge.

## Core platform services

Apply pending migrations 004–009 in order on the direct operator connection,
then reapply `db/ops/grants.sql` before approving an application release.
Migration 009 adds staff-access audit, in-app notification preferences and
inbox tables, and private-document metadata and access audit. It backfills
no privileges, inbox items, or documents. Continue using the existing staff
CLI commands for role grants and revocation. Create, disable, and role
changes now record the database operator principal. Use individually
attributable operator sessions where available.

Deploy schema and grants first. Validate on a disposable database with the
restricted runtime role. An application rollback can leave migration 009's
tables in place. Older code will neither consume nor create new inbox items.
Keep role, document and activity history intact when rolling back. Review
retention policy and backups before any later cleanup.

### Private storage activation

The server interface accepts owner-scoped PDF attachments for an existing
InternHub application or submitted Connect request. It checks file type,
filename, header and trailer, a 5 MiB limit, and download size and SHA-256.
Keys are independently generated UUIDs and original filenames are discarded.
Downloads use private attachment headers. Staff need the document capability
in the owning module. There are no deployed upload or download routes.
The regular runtime role has no access to the document tables.

Before activation, select a private S3-compatible bucket with public access
blocked, encryption at rest, restricted server-side credentials, and bounded
operation timeouts. Configure provider endpoint, region, bucket and credentials
on the server. Use a dedicated restricted database role for storage metadata,
audit inserts, and owner checks on the linked records. Review its exact grants
and keep it separate from the regular app runtime. Validate private access and
recovery with non-sensitive fixtures. File signatures are format checks.
Add quarantine, malware scanning and reviewed release controls before accepting
real PDFs. Keep files unavailable until scanning completes.

Store and check object integrity before allowing downloads. Monitor sanitized
storage failures and reconcile unreferenced objects when an operation failed
or its result was ambiguous. Coordinate object deletion and metadata deletion
when processing retention or removal requests. Document references prevent
account deletion until they are removed. No signed URLs or public file links
are issued, and this release does not activate storage.
