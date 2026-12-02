CREATE TABLE palonex_private.staff_access_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor text NOT NULL DEFAULT current_user,
  target_id text NOT NULL,
  module text NOT NULL CHECK (module IN ('staff','operations','insights','products','internhub','connect')),
  action text NOT NULL CHECK (action IN ('role_changed','provisioned','disabled')),
  previous_role text,
  next_role text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX staff_access_audit_target_idx ON palonex_private.staff_access_audit(target_id,id DESC);

CREATE TABLE palonex_private.notification_preference (
  owner_id text NOT NULL REFERENCES palonex_private.identity_user(id) ON DELETE CASCADE,
  module text NOT NULL CHECK (module IN ('internhub','connect')),
  enabled boolean NOT NULL,
  PRIMARY KEY(owner_id,module)
);
CREATE TABLE palonex_private.platform_notification (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id text NOT NULL REFERENCES palonex_private.identity_user(id) ON DELETE CASCADE,
  module text NOT NULL CHECK (module IN ('internhub','connect')),
  resource_id uuid NOT NULL,
  source_id bigint NOT NULL,
  kind text NOT NULL CHECK (kind IN ('activity','interview','meeting','information')),
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz,
  UNIQUE(module,source_id)
);
CREATE INDEX platform_notification_owner_idx ON palonex_private.platform_notification(owner_id,created_at DESC,id DESC);

CREATE TABLE palonex_private.private_document (
  id uuid PRIMARY KEY,
  object_key uuid NOT NULL UNIQUE,
  owner_id text NOT NULL REFERENCES palonex_private.identity_user(id) ON DELETE RESTRICT,
  module text NOT NULL CHECK(module IN ('internhub','connect')),
  resource_id uuid NOT NULL,
  size_bytes integer NOT NULL CHECK(size_bytes BETWEEN 1 AND 5242880),
  sha256 text NOT NULL CHECK(sha256 ~ '^[0-9a-f]{64}$'),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX private_document_owner_idx ON palonex_private.private_document(owner_id);
CREATE TABLE palonex_private.private_document_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  document_id uuid NOT NULL,
  actor_id text NOT NULL,
  actor_kind text NOT NULL CHECK(actor_kind IN ('public','staff')),
  action text NOT NULL CHECK(action IN ('stored','downloaded')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX private_document_audit_resource_idx ON palonex_private.private_document_audit(document_id,id DESC);
