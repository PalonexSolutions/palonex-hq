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
