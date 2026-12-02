ALTER TABLE palonex_private.admin_staff ADD COLUMN connect_role text CHECK (connect_role IN ('viewer','reviewer','manager'));
CREATE TABLE palonex_private.connect_organization (
  owner_id text PRIMARY KEY REFERENCES palonex_private.identity_user(id) ON DELETE CASCADE,
  name text NOT NULL, kind text NOT NULL, website text NOT NULL, location text NOT NULL, description text NOT NULL
);
CREATE TABLE palonex_private.connect_opportunity (
  slug text PRIMARY KEY, title text NOT NULL, kind text NOT NULL, description text NOT NULL, eligibility text NOT NULL,
  status text NOT NULL CHECK(status IN ('draft','published','closed')), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE VIEW palonex_private.connect_public_opportunity AS
  SELECT slug,title,kind,description,eligibility,updated_at FROM palonex_private.connect_opportunity WHERE status='published';
CREATE TABLE palonex_private.connect_request (
  id uuid PRIMARY KEY, owner_id text NOT NULL REFERENCES palonex_private.identity_user(id) ON DELETE CASCADE,
  organization jsonb, contact jsonb, opportunity text REFERENCES palonex_private.connect_opportunity(slug),
  payload jsonb NOT NULL, status text NOT NULL DEFAULT 'draft' CHECK(status IN
    ('draft','submitted','under_review','discussion','accepted','declined','withdrawn','closed')),
  reviewer_id text REFERENCES palonex_private.admin_staff(user_id) ON DELETE SET NULL,
  submitted_at timestamptz, first_review_at timestamptz, decision text CHECK(decision IN ('accepted','declined')),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX connect_request_owner_idx ON palonex_private.connect_request(owner_id,updated_at DESC,id);
CREATE INDEX connect_request_submitted_idx ON palonex_private.connect_request(submitted_at DESC,id) WHERE submitted_at IS NOT NULL;
CREATE TABLE palonex_private.connect_update (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  request_id uuid NOT NULL REFERENCES palonex_private.connect_request(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK(kind IN ('message','information_requested','response','status','meeting','meeting_cancelled')),
  body text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE palonex_private.connect_note (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  request_id uuid NOT NULL REFERENCES palonex_private.connect_request(id) ON DELETE CASCADE,
  actor_id text NOT NULL, body text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE palonex_private.connect_meeting (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES palonex_private.connect_request(id) ON DELETE CASCADE,
  scheduled_at timestamptz NOT NULL, zone text NOT NULL, kind text NOT NULL CHECK(kind IN ('phone','video','in_person')),
  details text NOT NULL, cancelled_at timestamptz
);
CREATE UNIQUE INDEX connect_meeting_active_idx ON palonex_private.connect_meeting(request_id) WHERE cancelled_at IS NULL;
CREATE TABLE palonex_private.connect_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  request_id uuid REFERENCES palonex_private.connect_request(id) ON DELETE CASCADE,
  opportunity text REFERENCES palonex_private.connect_opportunity(slug),
  actor_id text NOT NULL, actor_kind text NOT NULL CHECK(actor_kind IN ('applicant','staff')),
  action text NOT NULL, previous_status text, next_status text, created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((request_id IS NULL) <> (opportunity IS NULL))
);
CREATE INDEX connect_update_request_idx ON palonex_private.connect_update(request_id,id DESC);
CREATE INDEX connect_note_request_idx ON palonex_private.connect_note(request_id,id DESC);
CREATE INDEX connect_audit_request_idx ON palonex_private.connect_audit(request_id,id DESC);
