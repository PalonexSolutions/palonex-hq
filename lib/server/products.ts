import "server-only";
import type { PoolClient } from "pg";
import { destinationURL, productTransitions, type Product, type ProductInput, type ProductRole } from "../../features/products/schema.ts";
import { getDatabase, transaction } from "./database.ts";
import { HttpError } from "./http.ts";

const table = "palonex_private.product";
const publicView = "palonex_private.product_public";
type Category = { slug: string; name: string };
export type ManagedProduct = ProductInput & { category_name: string; updated_at: Date };
export type ProductActor = { id: string; role: ProductRole };

export async function publicProducts() {
  const { rows } = await getDatabase().query<Product>(`SELECT * FROM ${publicView} ORDER BY sort_order, slug`);
  return rows;
}

export async function publicProduct(slug: string) {
  const { rows } = await getDatabase().query<Product>(`SELECT * FROM ${publicView} WHERE slug=$1`, [slug]);
  return rows[0];
}

export async function productCategories() {
  return (await getDatabase().query<Category>("SELECT slug, name FROM palonex_private.product_category ORDER BY name, slug")).rows;
}

export async function productRole(id: string) {
  const { rows } = await getDatabase().query<{ product_role: ProductRole | null }>(
    "SELECT product_role FROM palonex_private.admin_staff WHERE user_id=$1 AND enabled", [id]);
  return rows[0]?.product_role ?? null;
}

export async function productStaff(id: string): Promise<ProductActor> {
  const role = await productRole(id);
  if (!role) throw new HttpError(403, "Product management access is required.");
  return { id, role };
}

export async function productsForStaff(actor: ProductActor) {
  const { rows } = await getDatabase().query<Pick<ManagedProduct, "slug" | "name" | "status" | "published" | "updated_at">>(
    `SELECT slug, name, status, published, updated_at FROM ${table}
     WHERE $1 OR NOT published ORDER BY sort_order, slug`, [actor.role === "publisher"]);
  return rows;
}

export async function productForStaff(actor: ProductActor, slug: string) {
  const { rows } = await getDatabase().query<ManagedProduct>(`
    SELECT p.*, c.name AS category_name FROM ${table} p
    JOIN palonex_private.product_category c ON c.slug=p.category
    WHERE p.slug=$1 AND ($2 OR NOT p.published)`, [slug, actor.role === "publisher"]);
  return rows[0];
}

export async function productActivity(slug: string) {
  return (await getDatabase().query<{ id: string; action: string; created_at: Date }>(
    "SELECT id, action, created_at FROM palonex_private.product_audit WHERE product_slug=$1 ORDER BY created_at DESC, id DESC LIMIT 20",
    [slug])).rows;
}

export async function approvedDestinations(slug: string) {
  return (await getDatabase().query<{ url: string }>(
    "SELECT url FROM palonex_private.product_destination WHERE product_slug=$1 AND active ORDER BY url", [slug])).rows.map(row => row.url);
}

async function audit(client: PoolClient, slug: string | null, actor: string, action: string, details: object) {
  await client.query("INSERT INTO palonex_private.product_audit (product_slug,actor_id,action,details) VALUES ($1,$2,$3,$4)",
    [slug, actor, action, details]);
}

export async function saveProduct(actor: ProductActor, input: ProductInput) {
  try {
    return await transaction(async client => {
      const { rows: [previous] } = await client.query<ManagedProduct>(`SELECT * FROM ${table} WHERE slug=$1 FOR UPDATE`, [input.slug]);
      if (actor.role === "editor" && previous?.published) throw new HttpError(404, "Product not found.");
      if ((previous?.version ?? 0) !== input.version) throw new HttpError(409, "The product changed. Reload before saving.");
      if (actor.role === "editor" && (input.published || input.featured !== (previous?.featured ?? false) ||
        input.status !== (previous?.status ?? "concept") || input.sort_order !== (previous?.sort_order ?? 100) ||
        input.application_url !== (previous?.application_url ?? null) || input.website_url !== (previous?.website_url ?? null))) throw new HttpError(403, "A product publisher must approve lifecycle, placement and links.");
      if (!previous && (input.published || input.status !== "concept")) throw new HttpError(409, "Create a private concept first.");
      if (previous && previous.status !== input.status && !productTransitions[previous.status].includes(input.status)) {
        throw new HttpError(409, "Invalid product lifecycle transition.");
      }
      if (input.status === "discontinued" && input.featured) throw new HttpError(400, "Remove featured placement for a discontinued product.");
      if (input.published && ["beta", "available"].includes(input.status) && !input.application_url) {
        throw new HttpError(400, "A public beta or available product needs an approved application URL.");
      }
      // Operator destination approval and revocation also lock this product row.
      const destinations = [
        input.application_url !== previous?.application_url || (input.published && ["beta", "available"].includes(input.status))
          ? input.application_url : null,
        input.website_url !== previous?.website_url ? input.website_url : null,
      ].filter((url): url is string => url !== null);
      if (destinations.length && actor.role === "publisher") {
        const result = await client.query<{ url: string }>(`
          SELECT url FROM palonex_private.product_destination WHERE product_slug=$1 AND url=ANY($2::text[]) AND active`,
        [input.slug, destinations]);
        if (destinations.some(url => !result.rows.some(row => row.url === url))) {
          throw new HttpError(400, "Choose destinations approved by the platform operator.");
        }
      }

      const { rows: [saved] } = await client.query<{ version: number }>(`
        INSERT INTO ${table}
          (slug,name,category,description,headline,motif,problem,solution,audience,capabilities,use_cases,use_cases_first,
           direction,status,published,featured,sort_order,application_url,website_url,seo_title,seo_description)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21)
        ON CONFLICT (slug) DO UPDATE SET name=excluded.name, category=excluded.category, description=excluded.description,
          headline=excluded.headline, motif=excluded.motif, problem=excluded.problem, solution=excluded.solution,
          audience=excluded.audience, capabilities=excluded.capabilities, use_cases=excluded.use_cases,
          use_cases_first=excluded.use_cases_first, direction=excluded.direction, status=excluded.status, published=excluded.published,
          featured=excluded.featured, sort_order=excluded.sort_order, application_url=excluded.application_url,
          website_url=excluded.website_url, seo_title=excluded.seo_title, seo_description=excluded.seo_description,
          updated_at=now(), version=${table}.version+1
        WHERE ${table}.version=$22 RETURNING version
      `, [input.slug, input.name, input.category, input.description, input.headline, input.motif, input.problem, input.solution,
        input.audience, JSON.stringify(input.capabilities), JSON.stringify(input.use_cases), input.use_cases_first, input.direction,
        input.status, input.published, input.featured, input.sort_order, input.application_url, input.website_url,
        input.seo_title, input.seo_description, input.version]);
      if (!saved) throw new HttpError(409, "That product slug already exists or the product has changed.");
      await audit(client, input.slug, actor.id, previous ? "updated" : "created", {
        previousStatus: previous?.status ?? null, status: input.status, previousPublic: previous?.published ?? false,
        public: input.published, featured: input.featured, destinationsChanged:
          (previous?.application_url ?? null) !== input.application_url || (previous?.website_url ?? null) !== input.website_url,
      });
      return saved;
    });
  } catch (error) {
    if ((error as { code?: string } | null)?.code === "23503") throw new HttpError(400, "Choose an existing category.");
    throw error;
  }
}

export async function saveProductCategory(actor: ProductActor, category: Category) {
  if (actor.role !== "publisher") throw new HttpError(403, "Product publisher access is required.");
  await transaction(async client => {
    const inserted = await client.query(`
      INSERT INTO palonex_private.product_category (slug,name) VALUES ($1,$2)
      ON CONFLICT (slug) DO NOTHING`, [category.slug, category.name]);
    if (!inserted.rowCount) await client.query(
      "UPDATE palonex_private.product_category SET name=$2 WHERE slug=$1", [category.slug, category.name]);
    await audit(client, null, actor.id, inserted.rowCount ? "category_created" : "category_updated", { category: category.slug });
  });
}

export async function updateDestination(pool: ReturnType<typeof getDatabase>, actor: string, slug: string, url: string, active: boolean) {
  const destination = destinationURL.safeParse(url);
  if (!destination.success) throw new HttpError(400, "Invalid product destination.");
  await transaction(async client => {
    const result = await client.query(`SELECT slug FROM ${table} WHERE slug=$1 FOR UPDATE`, [slug]);
    if (!result.rowCount) throw new HttpError(404, "Product not found.");
    let movedToMaintenance = false;
    if (active) {
      await client.query(`INSERT INTO palonex_private.product_destination (product_slug,url) VALUES ($1,$2)
        ON CONFLICT (product_slug,url) DO UPDATE SET active=true, updated_at=now()`, [slug, url]);
    } else {
      const revoked = await client.query(`UPDATE palonex_private.product_destination SET active=false, updated_at=now()
        WHERE product_slug=$1 AND url=$2 AND active`, [slug, url]);
      if (!revoked.rowCount) throw new HttpError(404, "Active destination not found.");
      const suspended = await client.query(`UPDATE ${table} SET status='maintenance', updated_at=now(), version=version+1
        WHERE slug=$1 AND application_url=$2 AND published AND status IN ('beta','available')`, [slug, url]);
      movedToMaintenance = Boolean(suspended.rowCount);
    }
    await audit(client, slug, actor, active ? "destination_approved" : "destination_revoked", { host: new URL(url).hostname, movedToMaintenance });
  }, pool);
}

export async function getPublicProductSlugs() {
  return (await getDatabase().query<Pick<Product, "slug" | "updated_at">>(`
    SELECT slug, updated_at FROM ${publicView} ORDER BY sort_order, slug LIMIT 49000`)).rows;
}

export async function featuredProducts() {
  if (!process.env.DATABASE_URL) return [];
  try {
    return (await getDatabase().query<Product>(`SELECT * FROM ${publicView} WHERE featured ORDER BY sort_order, slug LIMIT 3`)).rows;
  } catch {
    console.error(JSON.stringify({ event: "products.home_catalog_unavailable" }));
    return [];
  }
}
