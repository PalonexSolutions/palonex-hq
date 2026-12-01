ALTER TABLE palonex_private.admin_staff ADD COLUMN publishing_role text
  CHECK (publishing_role IN ('writer', 'editor', 'administrator'));

CREATE TABLE palonex_private.insight_category (
  slug text PRIMARY KEY CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text NOT NULL
);

CREATE TABLE palonex_private.insight_article (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title text NOT NULL,
  excerpt text NOT NULL,
  body text NOT NULL,
  author text NOT NULL,
  owner_id text NOT NULL,
  category text NOT NULL REFERENCES palonex_private.insight_category(slug),
  tags text[] NOT NULL DEFAULT '{}',
  cover text NOT NULL DEFAULT '',
  cover_alt text NOT NULL DEFAULT '',
  featured boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','in_review','scheduled','published','archived')),
  publication_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  version integer NOT NULL DEFAULT 1,
  CHECK (status NOT IN ('published','scheduled') OR publication_at IS NOT NULL)
);
CREATE INDEX insight_publication_idx ON palonex_private.insight_article (publication_at DESC, id DESC)
  WHERE status IN ('published','scheduled');
CREATE INDEX insight_category_idx ON palonex_private.insight_article (category, publication_at DESC);
CREATE INDEX insight_tags_idx ON palonex_private.insight_article USING gin (tags);

CREATE VIEW palonex_private.insight_public AS
SELECT a.id, a.slug, a.title, a.excerpt, a.body, a.author, a.category, c.name AS category_name,
       a.tags, a.cover, a.cover_alt, a.featured, a.publication_at, a.updated_at
FROM palonex_private.insight_article a JOIN palonex_private.insight_category c ON c.slug = a.category
WHERE a.status IN ('published','scheduled') AND a.publication_at <= now();

CREATE TABLE palonex_private.insight_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  article_id uuid NOT NULL REFERENCES palonex_private.insight_article(id),
  actor_id text NOT NULL,
  action text NOT NULL,
  previous_status text,
  next_status text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX insight_audit_article_idx ON palonex_private.insight_audit (article_id, created_at DESC);

INSERT INTO palonex_private.insight_category (slug, name) VALUES
  ('ai','Artificial Intelligence & Machine Learning'),
  ('engineering','Engineering & Development'),
  ('research','Research & Innovation'),
  ('product-updates','Product Updates'),
  ('company-news','Company News'),
  ('technology','Technology Insights');

CREATE INDEX insight_search_idx ON palonex_private.insight_article USING gin
  (to_tsvector('simple', title || ' ' || excerpt || ' ' || body))
  WHERE status IN ('published','scheduled');
