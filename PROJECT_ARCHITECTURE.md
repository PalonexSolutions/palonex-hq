# Project architecture

PaLoNex HQ is an independently deployable Next.js App Router application. Its public informational pages are server components and can be prerendered. The root layout owns navigation and the footer. Product content lives in a typed feature module.

| Directory | Responsibility |
| --- | --- |
| app | Routes, layouts, metadata, shared styles |
| components | Shared presentation and navigation |
| features | Content and feature-specific logic |
| public | Optimized brand artwork |
| tests | Desktop and mobile browser scenarios |

The root layout imports shared design tokens and global primitives. Homepage-specific composition lives beside the homepage route. Keep the site shell and public content server-rendered, with client boundaries for theme, account navigation, enquiry interaction and tools.

Keep interactive engineering tools in isolated client components. The shared backend runs in Next.js Node route handlers. Keep database access and enquiry operations inside server-only modules. InternHub, Connect and the AI SuperApp can integrate through explicit interfaces as those products mature.

## Engineering Tools

The `/tools` directory and eight tool routes are prerendered from the typed catalog in `features/tools/catalog.ts`. The directory filters in the browser. Each route selects a client workspace. Converters share input, output, preferences and feedback controls. Diff, text statistics, hashing and UUIDs use dedicated interfaces.

Processing modules have no React dependency. `data.ts` validates JSON and tokenizes its existing text for whitespace-only formatting, then separately handles quoted CSV records. `encoding.ts` uses browser-native URL and UTF-8 operations. `text.ts` compares lines with a bounded longest-common-subsequence calculation and uses Intl segmentation for language-aware counts. `crypto.ts` uses Web Crypto for hashing and UUID generation.

Add a tool by extending the catalog, adding an independently testable processing module and selecting its workspace in the route. Reuse feedback and output actions where appropriate. The sitemap and static route list come from the catalog.

Inputs, files and results live in browser memory while a workspace is open. The app makes no processing or upload requests and keeps no input history. Copy and download occur only on user action. The existing theme preference continues to use local storage.

### Limits

- Most text input limits are 500,000 UTF-16 code units. Base64 accepts up to 2,000,000 code units for decoding so maximum-sized UTF-8 inputs can round-trip. Expanded data outputs are bounded.
- Diff compares up to 10,000 lines and 250,000 code units per side. It rejects changed regions that exceed its work budget and paginates visible output.
- CSV header detection is heuristic. Override it for ambiguous data. CSV-to-JSON preserves cells as strings. JSON-to-CSV follows native JSON number precision and serializes nested values as JSON text. Spreadsheet applications can interpret formula-like cells, so import untrusted exports as text.
- Full URL normalization follows browser URL semantics. Full URL decoding is for display, since a decoded space or character may need encoding before reuse.
- File hashing reads up to 32 MiB into memory and requires Web Crypto in a secure context. Clipboard operations depend on browser permissions. UUID batches contain up to 100 identifiers.

## Shared backend

Use PostgreSQL with the typed `pg` query API, Zod validation and checked-in SQL migrations. A full ORM would add another schema representation for the current workload. SQL keeps transactions, locking, keyset pagination and outbox leases visible. Query result types are declared at the server boundary and integration-tested against PostgreSQL.

The `palonex_private` schema stores enquiries and consent, hashed rate-limit counters and notification jobs. Creation and enqueue happen atomically. Duplicate submissions are serialized by an advisory transaction lock and verified against an input fingerprint. Status updates use compare-and-set semantics and a transition table. The read service remains server-only and the admin routes require a verified staff session.

Route handlers own HTTP concerns and use centralized request parsing and safe errors. The database pool is reused per warm process. Email delivery uses authenticated, opt-in handlers with a provider interface and durable leases. The identity route also supports explicit selection of one verification job. No business records are returned to public clients.

Organizations, product data and file storage should use their own modules and migrations. Apply explicit authorization to new administrative capabilities. The current notification boundary can be reused through explicit job and provider interfaces when another product needs it.

See [backend setup](BACKEND_SETUP.md) for configuration, scheduling, retention and operational trade-offs.


## Internal administration

The admin console uses Better Auth credential verification, signed session cookies and PostgreSQL session records in `palonex_private`. Separate staff grants are checked on every protected page and API. The auth library is called server-side and the login route forwards only the session cookie and a generic success response. Staff accounts are provisioned through a maintenance CLI.

The dashboard reads real enquiry and outbox aggregates. Private search uses bounded POST bodies and keyset pagination. Enquiry changes apply the existing transition policy and append audit records in the same transaction. The worker remains separate from the read-only outbox view. See [admin setup](ADMIN_SETUP.md) for environment variables and production privileges.


## Public identity

One public identity directory issues stable UUIDs for future application records. HQ uses the existing Better Auth engine with a distinct public realm so existing staff credentials and sessions remain isolated. Public login requires verified email and active status. Email verification and password recovery use encrypted, single-use links queued in PostgreSQL and delivered through the shared Resend provider. See [identity architecture](IDENTITY_ARCHITECTURE.md) and [user auth setup](USER_AUTH_SETUP.md).


## Hosted deployment

Vercel uses the native Next.js configuration and a pinned, TLS-verified Neon pooled endpoint. Operator commands use separate direct credentials, and migrations never run during builds. Production is the sole hosted release target. Develop and test locally against disposable data. Both mail worker routes are authenticated and opt-in. GitHub Actions retries identity mail through the authenticated batch route. The Hobby deployment registers no Vercel Cron jobs, and retention requires a direct operator command. See the [deployment guide](PRODUCTION_DEPLOYMENT_GUIDE.md) and [operations runbook](PRODUCTION_OPERATIONS_RUNBOOK.md).

## Product ecosystem

PostgreSQL is the catalog source. The homepage's featured products, directory,
detail pages, and sitemap read the same published-products view. Product categories
and long-form fields are editable, and rich sections are structured text rendered
through React. Artwork uses the existing PaLoNex motif variants. Each product keeps
a durable catalog slug. Request-time reads make approved publication changes and
revocation visible on a fresh request without a revalidation job.

The catalog distinguishes Concept (proposed), Research (exploration), In development
(building), Beta (limited access), Available (released), Maintenance (temporarily
without application access), and Discontinued (retired). Publication is separate from
lifecycle, so a concept can have a public informational page. Only public Beta and
Available entries can offer an application launch, and only through an active approval.
A product website, when approved and relevant, is informational. All seven seed entries
have Concept status because the repository contains concept pages and no deployed
apps, product APIs, or verified product URLs.

Independent future applications can own their routes, data stores, security controls,
release processes, and service accounts. PaLoNex HQ supplies a stable product slug for
discovery and verified cross-product navigation. Adopt versioned, validated contracts
such as `/api/v1/…` only when an integration has a consumer. Use scoped service
credentials and signed, idempotent delivery when crossing application boundaries.
Reuse safe error shapes and correlation identifiers, and keep secrets and personal data
out of diagnostic events.

If a product needs shared sign-in, evaluate a standards-based identity provider and
link a stable issuer/subject pair to an opaque account reference. Keep staff sessions
and account privileges outside the exchange. Product teams can opt in after defining
token audiences, consent, account linking, revocation, and ownership. Maintain local
product databases and avoid cross-product session cookies or direct database sharing.
Notification integration should similarly use a scoped contract and idempotency per
product and event. The existing mail queues and account flows remain unchanged.

Discovery analytics are deferred. The catalog adds no browser tracking, event
collection, or analytics provider. Evaluate consent, retention, purpose and coarse
aggregates before adding discovery events.

## Core platform services

### Identity and capabilities

A verified public account is the single principal for the website, InternHub
candidacy and Connect applications. Each domain checks its own resource
ownership. Staff use a separate Better Auth instance, session cookies, tables,
and secrets, with an enabled staff record checked on each protected request.
A public account conveys no staff rights. The capability registry maps each
existing staff role to its module permissions. Domain checks still govern
transitions, draft visibility, assignments, and candidate or applicant ownership.

Connect organization profiles remain private, single-owner records. A submitted
request retains a snapshot. An organization profile is self-described. A future
shared organization model should add explicit organization IDs and invitation-
based membership with owner and member roles. Keep each existing profile
separate during migration, with an explicit owner mapping. Require separately
verified evidence before attaching any verification status or combining records.
Neither membership nor sharing a domain gives staff access.

### Notifications and audit

Public account notifications contain an event reference and a category.
InternHub and Connect write notifications in the same transaction as
candidate-visible staff activity. The rows become visible only after commit.
The module and source event ID are the idempotency key. Muting either module
suppresses new items from that module. It leaves domain history and required
account mail intact. The account inbox shows the most recent 50 items.
There is no staff inbox or new email worker.

The existing encrypted identity email queue remains the verification and
recovery path. Its provider, leases, retry policy, and Resend idempotency key
are unchanged. Before adding other email, approve templates and recipient
scope, and use an encrypted outbox derived from committed domain event IDs.
Keep identity tokens separate from general messages. Test retry, expiry,
leases, and suppression with a mocked provider.

Keep existing domain histories for context and visibility. Use a stable actor
reference and actor kind, module, action, resource kind and ID, and UTC
timestamp. Existing tables encode module and resource kind by their names
and foreign keys. Store only the transition or metadata needed to explain
the action. Decision histories with private notes remain domain-scoped.
Authorized CLI operations append staff access changes with the PostgreSQL
operator principal and target ID, without storing contact data. The runtime
role has no staff audit access. File access audit stores the document ID,
actor, action, and time. Append audit rows within the protected mutation
transaction. For a download, record access before returning bytes.

### API and monitoring

Keep current browser routes and JSON shapes. Validate bounded request bodies
with Zod after server authentication and check same origin before accepting
mutations. Keep private reads and responses uncached. Pass resource IDs only
through explicit owner or staff checks. Preserve existing cursor or validated
page rules per domain. For a future independent product, version external
contracts under a dedicated `/api/v1` boundary, use scoped credentials, define
idempotency and pagination explicitly, and use opaque account references.
Product integrations should never consume app tables or reuse staff cookies.

Use server-generated request identifiers on the account notification, Connect,
InternHub, and database health APIs. Return the ID in `X-Request-ID` and
include it in structured failure events. Do not log request bodies, tokens,
credentials, private records, raw provider responses, or SQL errors. The
database health route checks representative runtime tables and views and
returns generic readiness. Existing protected workers report aggregate
delivery outcomes. Correlate email worker failures using the existing job
IDs. No monitoring provider is required.
