ALTER TABLE palonex_private.admin_staff ADD COLUMN operations_role text
  CHECK (operations_role IN ('agent','manager'));

ALTER TABLE palonex_private.enquiries
  DROP CONSTRAINT enquiries_status_check,
  ADD CHECK (status IN ('NEW','REVIEWING','QUALIFIED','IN_PROGRESS','CONVERTED','CLOSED','SPAM','RESOLVED','ARCHIVED')),
  ADD COLUMN priority text NOT NULL DEFAULT 'NORMAL' CHECK (priority IN ('LOW','NORMAL','HIGH','URGENT')),
  ADD COLUMN assigned_to text REFERENCES palonex_private.admin_staff(user_id) ON DELETE SET NULL,
  ADD COLUMN closure_reason text CHECK (char_length(closure_reason) BETWEEN 1 AND 500),
  ADD COLUMN converted_at timestamptz;

CREATE INDEX enquiries_assigned_created_idx ON palonex_private.enquiries (assigned_to, created_at DESC, id DESC);
CREATE INDEX enquiries_priority_created_idx ON palonex_private.enquiries (priority, created_at DESC, id DESC);

ALTER TABLE palonex_private.enquiry_audit
  DROP CONSTRAINT enquiry_audit_action_check,
  DROP CONSTRAINT enquiry_audit_previous_status_check,
  DROP CONSTRAINT enquiry_audit_new_status_check,
  DROP CONSTRAINT enquiry_audit_check,
  ADD CHECK (action IN ('status_changed','note_added','priority_changed','assignment_changed',
                       'followup_scheduled','followup_updated','followup_completed')),
  ADD CHECK (previous_status IN ('NEW','REVIEWING','QUALIFIED','IN_PROGRESS','CONVERTED','CLOSED','SPAM','RESOLVED','ARCHIVED')),
  ADD CHECK (new_status IN ('NEW','REVIEWING','QUALIFIED','IN_PROGRESS','CONVERTED','CLOSED','SPAM','RESOLVED','ARCHIVED')),
  ADD CHECK (
    (action='status_changed' AND previous_status IS NOT NULL AND new_status IS NOT NULL AND previous_status <> new_status)
    OR (action<>'status_changed' AND previous_status IS NULL AND new_status IS NULL)
  ),
  ADD COLUMN detail text CHECK (char_length(detail) <= 500);

CREATE TABLE palonex_private.enquiry_followup (
  id uuid PRIMARY KEY,
  enquiry_id uuid NOT NULL REFERENCES palonex_private.enquiries(id) ON DELETE CASCADE,
  assigned_to text REFERENCES palonex_private.admin_staff(user_id) ON DELETE SET NULL,
  due_at timestamptz NOT NULL,
  description text NOT NULL CHECK (char_length(description) BETWEEN 1 AND 1000),
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);

CREATE INDEX enquiry_followup_enquiry_idx ON palonex_private.enquiry_followup (enquiry_id, due_at, id);
CREATE INDEX enquiry_followup_pending_idx ON palonex_private.enquiry_followup (due_at, id) WHERE completed_at IS NULL;
CREATE INDEX enquiry_followup_created_idx ON palonex_private.enquiry_followup (created_at);
CREATE INDEX enquiry_audit_activity_idx ON palonex_private.enquiry_audit (created_at DESC, id DESC);
