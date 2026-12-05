ALTER TABLE palonex_private.identity_user
  DROP CONSTRAINT identity_user_status_check,
  ADD COLUMN lifecycle_version integer NOT NULL DEFAULT 0 CHECK (lifecycle_version >= 0),
  ADD COLUMN deleted_at timestamptz,
  ADD COLUMN deleted_by text,
  ADD CHECK (status IN ('active','suspended','soft_deleted')),
  ADD CHECK ((status='soft_deleted')=(deleted_at IS NOT NULL AND deleted_by IS NOT NULL)),
  ADD CHECK ((deleted_at IS NULL)=(deleted_by IS NULL));

ALTER TABLE palonex_private.admin_staff
  DROP CONSTRAINT admin_staff_account_role_check,
  ADD CHECK (account_role IN ('manager','security','email','lifecycle'));

ALTER TABLE palonex_private.identity_audit
  DROP CONSTRAINT identity_audit_previous_status_check,
  DROP CONSTRAINT identity_audit_new_status_check,
  ADD CHECK (previous_status IN ('active','suspended')),
  ADD CHECK (new_status IN ('active','suspended','soft_deleted'));

ALTER TABLE palonex_private.identity_mail
  DROP CONSTRAINT identity_mail_kind_check,
  ADD COLUMN lifecycle_version integer CHECK (lifecycle_version >= 0),
  ADD CHECK (kind IN ('verify','reset','change','change_notice','changed_old','changed_new','verified_notice',
    'lifecycle_suspended','lifecycle_active','lifecycle_deleted','lifecycle_recovery')),
  ADD CHECK ((kind LIKE 'lifecycle_%')=(lifecycle_version IS NOT NULL));

ALTER TABLE palonex_private.account_security_audit
  DROP CONSTRAINT account_security_audit_action_check,
  DROP CONSTRAINT account_security_audit_check1,
  ADD CHECK (action IN ('revoke_sessions','require_password_reset','complete_password_reset',
    'send_password_reset','resend_verification','verify_email','email_change_requested',
    'email_change_superseded','email_change_expired','email_change_completed','old_address_notice_queued',
    'email_delivery_failed','email_delivery_cancelled','suspend','reactivate','soft_delete','recover',
    'suspend_initiated','reactivate_initiated','soft_delete_initiated','recover_completed','recover_denied',
    'lifecycle_links_invalidated','lifecycle_notice_queued','lifecycle_notice_cancelled','lifecycle_notice_failed')),
  ADD CHECK (CASE
    WHEN action IN ('revoke_sessions','require_password_reset','send_password_reset','resend_verification','verify_email',
      'suspend','reactivate','soft_delete','recover','suspend_initiated','reactivate_initiated','soft_delete_initiated')
      THEN actor_type='staff'
    WHEN action IN ('email_delivery_failed','email_delivery_cancelled','lifecycle_links_invalidated',
      'lifecycle_notice_queued','lifecycle_notice_cancelled','lifecycle_notice_failed','recover_denied') THEN actor_type='system'
    WHEN action IN ('email_change_superseded','email_change_expired') THEN actor_type IN ('public','system')
    ELSE actor_type='public'
  END);
