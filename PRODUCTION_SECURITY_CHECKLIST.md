# Release security and smoke checklist

Record the commit, date, environment and reviewer for each gate.
The [release review](RELEASE_READINESS.md) records current findings and blockers.

## Local qualification

- [ ] Run ESLint, TypeScript, unit, PostgreSQL, browser and production build checks.
- [ ] Restore a synthetic pre-upgrade backup and validate checksum and migration order.
- [ ] Dry-run, apply and repeat the migration on the disposable restore.
- [ ] Reapply and verify runtime grants. Test denied audit, document and provisioning access.
- [ ] Check anonymous, public, and staff sessions independently. Verify ownership, role
  revocation, forbidden exports, archived content and private response headers.
- [ ] Exercise registration, verification, recovery and worker retries with mocked Resend.
- [ ] Check desktop, tablet and mobile flows, both themes, and keyboard operation.

## Production approval and verification

- [ ] Verify Neon recovery window and a recovery point. Record rollback deployment
  and operator responsibility.
- [ ] Verify canonical HTTPS, scoped credentials, restricted runtime and migrations
  in the selected Neon branch. Provision the new explicit Accounts manager role.
- [ ] Review retention, verified data requests and approved storage status. Keep document
  transfers disabled.
- [ ] Confirm scheduled retry configuration, worker gate and sender. Verify email
  behavior using the local mock suite.
- [ ] After explicit release approval, check the deployed SHA, readiness status,
  headers, public discovery and staff access denials on the canonical domain.
- [ ] Observe failures and protected worker results with sanitized IDs. Record
  deployment and rollback outcomes without tokens or private record contents.
