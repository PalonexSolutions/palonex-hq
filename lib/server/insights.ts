import "server-only";
import { getDatabase, transaction } from "./database.ts";
import { HttpError } from "./http.ts";
import { validateInsightCover } from "./insight-media.ts";
import type { ArticleInput, PublishingRole, Status, ListingFilters } from "../../features/insights/schema.ts";

export type PublicArticle = Pick<ArticleInput, "slug" | "title" | "excerpt" | "body" | "author" | "category" | "tags" | "cover" | "cover_alt" | "featured"> & {
  id: string; category_name: string; publication_at: Date; updated_at: Date;
};
export type Article = Omit<PublicArticle, "category_name" | "publication_at"> & {
  publication_at: Date | null; owner_id: string; status: Status; version: number;
};
export type Category = { slug: string; name: string };
type Staff = { id: string; role: PublishingRole };
const publicView = "palonex_private.insight_public";
const articleTable = "palonex_private.insight_article";

export async function listInsights(filters: ListingFilters, featured = false) {
  const size = featured ? 1 : 9;
  const result = await getDatabase().query<Omit<PublicArticle, "body">>(`
    SELECT id, slug, title, excerpt, author, category, category_name, tags, cover, cover_alt, featured, publication_at, updated_at
    FROM ${publicView}
    WHERE ($1::text = '' OR to_tsvector('simple', title || ' ' || excerpt || ' ' || body) @@ plainto_tsquery('simple', $1))
      AND ($2::text IS NULL OR category = $2)
      AND ($3::text IS NULL OR tags @> ARRAY[$3]::text[])
      AND (NOT $4 OR featured)
    ORDER BY publication_at DESC, id DESC LIMIT $5 OFFSET $6
  `, [filters.q, filters.category, filters.tag, featured, size + 1, (filters.page - 1) * size]);
  return { articles: result.rows.slice(0, size), more: result.rows.length > size };
}

export async function publicInsight(slug: string) {
  const { rows } = await getDatabase().query<PublicArticle>(`SELECT * FROM ${publicView} WHERE slug = $1`, [slug]);
  return rows[0];
}

export async function publicInsightSlugs() {
  const { rows } = await getDatabase().query<{ slug: string; updated_at: Date }>(
    `SELECT slug, updated_at FROM ${publicView} ORDER BY publication_at DESC, id DESC LIMIT 49000`,
  );
  return rows;
}

export async function insightCategories() {
  const { rows } = await getDatabase().query<Category>(
    "SELECT slug, name FROM palonex_private.insight_category ORDER BY name, slug",
  );
  return rows;
}

export async function publishingStaff(id: string): Promise<Staff> {
  const { rows } = await getDatabase().query<{ publishing_role: PublishingRole | null }>(
    "SELECT publishing_role FROM palonex_private.admin_staff WHERE user_id = $1 AND enabled", [id],
  );
  if (!rows[0]?.publishing_role) throw new HttpError(403, "Publishing access is required.");
  return { id, role: rows[0].publishing_role };
}

export async function updateCategory(actor: Staff, category: Category) {
  if (actor.role !== "administrator") throw new HttpError(403, "Publishing administrator access is required.");
  await getDatabase().query(`
    INSERT INTO palonex_private.insight_category (slug, name) VALUES ($1, $2)
    ON CONFLICT (slug) DO UPDATE SET name = excluded.name
  `, [category.slug, category.name]);
}

export async function adminInsights(actor: Staff, page: number) {
  const scope = actor.role === "writer" ? actor.id : null;
  const [list, counts] = await Promise.all([
    getDatabase().query<Pick<Article, "id" | "title" | "status" | "updated_at">>(`
      SELECT id, title, CASE WHEN status='scheduled' AND publication_at <= now() THEN 'published' ELSE status END AS status, updated_at
      FROM ${articleTable} WHERE ($1::text IS NULL OR owner_id=$1)
      ORDER BY updated_at DESC, id DESC LIMIT 21 OFFSET $2`, [scope, (page - 1) * 20]),
    getDatabase().query<{ status: Status; count: number }>(`
      SELECT CASE WHEN status='scheduled' AND publication_at <= now() THEN 'published' ELSE status END AS status,
        count(*)::int AS count FROM ${articleTable} WHERE ($1::text IS NULL OR owner_id=$1) GROUP BY 1`, [scope]),
  ]);
  return { articles: list.rows.slice(0, 20), more: list.rows.length > 20, counts: counts.rows };
}

export async function adminInsight(actor: Staff, id: string) {
  const { rows } = await getDatabase().query<Article>(
    `SELECT * FROM ${articleTable} WHERE id=$1 AND ($2::text IS NULL OR owner_id=$2)`,
    [id, actor.role === "writer" ? actor.id : null],
  );
  return rows[0];
}

export async function saveInsight(actor: Staff, id: string, input: ArticleInput) {
  await validateInsightCover(input.cover);
  try {
    return await transaction(async client => {
      const { rows: [existing] } = await client.query<Article>(`SELECT * FROM ${articleTable} WHERE id=$1 FOR UPDATE`, [id]);
      if (actor.role === "writer" && (existing && existing.owner_id !== actor.id)) throw new HttpError(404, "Article not found.");
      if (actor.role === "writer" && ((existing && existing.status !== "draft") || !["save", "review"].includes(input.action) || input.featured)) {
        throw new HttpError(403, "Writers can edit their drafts and submit them for review.");
      }
      if ((existing?.version ?? 0) !== input.version) throw new HttpError(409, "Article changed. Reload before saving.");
      if (!existing && input.action !== "save") throw new HttpError(409, "Save a draft first.");
      if (existing?.publication_at && existing.slug !== input.slug) throw new HttpError(409, "The slug is locked after scheduling or publication.");
      const current = existing?.status ?? "draft";
      let status = current;
      let publication = existing?.publication_at ?? null;
      if (input.action === "review") {
        if (current !== "draft") throw new HttpError(409, "Only drafts can be submitted for review.");
        status = "in_review";
      } else if (input.action === "publish") {
        if (current === "archived") throw new HttpError(409, "Archived articles cannot be republished.");
        status = "published";
        if (!publication || publication > new Date()) publication = new Date();
      } else if (input.action === "schedule") {
        if (!["draft", "in_review", "scheduled"].includes(current) || (publication && publication <= new Date())) {
          throw new HttpError(409, "Only unpublished articles can be scheduled.");
        }
        publication = input.publication_at ? new Date(input.publication_at) : null;
        if (!publication || publication <= new Date()) throw new HttpError(400, "Choose a future publication time.");
        status = "scheduled";
      } else if (input.action === "archive") {
        status = "archived";
      }
      if (current === "archived") throw new HttpError(409, "Archived articles are read-only.");

      const { rows: [saved] } = await client.query<{ version: number }>(`
        INSERT INTO ${articleTable}
          (id, slug, title, excerpt, body, author, owner_id, category, tags, cover, cover_alt, featured, status, publication_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
        ON CONFLICT (id) DO UPDATE SET slug=excluded.slug, title=excluded.title, excerpt=excluded.excerpt,
          body=excluded.body, author=excluded.author, category=excluded.category, tags=excluded.tags,
          cover=excluded.cover, cover_alt=excluded.cover_alt, featured=excluded.featured,
          status=excluded.status, publication_at=excluded.publication_at, updated_at=now(), version=${articleTable}.version+1
        WHERE ${articleTable}.version=$15 RETURNING version
      `, [id, input.slug, input.title, input.excerpt, input.body, input.author, actor.id, input.category,
        input.tags, input.cover, input.cover_alt, input.featured, status, publication, input.version]);
      if (!saved) throw new HttpError(409, "Article changed. Reload before saving.");
      await client.query(`INSERT INTO palonex_private.insight_audit (article_id, actor_id, action, previous_status, next_status)
        VALUES ($1,$2,$3,$4,$5)`, [id, actor.id, existing ? input.action === "save" ? "updated" : input.action : "created", existing?.status ?? null, status]);
      return saved;
    });
  } catch (error) {
    const code = (error as { code?: string } | null)?.code;
    if (code === "23505") throw new HttpError(409, "That slug is already in use.");
    if (code === "23503") throw new HttpError(400, "Select an existing category.");
    throw error;
  }
}

export async function insightAudit(id: string) {
  const { rows } = await getDatabase().query<{ id: string; actor_id: string; action: string; next_status: Status; created_at: Date }>(
    "SELECT id, actor_id, action, next_status, created_at FROM palonex_private.insight_audit WHERE article_id=$1 ORDER BY created_at DESC, id DESC LIMIT 20",
    [id],
  );
  return rows;
}
