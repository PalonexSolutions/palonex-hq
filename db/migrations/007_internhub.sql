ALTER TABLE palonex_private.admin_staff ADD COLUMN recruitment_role text
  CHECK (recruitment_role IN ('reviewer','manager'));

CREATE TABLE palonex_private.intern_profile (
  candidate_id text PRIMARY KEY REFERENCES palonex_private.identity_user(id) ON DELETE CASCADE,
  education text NOT NULL, institution text NOT NULL, skills text NOT NULL,
  experience text NOT NULL DEFAULT '', location text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Operator-owned references for a future private storage integration. No upload grant.
CREATE TABLE palonex_private.intern_document (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  candidate_id text NOT NULL REFERENCES palonex_private.identity_user(id) ON DELETE CASCADE,
  storage_key uuid NOT NULL UNIQUE,
  UNIQUE(id,candidate_id)
);

CREATE TABLE palonex_private.intern_opportunity (
  slug text PRIMARY KEY CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title text NOT NULL, department text NOT NULL, description text NOT NULL,
  responsibilities text NOT NULL, skills text NOT NULL, eligibility text NOT NULL,
  education text NOT NULL DEFAULT '', duration text NOT NULL, location text NOT NULL DEFAULT '',
  openings smallint CHECK (openings > 0),
  arrangement text NOT NULL CHECK (arrangement IN ('remote','hybrid','on_site')),
  opens_at timestamptz NOT NULL, closes_at timestamptz NOT NULL CHECK (closes_at > opens_at),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','closed','archived')),
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  version integer NOT NULL DEFAULT 1
);
CREATE INDEX intern_opportunity_window_idx ON palonex_private.intern_opportunity(closes_at,slug) WHERE status='published';
CREATE VIEW palonex_private.intern_open_opportunity AS
  SELECT * FROM palonex_private.intern_opportunity
  WHERE status='published' AND opens_at <= now() AND closes_at > now();

CREATE TABLE palonex_private.intern_application (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  candidate_id text NOT NULL REFERENCES palonex_private.identity_user(id) ON DELETE CASCADE,
  opportunity text NOT NULL REFERENCES palonex_private.intern_opportunity(slug),
  profile_snapshot jsonb NOT NULL, statement text NOT NULL DEFAULT '',
  document_id uuid,
  status text NOT NULL DEFAULT 'submitted' CHECK (status IN
    ('submitted','under_review','shortlisted','interview','selected','rejected','withdrawn')),
  reviewer_id text REFERENCES palonex_private.admin_staff(user_id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY(document_id,candidate_id) REFERENCES palonex_private.intern_document(id,candidate_id)
);
CREATE UNIQUE INDEX intern_one_active_application ON palonex_private.intern_application(candidate_id,opportunity)
  WHERE status NOT IN ('withdrawn','rejected');
CREATE INDEX intern_application_candidate_idx ON palonex_private.intern_application(candidate_id,created_at DESC,id DESC);
CREATE INDEX intern_application_staff_idx ON palonex_private.intern_application(created_at DESC,id DESC);

CREATE TABLE palonex_private.intern_interview (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL REFERENCES palonex_private.intern_application(id) ON DELETE CASCADE,
  scheduled_at timestamptz NOT NULL, time_zone text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('video','phone','in_person')),
  details text NOT NULL,
  interviewer_id text REFERENCES palonex_private.admin_staff(user_id) ON DELETE SET NULL,
  state text NOT NULL CHECK (state IN ('draft','invited','completed','cancelled')),
  evaluation text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX intern_interview_active_idx ON palonex_private.intern_interview(application_id)
  WHERE state IN ('draft','invited');

CREATE TABLE palonex_private.intern_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  opportunity text REFERENCES palonex_private.intern_opportunity(slug),
  application_id uuid REFERENCES palonex_private.intern_application(id) ON DELETE CASCADE,
  actor_id text NOT NULL, actor_kind text NOT NULL CHECK(actor_kind IN ('candidate','staff')),
  action text NOT NULL, previous_status text, new_status text,
  candidate_visible boolean NOT NULL DEFAULT false, detail text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((opportunity IS NULL) <> (application_id IS NULL))
);
CREATE INDEX intern_audit_application_idx ON palonex_private.intern_audit(application_id,id DESC);
CREATE INDEX intern_audit_opportunity_idx ON palonex_private.intern_audit(opportunity,id DESC);
