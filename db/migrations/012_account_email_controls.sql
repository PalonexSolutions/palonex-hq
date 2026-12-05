ALTER TABLE palonex_private.identity_user
  ADD COLUMN email_version integer NOT NULL DEFAULT 0 CHECK (email_version >= 0);

CREATE UNIQUE INDEX identity_user_normalized_email_idx ON palonex_private.identity_user (lower(email));

ALTER TABLE palonex_private.admin_staff
  DROP CONSTRAINT admin_staff_account_role_check,
  ADD CHECK (account_role IN ('manager','security','email'));

-- Existing ciphertext did not bind a recipient. Only replace it with newly requested mail.
UPDATE palonex_private.identity_mail
  SET payload=NULL, consumed_at=COALESCE(consumed_at,clock_timestamp()), lease=NULL
  WHERE payload IS NOT NULL;

ALTER TABLE palonex_private.identity_mail
  ADD COLUMN email_version integer CHECK (email_version >= 0),
  ADD COLUMN request_id uuid,
  ADD COLUMN terminal_at timestamptz,
  DROP CONSTRAINT identity_mail_kind_check,
  ADD CHECK (kind IN ('verify','reset','change','change_notice','changed_old','changed_new','verified_notice')),
  ADD CHECK (payload IS NULL OR (email_version IS NOT NULL AND request_id IS NOT NULL));

-- Preserve the audit's independent identifiers and append-only permissions.
ALTER TABLE palonex_private.account_security_audit
  DROP CONSTRAINT account_security_audit_action_check,
  DROP CONSTRAINT account_security_audit_actor_type_check,
  DROP CONSTRAINT account_security_audit_reason_code_check;

-- The anonymous actor/action checks from 011 have generated names.
ALTER TABLE palonex_private.account_security_audit
  DROP CONSTRAINT account_security_audit_check,
  DROP CONSTRAINT account_security_audit_check1,
  ADD CHECK (action IN ('revoke_sessions','require_password_reset','complete_password_reset',
    'send_password_reset','resend_verification','verify_email','email_change_requested',
    'email_change_superseded','email_change_expired','email_change_completed','old_address_notice_queued',
    'email_delivery_failed','email_delivery_cancelled')),
  ADD CHECK (actor_type IN ('staff','public','system')),
  ADD CHECK (reason_code IN ('user_request','suspected_compromise','policy_requirement','ownership_confirmed')),
  ADD CHECK ((actor_type='staff' AND outcome='succeeded')=(reason_code IS NOT NULL)),
  ADD CHECK (CASE
    WHEN action IN ('revoke_sessions','require_password_reset','send_password_reset','resend_verification','verify_email') THEN actor_type='staff'
    WHEN action IN ('email_delivery_failed','email_delivery_cancelled') THEN actor_type='system'
    WHEN action IN ('email_change_superseded','email_change_expired') THEN actor_type IN ('public','system')
    ELSE actor_type='public'
  END),
  ADD CHECK (reason_code IS DISTINCT FROM 'ownership_confirmed' OR action='verify_email'),
  ADD CHECK (action<>'verify_email' OR outcome<>'succeeded' OR reason_code IS NOT DISTINCT FROM 'ownership_confirmed');
