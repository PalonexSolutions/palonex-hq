import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { hashPassword } from "better-auth/crypto";
import pg from "pg";

const dbUrl = process.env.TEST_DATABASE_URL;
const origin = "http://127.0.0.1:3100";
const api = "/api/admin/products";

test("product discovery filters use the published catalog", async ({ page }) => {
  await page.goto("/products");
  await page.getByLabel("Search products").fill("food");
  await page.getByRole("combobox", { name: "Category", exact: true }).selectOption("food-intelligence");
  await page.getByRole("combobox", { name: "Availability" }).selectOption("concept");
  await page.getByRole("button", { name: "Apply filters" }).click();
  await expect(page.getByRole("link", { name: "Explore FoodSnap" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Explore Rentify" })).toHaveCount(0);
  await page.getByRole("link", { name: "Explore FoodSnap" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("FoodSnap");
  await expect(page.getByRole("link", { name: "Open application" })).toHaveCount(0);
});

test("product detail actions fit a tablet viewport", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 900 });
  await page.goto("/products/foodsnap");
  await expect(page.getByRole("link", { name: "Explore the portfolio" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("staff preview and approved product updates respect publication boundaries", async ({ page, context, request }, info) => {
  test.skip(!dbUrl || !process.env.BETTER_AUTH_SECRET, "Requires local PostgreSQL and staff configuration.");
  if (!dbUrl || !["localhost", "127.0.0.1"].includes(new URL(dbUrl).hostname)) throw new Error("Use local PostgreSQL.");
  const db = new pg.Client({ connectionString: dbUrl });
  const id = randomUUID(), slug = `fixture-${id}`, email = `${id}@example.test`, password = randomUUID();
  const name = "Synthetic catalog fixture";
  const body = {
    slug, name, headline: "Synthetic headline", description: "Synthetic product description",
    category: "food-intelligence", motif: "rings", problem: "Synthetic problem",
    solution: "<script>alert(1)</script>", audience: "Synthetic audience", direction: "Synthetic direction",
    capabilities: [{ title: "Synthetic capability", text: "Synthetic description" }],
    use_cases: [{ title: "Synthetic case", text: "Synthetic description" }], use_cases_first: false, published: false, featured: false,
    status: "concept", sort_order: 100, application_url: null, website_url: null, seo_title: null, seo_description: null, version: 0,
  };
  const headers = { Origin: origin };
  await db.connect();
  try {
    expect((await request.post(api, { headers, data: body })).status()).toBe(401);
    await page.goto("/admin/products");
    await expect(page).toHaveURL("/admin/login");
    await db.query('INSERT INTO palonex_private.admin_user (id,name,email,"emailVerified","createdAt","updatedAt") VALUES ($1,$2,$3,true,now(),now())',
      [id, "Catalog Staff", email]);
    await db.query('INSERT INTO palonex_private.admin_account (id,"accountId","providerId","userId",password,"createdAt","updatedAt") VALUES ($1,$2,\'credential\',$2,$3,now(),now())',
      [randomUUID(), id, await hashPassword(password)]);
    await db.query("INSERT INTO palonex_private.admin_staff (user_id) VALUES ($1)", [id]);
    await page.getByLabel("Staff email").fill(email);
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL("/admin");
    expect((await context.request.post(api, { headers, data: body })).status()).toBe(403);
    await db.query("UPDATE palonex_private.admin_staff SET product_role='editor' WHERE user_id=$1", [id]);
    expect((await context.request.post(api, { headers, data: body })).status()).toBe(201);
    expect((await context.request.patch(`${api}/${slug}`, { headers, data: { ...body, version: 1, published: true } })).status()).toBe(403);
    expect((await request.get(`/products/${slug}`)).status()).toBe(404);
    expect(await (await request.get("/sitemap.xml")).text()).not.toContain(slug);

    await page.emulateMedia({ colorScheme: info.project.name === "mobile" ? "light" : "dark" });
    await page.goto(`/admin/products/${slug}`);
    await expect(page.getByRole("heading", { name: `Edit ${name}` })).toBeVisible();
    await page.getByLabel("Headline", { exact: true }).fill("Reviewed synthetic heading");
    await page.getByRole("button", { name: "Save product" }).click();
    await expect(page.getByText("Product saved.")).toBeVisible();
    await page.getByRole("link", { name: "Preview saved page" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(name);
    await expect(page.getByText("Reviewed synthetic heading")).toBeVisible();
    const preview = await context.request.get(`/admin/products/${slug}/preview`);
    expect(preview.headers()["x-robots-tag"]).toContain("noindex");
    expect(preview.headers()["cache-control"]).toContain("no-store");

    await db.query("UPDATE palonex_private.admin_staff SET product_role='publisher' WHERE user_id=$1", [id]);
    const update = (changes: object, source = origin) => context.request.patch(`${api}/${slug}`, {
      headers: { Origin: source }, data: { ...body, version: 2, ...changes },
    });
    expect((await update({ published: true }, "https://elsewhere.example.com")).status()).toBe(403);
    expect((await update({ published: true, application_url: "javascript:alert(1)" })).status()).toBe(400);
    expect((await update({ published: true, application_url: "https://products.example.com/beta" })).status()).toBe(400);
    expect((await update({ published: true, status: "available" })).status()).toBe(409);
    expect((await update({ published: true, seo_title: "Fixture canonical title" })).status()).toBe(200);
    await page.goto(`/products/${slug}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(name);
    await expect(page).toHaveTitle("Fixture canonical title | PaLoNex");
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `https://palonexsolutions.in/products/${slug}`);
    await expect(page.getByText("<script>alert(1)</script>", { exact: true })).toBeVisible();
    await expect(page.locator(".product-story script")).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(await (await request.get("/sitemap.xml")).text()).toContain(slug);
    const audit = await db.query("SELECT count(*)::int AS total FROM palonex_private.product_audit WHERE product_slug=$1", [slug]);
    expect(audit.rows[0].total).toBe(3);
    expect((await update({ published: false, version: 3 })).status()).toBe(200);
    expect((await request.get(`/products/${slug}`)).status()).toBe(404);
    expect(await (await request.get("/sitemap.xml")).text()).not.toContain(slug);
  } finally {
    await db.query("DELETE FROM palonex_private.product_audit WHERE product_slug=$1", [slug]);
    await db.query("DELETE FROM palonex_private.product WHERE slug=$1", [slug]);
    await db.query("DELETE FROM palonex_private.admin_user WHERE id=$1", [id]);
    await db.end();
  }
});
