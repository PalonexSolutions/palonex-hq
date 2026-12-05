-- Run as the production database/schema owner after migrations.
-- Create the two login roles separately without elevated memberships.
BEGIN;
REVOKE ALL ON SCHEMA palonex_private FROM PUBLIC;
GRANT USAGE ON SCHEMA palonex_private TO palonex_runtime, palonex_maintenance;

GRANT SELECT, INSERT ON palonex_private.enquiries TO palonex_runtime;
GRANT UPDATE (status, updated_at, status_changed_at) ON palonex_private.enquiries TO palonex_runtime;
GRANT UPDATE (priority, assigned_to, closure_reason, converted_at) ON palonex_private.enquiries TO palonex_runtime;
GRANT SELECT, INSERT ON palonex_private.enquiry_followup TO palonex_runtime;
GRANT UPDATE (assigned_to, due_at, description, completed_at) ON palonex_private.enquiry_followup TO palonex_runtime;
GRANT SELECT, INSERT, UPDATE ON palonex_private.enquiry_rate_limits, palonex_private.enquiry_notifications TO palonex_runtime;
GRANT SELECT ON palonex_private.admin_user, palonex_private.admin_account, palonex_private.admin_staff TO palonex_runtime;
GRANT SELECT, INSERT, DELETE ON palonex_private.admin_session TO palonex_runtime;
GRANT SELECT, INSERT, UPDATE ON palonex_private.admin_login_limits TO palonex_runtime;
GRANT SELECT, INSERT ON palonex_private.enquiry_notes, palonex_private.enquiry_audit TO palonex_runtime;
GRANT USAGE ON SEQUENCE palonex_private.enquiry_audit_id_seq TO palonex_runtime;

GRANT SELECT, INSERT ON palonex_private.identity_user, palonex_private.identity_account TO palonex_runtime;
GRANT UPDATE (name, "updatedAt", "emailVerified", status) ON palonex_private.identity_user TO palonex_runtime;
GRANT UPDATE (password, "updatedAt") ON palonex_private.identity_account TO palonex_runtime;
GRANT SELECT, INSERT, DELETE ON palonex_private.identity_session, palonex_private.identity_verification TO palonex_runtime;
GRANT SELECT ON palonex_private.identity_role TO palonex_runtime;
GRANT SELECT, INSERT, UPDATE ON palonex_private.identity_rate, palonex_private.identity_mail TO palonex_runtime;
GRANT SELECT, INSERT ON palonex_private.identity_audit TO palonex_runtime;
GRANT USAGE ON SEQUENCE palonex_private.identity_audit_id_seq TO palonex_runtime;
GRANT SELECT, INSERT, UPDATE ON palonex_private.notification_preference TO palonex_runtime;
GRANT SELECT, INSERT ON palonex_private.platform_notification TO palonex_runtime;
GRANT UPDATE (read_at) ON palonex_private.platform_notification TO palonex_runtime;
-- Staff-access audit and private document tables remain operator-only until storage activation.

GRANT SELECT ON palonex_private.connect_public_opportunity TO palonex_runtime;
GRANT SELECT, INSERT, UPDATE ON palonex_private.connect_organization, palonex_private.connect_opportunity TO palonex_runtime;
GRANT SELECT, INSERT ON palonex_private.connect_request, palonex_private.connect_meeting,
  palonex_private.connect_note, palonex_private.connect_update, palonex_private.connect_audit TO palonex_runtime;
GRANT UPDATE (organization, contact, opportunity, payload, status, reviewer_id, submitted_at, first_review_at, decision, updated_at)
  ON palonex_private.connect_request TO palonex_runtime;
GRANT UPDATE (cancelled_at) ON palonex_private.connect_meeting TO palonex_runtime;
GRANT USAGE ON SEQUENCE palonex_private.connect_note_id_seq, palonex_private.connect_update_id_seq,
  palonex_private.connect_audit_id_seq TO palonex_runtime;

GRANT SELECT ON palonex_private.intern_open_opportunity TO palonex_runtime;
GRANT SELECT, INSERT, UPDATE ON palonex_private.intern_profile, palonex_private.intern_opportunity TO palonex_runtime;
GRANT SELECT ON palonex_private.intern_application TO palonex_runtime;
GRANT INSERT (candidate_id, opportunity, profile_snapshot, statement) ON palonex_private.intern_application TO palonex_runtime;
GRANT SELECT, INSERT ON palonex_private.intern_interview, palonex_private.intern_audit TO palonex_runtime;
GRANT UPDATE (status, reviewer_id, updated_at) ON palonex_private.intern_application TO palonex_runtime;
GRANT UPDATE (scheduled_at, time_zone, kind, details, interviewer_id, state, evaluation) ON palonex_private.intern_interview TO palonex_runtime;
GRANT USAGE ON SEQUENCE palonex_private.intern_audit_id_seq TO palonex_runtime;

GRANT SELECT ON palonex_private.product_public, palonex_private.product_destination TO palonex_runtime;
GRANT SELECT, INSERT, UPDATE ON palonex_private.product, palonex_private.product_category TO palonex_runtime;
GRANT SELECT, INSERT ON palonex_private.product_audit TO palonex_runtime;

GRANT SELECT ON palonex_private.insight_public TO palonex_runtime;
GRANT SELECT, INSERT, UPDATE ON palonex_private.insight_article, palonex_private.insight_category TO palonex_runtime;
GRANT SELECT, INSERT ON palonex_private.insight_audit TO palonex_runtime;

GRANT DELETE ON palonex_private.enquiries, palonex_private.enquiry_rate_limits, palonex_private.admin_login_limits,
  palonex_private.admin_session, palonex_private.identity_rate, palonex_private.identity_session,
  palonex_private.identity_verification, palonex_private.identity_mail TO palonex_maintenance;
GRANT SELECT (created_at) ON palonex_private.enquiries TO palonex_maintenance;
GRANT SELECT (window_start) ON palonex_private.enquiry_rate_limits, palonex_private.admin_login_limits,
  palonex_private.identity_rate TO palonex_maintenance;
GRANT SELECT ("expiresAt") ON palonex_private.admin_session, palonex_private.identity_session,
  palonex_private.identity_verification TO palonex_maintenance;
GRANT SELECT (expires_at) ON palonex_private.identity_mail TO palonex_maintenance;

GRANT UPDATE (reset_required, reset_generation, email, email_version, lifecycle_version, deleted_at, deleted_by) ON palonex_private.identity_user TO palonex_runtime;
GRANT UPDATE (reauthenticated_at) ON palonex_private.admin_session TO palonex_runtime;
GRANT SELECT, INSERT ON palonex_private.account_security_audit TO palonex_runtime;

ALTER ROLE palonex_runtime SET statement_timeout = '5s';
ALTER ROLE palonex_maintenance SET statement_timeout = '60s';
COMMIT;
