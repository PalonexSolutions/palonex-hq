-- Keep the original target, actor, and timestamp when an owner separately purges an account.
ALTER TABLE palonex_private.identity_audit DROP CONSTRAINT identity_audit_user_id_fkey;

ALTER TABLE palonex_private.account_security_audit
  DROP CONSTRAINT account_security_audit_action_check,
  ADD CHECK (action IN ('revoke_sessions','require_password_reset','complete_password_reset',
    'send_password_reset','resend_verification','verify_email','email_change_requested',
    'email_change_superseded','email_change_expired','email_change_completed','old_address_notice_queued',
    'email_delivery_failed','email_delivery_cancelled','suspend','reactivate','soft_delete','recover',
    'suspend_initiated','reactivate_initiated','soft_delete_initiated','recover_completed','recover_denied',
    'lifecycle_links_invalidated','lifecycle_notice_queued','lifecycle_notice_cancelled','lifecycle_notice_failed',
    'public_sign_in','profile_updated','self_email_verified'));

CREATE INDEX identity_verification_owner_idx ON palonex_private.identity_verification (value);

ALTER TABLE palonex_private.admin_staff ADD COLUMN recovery_authorization_version bigint NOT NULL DEFAULT 0;

CREATE FUNCTION palonex_private.advance_staff_recovery_authorization()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  NEW.recovery_authorization_version := OLD.recovery_authorization_version + 1;
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION palonex_private.advance_staff_recovery_authorization() FROM PUBLIC;

CREATE TRIGGER staff_recovery_authorization_changed
BEFORE UPDATE OF enabled, account_role ON palonex_private.admin_staff
FOR EACH ROW
WHEN (OLD.enabled IS DISTINCT FROM NEW.enabled OR OLD.account_role IS DISTINCT FROM NEW.account_role)
EXECUTE FUNCTION palonex_private.advance_staff_recovery_authorization();
