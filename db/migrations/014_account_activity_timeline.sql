ALTER TABLE palonex_private.admin_staff
  DROP CONSTRAINT admin_staff_account_role_check,
  ADD CHECK (account_role IN ('manager','security','email','lifecycle','activity_viewer','activity_operator'));

CREATE INDEX identity_audit_activity_idx
  ON palonex_private.identity_audit (user_id, created_at DESC, id DESC);

CREATE INDEX identity_mail_activity_idx
  ON palonex_private.identity_mail (user_id, sent_at DESC, id DESC) WHERE sent_at IS NOT NULL;

CREATE INDEX identity_mail_operations_idx
  ON palonex_private.identity_mail (user_id, expires_at DESC, id DESC);

-- Older closed rows may not have enough evidence to distinguish failure from cancellation.
ALTER TABLE palonex_private.identity_mail
  ADD COLUMN terminal_outcome text CHECK (terminal_outcome IN ('failed','cancelled')),
  ADD CHECK (terminal_outcome IS NULL OR terminal_at IS NOT NULL);
