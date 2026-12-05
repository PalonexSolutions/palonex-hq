# Production operations runbook

## Production release and verification

1. Validate the exact release commit locally. Run lint, typecheck, unit and PostgreSQL integration tests, the production build, the built-endpoint registration regressions, and the desktop and mobile browser suite. Use disposable local PostgreSQL, synthetic accounts, and paused mail workers. [Testing guide](TESTING_GUIDE.md)
2. Before authorizing a release, confirm the intended commit on `main`, the Vercel Production target, the canonical `APP_ORIGIN`, and the Production Neon branch pin and restricted runtime role. Confirm that the mail gate and scheduled retry workflow match the approved release state. Record the recovery timestamp, rollback deployment, owner on duty, and sign-off without copying credentials. [Security checklist](PRODUCTION_SECURITY_CHECKLIST.md)
3. When authorized, release the validated `main` commit through Vercel's Production deployment workflow. In Vercel, confirm the deployed commit, Production target, and Ready status before marking the release verified.
4. Verify the HTTPS registration page on the canonical apex, the `www` redirect, a 200 from public `GET /api/health/live`, and a 200 with `{"status":"ok"}` from operator-authenticated `GET /api/health/database`. Check the deployed commit's runtime logs for new health or registration errors. Keep the Production release smoke checks read-only. Use the local regression suite for registration writes, queue recovery, and verification. The Production health probe checks connectivity and read access only.

## Monitoring and email

- Watch Vercel deployment status, runtime errors and manual worker invocation logs. Use a lightweight external HTTPS monitor against `/api/health/live`. For operator readiness, call `/api/health/database` with the approved bearer through a protected client. A readiness 503 signals database connectivity or incomplete schema or read access. This probe reports no internal details and does not prove write permissions or email delivery.
- In Neon, monitor database connections, pool wait, errors and compute wake-up latency. Keep two connections per warm Vercel process initially. Review connection limits and CPU before changing pool settings.
- In Vercel logs, watch `database.health_failed`, `database.idle_connection_error`, `enquiry.submit_failed`, `admin.login_failed`, `identity.request_failed`, and HTTP status 429 events. Inspect worker summaries `notifications.run_completed` and `identity.mail_run_completed`, failed delivery events, manual authentication failures and 503s.
- The staff notification screen shows enquiry job age and failures. Use the following aggregate-only query from an authorized read session for identity mail. Review the first failed event in Vercel and provider status in Resend. A sent timestamp means the provider accepted the request. Bounces and delivery confirmations require the provider's dashboard.
- Never enable capture of request bodies, query secrets, headers with cookies or authorization, raw database exceptions, emails, provider payloads or bearer links. Keep logs low-cardinality and use opaque IDs for correlation. Paid monitoring is optional and requires owner approval.

```sql
SELECT
  count(*) FILTER (WHERE sent_at IS NULL AND consumed_at IS NULL
    AND expires_at > now() AND attempts < 5) AS pending,
  count(*) FILTER (WHERE sent_at IS NULL AND consumed_at IS NULL
    AND (attempts >= 5 OR expires_at <= now())) AS failed_or_expired,
  now() - min(expires_at - CASE WHEN kind='verify' THEN interval '1 hour' ELSE interval '30 minutes' END)
    FILTER (WHERE sent_at IS NULL AND consumed_at IS NULL AND expires_at > now() AND attempts < 5) AS oldest_pending_age
FROM palonex_private.identity_mail;
```

During approved processing, watch for repeated health failures, terminal identity failures and pending identity mail nearing ten minutes. Each worker claims up to five jobs per invocation, with a two-minute lease and stable provider idempotency key. Provider requests have an eight-second timeout and route execution is capped at 30 seconds. Review queue age during bursts. GitHub Actions provides a five-minute retry schedule after the workflow and repository secret are enabled. Avoid blind replays after provider idempotency expires or after restoring a backup.

## Automatic identity mail

- Registration, verification resend and password-reset requests commit encrypted jobs before scheduling an awaited single-job delivery through Next.js `after()`. The response does not wait for Resend. The job remains queued if the immediate attempt cannot run or fails. The same lease and idempotency key protect both delivery paths.
- `MAIL_WORKERS_ENABLED=true` enables actual delivery and retains the existing shared gate for both mail endpoints. Production identity delivery also requires `IDENTITY_EMAIL_FROM` and `RESEND_API_KEY`. Setting the flag to `false` pauses immediate and worker delivery.
- For retries, open GitHub **Settings → Secrets and variables → Actions → New repository secret** and create `CRON_SECRET` with the same value as the Production worker secret. Store it as a secret only. The workflow sends it as a bearer header and prints only the outcome.
- Once the workflow is on the default branch, GitHub Actions requests the canonical Production identity GET endpoint every five minutes. Scheduled runs can be delayed by GitHub. In **Actions → Production identity mail retry**, choose **Run workflow** on `main` to run manually, and use the same page to inspect run results. The route processes up to five eligible jobs with its existing lease, expiry and retry policy. No Vercel Cron is needed.
- To stop scheduled runs, use the workflow menu in GitHub Actions and choose **Disable workflow**. This leaves immediate delivery active while the mail gate is enabled. To pause all delivery, set the Production mail gate to `false` through the approved release process.

## Manual worker procedure

1. Keep `MAIL_WORKERS_ENABLED=false` during local and paused release verification. Before a separately approved manual Production run, confirm the canonical host, inspect both queues and approve the intended recipients. Skip real delivery when no approved free provider configuration is available.
2. For an approved run, set `MAIL_WORKERS_ENABLED=true` in Production and redeploy its configuration. Load the matching `CRON_SECRET` from secure local tooling. Invoke only the intended endpoint on the exact approved host. For example, with the approved origin in `PALONEX_WORKER_ORIGIN`:

   ```sh
   printf 'header = "Authorization: Bearer %s"\n' "$CRON_SECRET" |
     curl --config - --fail-with-body "$PALONEX_WORKER_ORIGIN/api/internal/notifications"
   ```

   For an approved identity batch, use `GET /api/internal/identity-mail` within the link lifetime. It can process up to five due verification or reset jobs. For a controlled verification delivery, use the single-job POST below. Review the result before running another batch.
3. Restore `MAIL_WORKERS_ENABLED=false`, redeploy the Production settings and verify an authenticated request returns `{"status":"paused"}`. Anonymous and invalid bearer requests return 401 throughout. Review Vercel project settings for any previously registered jobs or external triggers. Disable stale triggers before enabling manual processing.

### Deliver one approved verification job

Use this procedure only during a separately approved Production delivery window. Keep `MAIL_WORKERS_ENABLED=false` outside that window, and confirm neither worker has scheduled or external triggers before enabling the shared flag.

1. Confirm `IDENTITY_EMAIL_FROM` uses the verified Resend sending domain. Request a fresh verification link for a mailbox you control. From an authorized read session, identify the message's exact queue UUID by the approved account's user ID. Use a bound parameter and retrieve only the job ID and expiry.

   ```sql
   SELECT m.id, m.expires_at
   FROM palonex_private.identity_mail m
   JOIN palonex_private.identity_user u ON u.id = m.user_id
   WHERE m.user_id = $1 AND m.kind = 'verify'
     AND u.status = 'active' AND NOT u."emailVerified"
     AND m.expires_at > now() AND m.consumed_at IS NULL
     AND m.payload IS NOT NULL AND m.sent_at IS NULL
     AND m.attempts < 5 AND m.available_at <= now();
   ```

2. Enable the worker for the approved window as described above. Put the confirmed UUID in `PALONEX_VERIFY_JOB_ID` and load the matching `CRON_SECRET` from secure local tooling. Invoke the Production route with POST and JSON. The UUID goes in the request body.

   ```sh
   printf 'header = "Authorization: Bearer %s"\n' "$CRON_SECRET" |
     curl --config - --fail-with-body --request POST \
       --header 'Content-Type: application/json' \
       --data "{\"jobId\":\"$PALONEX_VERIFY_JOB_ID\"}" \
       'https://palonexsolutions.in/api/internal/identity-mail'
   ```

3. A `sent` count of 1 means Resend accepted the message. Confirm receipt and link usability separately. A `failed` count of 1 means the attempt failed. Review logs and respect the job's backoff. Both counts at zero mean no eligible job was claimed, which includes a job already sent, in flight, or expired. Check the selected row and its expiry before retrying. Reuse the same UUID for a retry to preserve the Resend idempotency key. Restore and verify the paused state as described above.

## Retention and recovery

- Enquiries and linked notes/audit/notifications default to 365 days, consistent with the current privacy policy. After verifying the target and recovery point, the restricted direct maintenance role can run `npm run db:prune -- --apply` manually to remove expired sessions and link records and old rate windows. With no `--apply`, the command opens no database connection. Track manual runs against the retention policy and defer public launch if the cadence cannot be maintained. Changing enquiry retention requires updating the approved policy and considering backup retention. Keep account/audit retention review separate from enquiry pruning.
- In Neon, confirm the actual branch restore and point-in-time recovery window for the selected plan. Plans and retention settings vary. Record the configured window, owner access and a validated recovery point. Target **RPO ≤ 1 hour** and **RTO ≤ 4 hours**. These are planning targets and depend on the selected plan and a successful restore drill.
- Before schema changes, record a recovery timestamp and create an approved recovery point according to Neon features. If policy calls for a logical backup, run a compatible `pg_dump --format=custom --schema=palonex_private --no-owner --no-privileges` against the direct owner connection using protected client configuration. Store the dump encrypted with tightly scoped access and an expiry date. It contains private data, password hashes and session material. Preserve separate role/grant and provider configuration documentation.
- Practice logical restore in a disposable local PostgreSQL database with mail paused and restricted access. For a logical dump, restore into an empty isolated database with `pg_restore --exit-on-error --no-owner --no-privileges`, apply scoped grants, then run `npm run db:status` and read-only counters. Use synthetic data for routine restore drills. Handle any authorized customer backup under the recovery controls above. Record time to restore and verify an approved smoke test before updating the recovery targets.
- **App rollback:** use Vercel's previous deployment or redeploy the last known compatible commit. Verify schema compatibility first. This does not reverse a database migration or undo writes.
- **Database recovery:** stop new writes and pause mail, identify the affected time and branch, restore to a separate branch, then compare integrity and migration state. Decide which writes must be reconciled before changing any environment URL or branch pin. Reapply scoped credentials, and verify application compatibility and queues before cutover. Live PITR rollback and public traffic changes require owner approval.

## Registration 503

Filter Vercel Runtime Logs for `identity.registration_failed` on the affected deployment and `POST /api/identity/register`. Record the stage, HTTP status, opaque request ID, and any configuration issue, SQLSTATE, connection code, or Better Auth status. The request ID identifies the log entry. It is generated by the application.

| Stage | What to check |
| --- | --- |
| `origin_validation` | A 403 means the request origin failed the exact comparison. Confirm that the browser reaches the canonical apex before rendering or submitting the form. A 503 with an origin or metadata issue means the deployment configuration failed validation. |
| `auth_initialization` | Check the Production public identity secret and its separation from the staff secret. |
| `database_initialization` | Check the Production pooled runtime URL, TLS parameters, Neon host pin and pool size. Connection establishment is lazy, so network or database authentication errors can first appear at `rate_limit`. |
| `rate_limit` | Check connectivity and the scoped grant for the rate-limit upsert. |
| `signup` | Check the Better Auth status and SQLSTATE for user and credential operations. |
| `duplicate_check` | Check runtime ability to read the identity user table. |
| `verification_queue` | Check the user lookup and verification queue transaction. A failed queue can leave an unverified account because signup and queueing use separate transactions. |

SQLSTATE `42501` identifies an insufficient privilege. Inspect the exact targeted branch and runtime role before changing grants. Reproduce registration failures against the built app and disposable local PostgreSQL. In Production, use the read-only health check and inspect existing runtime logs with mail paused. Once the queue issue is resolved, an affected user can request a new link from the sign-in page. With delivery enabled, the replacement job receives an immediate attempt and can be retried by the scheduled worker within the link lifetime.

## Incident checklist

1. Identify the deployment, branch, timestamp and failure class. Confirm affected routes and capture safe event IDs and aggregate counts.
2. If mail is at risk, pause `MAIL_WORKERS_ENABLED` and redeploy the scoped configuration, or revoke the manual invocation secret temporarily. Inspect the backlog and expiry before reactivating.
3. If traffic is at risk, restrict access and roll back through Vercel if the previous release is schema-compatible. Keep migration state and writes intact. Escalate data recovery to the owner.
4. For leaked credentials, rotate in only the affected environment, redeploy and revoke old credentials after confirming the new role and connection. Rotating public auth invalidates public cookies and pending recovery/verification links. Rotating staff auth invalidates staff cookies. Rotating the enquiry signing secret invalidates outstanding form tokens. Rotating the worker bearer secret requires updating the approved operator configuration. Rotate Resend and Neon passwords independently, and review jobs and connection activity.
5. For compromised staff credentials, use the direct operator connection to `npm run admin:staff -- disable <staff-email>` and verify session revocation. Provision an approved replacement identity through the documented hidden password prompt. Review audit events and retain the old administrator ID for correlation.
6. Verify Production health and HTTPS before reopening access. Validate registration writes, sessions, and queue behavior locally. Record the resolution with recovery metrics and approved follow-up.

Provider documentation for owner verification includes [Vercel Cron](https://vercel.com/docs/cron-jobs/usage-and-pricing), [Neon branching and restore](https://neon.com/docs/introduction/branch-restore), and [Resend domain verification](https://resend.com/docs/dashboard/domains/introduction).

## Coordinated migration rehearsal

Use a disposable PostgreSQL target and synthetic fixtures. Export the
existing private schema in custom format with `pg_dump`, record its SHA-256,
and restore to a fresh database with `pg_restore --no-owner --no-privileges
--exit-on-error`. Check record counts, roles and migration ledger. Run
`npm run db:migrate -- dry-run` and verify that the ledger is unchanged.
Apply the pending batch, reapply grants, and run the effective grant
verification script. Repeat apply to confirm no pending migrations. This
checks a logical restore; hosted Neon recovery and PITR require separate
owner verification. See [release readiness](RELEASE_READINESS.md).

## Public account email controls

Apply migration 012 and verify the updated runtime grants before serving this
version. Coordinate the release with application writes and the identity mail
worker paused during the schema and code cutover. Migration
012 cancels old encrypted jobs whose recipient cannot be proven. Account holders
can request fresh links after cutover. Check for case-insensitive public email
duplicates before applying the migration. The new uniqueness index fails safely
if duplicates exist.

An operator can explicitly assign the Accounts email role with
`npm run admin:staff -- account-role <staff-email> email`. The role permits
reading public accounts and email status and audit, queueing reset and
verification messages, and manually verifying the current address. Existing
Accounts and Accounts security roles retain their existing permissions.

Before manual verification, independently confirm control of the current
mailbox. Require proof that the account holder received a fresh, unpredictable
challenge delivered to that address through a controlled support channel.
A caller's claim, a matching profile, or a sender address alone is insufficient. Select the ownership
confirmation reason only after that check. The action requires the staff
password, updates only the existing address, invalidates outstanding
verification links, and queues a notice. The audit records the staff identity
and attestation. Use the normal verification link if ownership is in doubt.

A signed-in account holder starts a change with the current password. The old
address receives a notice without a confirmation link. The proposed address
receives a 30-minute link. Both a signed-in session on the requesting account
and the new mailbox link are required to complete the change. The current
address remains authoritative while pending. A successful completion verifies
the new address, revokes public sessions, invalidates old links, and queues
completion notices to both addresses. Expiration or supersession makes a link
unusable. Pending requests do not reserve addresses, and the database unique
index arbitrates competing confirmations and signups. Staff cannot initiate
or approve a user's address change.

Delivery never substitutes a different mailbox. A provider handoff already in
progress can still reach its original recipient. An invalidated or expired
link remains unusable even if that message arrives.

## Account lifecycle and retention

Apply migration 013 and the updated grants together. Assign the `lifecycle`
Accounts role only to authorized operators using the existing `account-role`
command. Existing Accounts managers retain directory access. Suspension,
reactivation, soft deletion, and suspended-account recovery authorization each
require the corresponding lifecycle capability and fresh staff re-authentication.

Active accounts may be suspended or soft deleted. Suspended accounts may be
reactivated or soft deleted. Reactivation preserves verification and reset
requirements. Suspended-account recovery requires staff authorization, a
30-minute link to the verified mailbox, and the account password. Recovery
issues no session. Soft-deleted accounts remain inaccessible and reserve
their address. Only lifecycle staff can find them by exact ID, with personal
details masked. Restore of a soft-deleted account requires a separate procedure.

| Dependency | Hard-delete behavior | Retention review |
|---|---|---|
| Identity account, roles, sessions, and mail | Cascade | Preserve account and roles during soft deletion. Revoke sessions and scrub links at transition. Verification rows have a text subject and require explicit handling. |
| InternHub profile, document, application, interview and audit | Direct and transitive cascade | Retain recruitment history and document metadata. Apply the independent recruitment policy after review. |
| Connect organization, request, meeting, update, note and audit | Direct and transitive cascade | Retain operational and collaboration records. Apply the independent Connect policy after review. |
| Notification preferences and inbox | Cascade | Retain history without account-holder access while inactive. |
| Private documents | Owner FK restricts deletion. Objects and document audit are separate. | An operator must inspect metadata and reconcile storage and retention before authorizing a purge. |
| Legacy identity audit and account security audit | Legacy cascades. Account security audit has independent identifiers. | Preserve both. Plan an authorized archive before any purge. |
| Enquiries, Insights, and product administration | No public-account foreign key. Enquiries store contact details independently. Insights and product administration use staff actor IDs. | Retain under the applicable policy. Review contact-data requests separately from account deletion. |

The lifecycle screen reports known product dependencies. Purge eligibility stays
blocked until the owner approves retention, reviews application and storage
dependencies, and establishes audit preservation. Runtime and maintenance roles
have no account-delete privilege. No account purge is executable in this release.

## Account activity and mail inspection

Apply migration 014 before serving the activity view. Existing staff permissions
remain in place. Operators can explicitly assign `activity_viewer` to read
activity summaries or `activity_operator` for summaries, event details, and
account-specific mail state. These roles carry directory read access. Lifecycle
staff retain their existing masked view of soft-deleted accounts.

The Accounts API accepts `activity` with account ID, optional category,
outcome, actor type, source, UTC date range, text search, page size, and cursor.
The text search covers fixed event titles and descriptions. Pages contain up to
50 events ordered by timestamp, source, and stable ID. Cursors are signed for
the account, staff identity, filters, and page size. Refresh for events recorded
after the first page. Late-committing or historically backdated events can require
a refresh. Sources may have different retention periods.

`activity_detail` accepts an event key scoped to the same account. It returns
whitelisted audit fields, including a staff reference where available.
`notification_status` shows up to 20 surviving identity mail jobs ordered by expiry and
returns safe status, purpose, attempt count, expiry, and any recorded provider
acceptance. Acceptance establishes submission to the provider. Inbox delivery
remains unverified. Older closed jobs may have an unknown closure reason.
These operations read existing records. They offer no worker dispatch or replay.

Creation timestamps come from the account record. Security, email, lifecycle,
and recovery actions come from the append-only account security audit. The
legacy lifecycle projection omits the one mirror record per lifecycle version
written since migration 013. Mail submission events come from `sent_at` and
remain visible only while the underlying queue record is retained. Ordinary
profile edits, successful sign-ins, and many self-service verification events
have no durable account audit entry. Missing entries do not establish whether
an action occurred.

## Identity sprint release gate

Review the [identity release evidence and environment inventory](IDENTITY_RELEASE_REVIEW.md)
before scheduling this release. Confirm live GitHub main and the reviewed SHA,
the required CI results, and the approved fast-forward publication. Keep Vercel
Production Branch set to `main` under project Git settings. Preview suppression
is unverified. Confirm a Production-only Git deployment policy before any
publication. Vercel's repository-level `git.deploymentEnabled` can disable
automatic deployments for matching branches and enable `main` explicitly.
For a separately approved repository configuration, verify that
`git.deploymentEnabled` disables `"*"` and explicitly enables `"main"`
before relying on the exception.
Verify the effective policy, including machine-driven pushes and GitHub
integration behavior. An ignored build that creates a cancelled Preview fails
the no-Preview requirement. Keep the release blocked if suppression cannot be
established. [Vercel Git configuration](https://vercel.com/docs/project-configuration/git-configuration)

Verify the Production Neon branch and an owner-confirmed pre-migration snapshot
and recovery window. Record the snapshot identifier, timestamp, expiry and
rollback owner. Confirm the reviewed app SHA and plan a write and worker pause
for the migration-to-code cutover. Inspect the live ledger with `npm run db:status`
using the direct, TLS-verified operator connection. Reconcile ledger checksums
before applying anything. Apply pending migrations in repository order through
015, rerun status, and verify scoped grants. The runtime must use the pinned
pooled endpoint and must lack CREATE in both application and public schemas.
Investigate any grant verifier failure with the database owner.

After approved publication, verify the exact SHA on Vercel Production, HTTPS and
HSTS, public liveness and operator readiness. Verify staff sign-in, directory,
account detail, scoped history, and queue status using approved credentials and
read-only checks where possible. Check private headers on identity link pages.
Use the local restricted-runtime regression suite for write, denial and mocked
mail scenarios. Require separate approval for a live email or Production write
smoke test. Verify the worker gate, scheduled retry secret and queue backlog
before any dispatch. Keep the readiness bearer in trusted operator tooling
because it also authenticates the workers where enabled and use public liveness
for external monitoring.

For incident mitigation pause approved workers and limit new writes. Roll back
application code only to a confirmed schema-compatible revision. Prefer a
reviewed forward fix when new audit actions or recovery versions have been
written. Application rollback leaves migration and audit history in place.
Recover only under owner direction from the approved recovery point, with
reconciliation of writes, bearer links and session state before traffic resumes.
Review old queued work before restarting delivery because accepted provider
submissions cannot be recalled. Record rollback disposition and audit preservation.
