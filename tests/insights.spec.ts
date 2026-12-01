import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { hashPassword } from "better-auth/crypto";
import pg from "pg";

const url = process.env.TEST_DATABASE_URL;
const origin = "http://127.0.0.1:3100";
const api = "/api/admin/insights";
test.skip(!url || !process.env.BETTER_AUTH_SECRET, "Requires local migrated PostgreSQL and staff configuration.");

test("staff workflow and public disclosure boundaries", async ({ page, context, request }, info) => {
  if (!url || !["localhost", "127.0.0.1"].includes(new URL(url).hostname)) throw new Error("Use local PostgreSQL.");
  const db = new pg.Client({ connectionString: url });
  const key = randomUUID();
  const email = `${key}@example.test`;
  const slug = `browser-${key}`;
  const title = `Publishing fixture ${key}`;
  const password = randomUUID();
  const theme = info.project.name === "mobile" ? "light" : "dark";
  const headers = { Origin: origin };
  const data = {
    title, slug, excerpt: "Publishing browser test excerpt", author: "Fixture author", category: "engineering",
    tags: [slug], cover: "", cover_alt: "", featured: false, version: 0, action: "save",
    body: "## Fixture heading\n\n<script>alert(1)</script>\n\n[Unsafe](javascript:alert%281%29)\n\n```ts\nconst fixture = 1;\n```",
  };
  await db.connect();
  try {
    expect((await request.post(api, { headers, data })).status()).toBe(401);
    await page.goto("/admin/insights");
    await expect(page).toHaveURL("/admin/login");
    await db.query('INSERT INTO palonex_private.admin_user (id,name,email,"emailVerified","createdAt","updatedAt") VALUES ($1,$2,$3,true,now(),now())', [key, "Publishing fixture", email]);
    await db.query('INSERT INTO palonex_private.admin_account (id,"accountId","providerId","userId",password,"createdAt","updatedAt") VALUES ($1,$2,\'credential\',$2,$3,now(),now())', [randomUUID(), key, await hashPassword(password)]);
    await db.query("INSERT INTO palonex_private.admin_staff (user_id, publishing_role) VALUES ($1,'writer')", [key]);
    await page.getByLabel("Staff email").fill(email);
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL("/admin");
    await page.emulateMedia({ colorScheme: theme });
    await page.goto("/admin/insights/new");
    await expect(page.getByRole("heading", { name: "New article" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.getByLabel("Title").fill(data.title);
    await page.getByLabel("Slug", { exact: true }).fill(slug);
    await page.getByLabel("Summary").fill(data.excerpt);
    await page.getByLabel("Public author name").fill(data.author);
    await page.getByRole("combobox", { name: "Category", exact: true }).selectOption(data.category);
    await page.getByLabel("Tags (comma-separated slugs)").fill(slug);
    await page.getByLabel("Markdown body").fill(data.body);
    await page.getByRole("button", { name: "Preview article" }).click();
    await expect(page.getByRole("heading", { name: "Fixture heading" })).toBeVisible();
    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(page).toHaveURL(/\/admin\/insights\/[0-9a-f-]+$/);
    const id = new URL(page.url()).pathname.split("/").at(-1);
    expect((await context.request.post(api, { headers, data: { ...data, slug: "../bad" } })).status()).toBe(400);
    expect((await context.request.post(api, { headers, data: { ...data, cover: "https://example.test/cover.jpg", cover_alt: "Fixture" } })).status()).toBe(400);
    expect((await context.request.post(api, { headers, data: { ...data, cover: "/insights/media/missing-fixture.jpg", cover_alt: "Fixture" } })).status()).toBe(400);
    expect((await context.request.post(api, { headers, data })).status()).toBe(409);
    expect((await context.request.post(`${api}/categories`, { headers, data: { slug, name: "Fixture category" } })).status()).toBe(403);
    expect((await context.request.patch(`${api}/${id}`, { headers, data: { ...data, action: "publish", version: 1 } })).status()).toBe(403);
    expect((await context.request.patch(`${api}/${id}`, { headers: { Origin: "https://elsewhere.example.test" }, data: { ...data, version: 1 } })).status()).toBe(403);
    expect((await request.get(`/insights/${slug}`)).status()).toBe(404);
    expect(await (await request.get(`/insights?q=${slug}`)).text()).not.toContain(title);
    expect(await (await request.get("/sitemap.xml")).text()).not.toContain(slug);
    expect((await context.request.patch(`${api}/${id}`, { headers, data: { ...data, action: "review", version: 1 } })).status()).toBe(200);
    await db.query("UPDATE palonex_private.admin_staff SET publishing_role='editor' WHERE user_id=$1", [key]);
    expect((await context.request.patch(`${api}/${id}`, { headers, data: { ...data, action: "publish", version: 2 } })).status()).toBe(200);
    await page.goto(`/insights/${slug}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    await expect(page.locator('meta[property="og:type"]')).toHaveAttribute("content", "article");
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `https://palonexsolutions.in/insights/${slug}`);
    expect(await page.locator("script[type='application/ld+json']").textContent()).toContain(title);
    await expect(page.locator(".insight-prose script")).toHaveCount(0);
    const unsafe = page.locator(".insight-prose a").filter({ hasText: "Unsafe" });
    expect(await unsafe.getAttribute("href")).not.toMatch(/^javascript:/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(await (await request.get("/sitemap.xml")).text()).toContain(`/insights/${slug}`);
    await page.getByRole("navigation", { name: "Article tags" }).getByRole("link").click();
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
    await page.getByRole("navigation", { name: "Insights categories" }).getByRole("link", { name: "Engineering & Development" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Engineering & Development");
    expect((await context.request.patch(`${api}/${id}`, { headers, data: { ...data, action: "archive", version: 3 } })).status()).toBe(200);
    expect((await request.get(`/insights/${slug}`)).status()).toBe(404);
    expect(await (await request.get("/sitemap.xml")).text()).not.toContain(slug);
    await db.query("UPDATE palonex_private.admin_staff SET publishing_role='administrator' WHERE user_id=$1", [key]);
    expect((await context.request.post(`${api}/categories`, { headers, data: { slug, name: "Fixture category" } })).status()).toBe(200);
    await page.goto("/admin/insights");
    await expect(page.getByRole("heading", { name: "Manage categories" })).toBeVisible();
    await expect(page.getByRole("link", { name: title })).toBeVisible();
  } finally {
    await db.query("DELETE FROM palonex_private.insight_audit WHERE actor_id=$1", [key]);
    await db.query("DELETE FROM palonex_private.insight_article WHERE owner_id=$1", [key]);
    await db.query("DELETE FROM palonex_private.insight_category WHERE slug=$1", [slug]);
    await db.query("DELETE FROM palonex_private.admin_user WHERE id=$1", [key]);
    await db.end();
  }
});
