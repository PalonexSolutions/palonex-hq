import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { expect, test } from "@playwright/test";
import pg from "pg";

const database = process.env.TEST_DATABASE_URL;
const headers = { Origin: "http://127.0.0.1:3100" };
const detailHeading = "Public account details";

test("anonymous staff pages and APIs stay protected", async ({ page, request }) => {
  for (const path of ["/admin/accounts", `/admin/accounts/${randomUUID()}`, "/admin/insights"]) {
    await page.goto(path);
    await expect(page).toHaveURL("/admin/login");
    await expect(page.getByRole("heading", { name: "Staff sign-in" })).toBeVisible();
  }
  expect((await request.post("/api/admin/accounts", {
    headers, data: { action: "list", search: "", page: 1 },
  })).status()).toBe(401);
  expect((await request.post("/api/admin/insights", { headers, data: {} })).status()).toBe(401);
});

test("Accounts and Insights respect staff capabilities on desktop and mobile", async ({ page, context }) => {
  test.skip(!database || !process.env.BETTER_AUTH_SECRET, "Requires an isolated local database and staff auth secret.");
  if (!database || !["localhost", "127.0.0.1"].includes(new URL(database).hostname)) {
    throw new Error("Use a dedicated local database.");
  }
  const db = new pg.Client({ connectionString: database });
  const actor = randomUUID();
  const account = randomUUID();
  const staffEmail = `${actor}@example.test`;
  const email = `${account}@example.test`;
  const password = randomUUID();
  const detailPath = `/admin/accounts/${account}`;
  const accountsAPI = () => context.request.post("/api/admin/accounts", {
    headers, data: { action: "list", search: account, page: 1 },
  });
  const insightsAPI = () => context.request.post("/api/admin/insights", { headers, data: {} });

  await db.connect();
  try {
    await db.query(`INSERT INTO palonex_private.admin_user (id,name,email,"emailVerified","createdAt","updatedAt")
      VALUES ($1,'Accounts Staff',$2,true,now(),now())`, [actor, staffEmail]);
    await db.query(`INSERT INTO palonex_private.admin_account
      (id,"accountId","providerId","userId",password,"createdAt","updatedAt")
      VALUES ($1,$2,'credential',$2,$3,now(),now())`, [randomUUID(), actor, await hashPassword(password)]);
    await db.query("INSERT INTO palonex_private.admin_staff (user_id,account_role) VALUES ($1,'manager')", [actor]);
    await db.query(`INSERT INTO palonex_private.identity_user
      (id,name,email,"emailVerified","createdAt","updatedAt","consentVersion","consentedAt")
      VALUES ($1,'Public Account Fixture',$2,true,'2026-01-02T12:00:00Z',now(),'test',now())`, [account, email]);

    const login = await context.request.post("/api/admin/session", { headers, data: { email: staffEmail, password } });
    expect(login.status()).toBe(200);
    await page.goto("/admin");
    const nav = page.getByRole("navigation", { name: "Admin navigation" });
    const shortcuts = page.getByRole("navigation", { name: "Operations shortcuts" });
    await expect(nav.getByRole("link", { name: "Public accounts" })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Insights" })).toHaveCount(0);
    await expect(shortcuts.getByRole("link", { name: "Insights publishing" })).toHaveCount(0);
    expect((await insightsAPI()).status()).toBe(403);
    await page.goto("/admin/insights");
    await expect(page.getByRole("heading", { name: "Insights publishing" })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "404" })).toBeVisible();

    await page.goto("/admin/accounts");
    await expect(page.getByRole("heading", { name: "Public accounts" })).toBeVisible();
    const listing = await accountsAPI();
    expect(listing.status()).toBe(200);
    expect(await listing.json()).toEqual({ more: false, items: [{
      id: account, name: "Public Account Fixture", email, emailVerified: true,
      createdAt: "2026-01-02T12:00:00.000Z", status: "active",
    }] });
    await page.getByLabel("Search public accounts").fill(account);
    await page.getByRole("button", { name: "Search accounts" }).click();
    const detailLink = page.getByRole("link", { name: "View details for Public Account Fixture" });
    await detailLink.focus();
    await detailLink.press("Enter");
    await expect(page).toHaveURL(detailPath);
    await expect(page.getByRole("heading", { name: detailHeading })).toBeVisible();
    const details = page.getByRole("region", { name: "Public Account Fixture" });
    await expect(details.locator("dd")).toHaveText([email, account, /2026/, "Verified", "Active"]);
    await expect(details.getByRole("button")).toHaveCount(0);
    expect(await details.evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(await details.evaluate(el => el.clientWidth));
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.getByRole("link", { name: "Back to public accounts" }).click();
    await expect(page).toHaveURL("/admin/accounts");

    for (const id of ["invalid", randomUUID()]) {
      await page.goto(`/admin/accounts/${id}`);
      await expect(page.getByRole("heading", { name: "Public account unavailable" })).toBeVisible();
    }

    await db.query("UPDATE palonex_private.admin_staff SET account_role=NULL, publishing_role='writer' WHERE user_id=$1", [actor]);
    await page.goto("/admin");
    await expect(nav.getByRole("link", { name: "Insights" })).toBeVisible();
    await expect(shortcuts.getByRole("link", { name: "Insights publishing" })).toBeVisible();
    await nav.getByRole("link", { name: "Insights" }).click();
    await expect(page.getByRole("heading", { name: "Insights publishing" })).toBeVisible();
    expect((await insightsAPI()).status()).toBe(400);
    expect((await accountsAPI()).status()).toBe(403);
    for (const path of [detailPath, `/admin/accounts/${randomUUID()}`]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { name: "Public account unavailable" })).toBeVisible();
      await expect(page.getByText(email, { exact: true })).toHaveCount(0);
    }
  } finally {
    await db.query("DELETE FROM palonex_private.identity_user WHERE id=$1", [account]);
    await db.query("DELETE FROM palonex_private.admin_user WHERE id=$1", [actor]);
    await db.end();
  }
});
