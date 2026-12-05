ALTER TABLE palonex_private.identity_user
  ADD COLUMN reset_required boolean NOT NULL DEFAULT false,
  ADD COLUMN reset_generation bigint NOT NULL DEFAULT 0 CHECK (reset_generation >= 0),
  ADD CHECK (NOT reset_required OR reset_generation > 0);

ALTER TABLE palonex_private.identity_mail
  ADD COLUMN reset_generation bigint NOT NULL DEFAULT 0 CHECK (reset_generation >= 0);

ALTER TABLE palonex_private.admin_session ADD COLUMN reauthenticated_at timestamptz;
ALTER TABLE palonex_private.admin_staff
  DROP CONSTRAINT admin_staff_account_role_check,
  ADD CHECK (account_role IN ('manager', 'security'));

-- Keep identifiers for attribution even when the corresponding account is removed.
CREATE TABLE palonex_private.account_security_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  target_id uuid NOT NULL,
  actor_id text NOT NULL,
  actor_type text NOT NULL CHECK (actor_type IN ('staff', 'public')),
  action text NOT NULL CHECK (action IN ('revoke_sessions', 'require_password_reset', 'complete_password_reset')),
  outcome text NOT NULL CHECK (outcome IN ('succeeded', 'denied')),
  reason_code text CHECK (reason_code IN ('user_request', 'suspected_compromise', 'policy_requirement')),
  affected_sessions integer CHECK (affected_sessions >= 0),
  request_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK ((action = 'complete_password_reset') = (actor_type = 'public')),
  CHECK ((actor_type = 'staff' AND outcome = 'succeeded') = (reason_code IS NOT NULL))
);
CREATE INDEX account_security_audit_target_idx
  ON palonex_private.account_security_audit (target_id, created_at DESC, id DESC);
