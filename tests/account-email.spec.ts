import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { expect, test } from "@playwright/test";
import pg from "pg";

const database = process.env.TEST_DATABASE_URL;
const baseURL = "http://127.0.0.1:3100";
const headers = { Origin: baseURL };
test.skip(!database, "Requires a dedicated local PostgreSQL database.");

test("email controls and pending change are visible only with the assigned capability", async ({ page, browser }) => {
  if (!database || !["127.0.0.1", "localhost"].includes(new URL(database).hostname)) throw new Error("Use a disposable database.");
  const db = new pg.Pool({ connectionString: database });
  const accountContext = await browser.newContext({ baseURL });
  const target = randomUUID(), staff = randomUUID(), password = randomUUID();
  const email = `${target}@example.test`, staffEmail = `${staff}@example.test`;
  const detail = `/admin/accounts/${target}`;
  try {
    const hash = await hashPassword(password);
    await db.query(`INSERT INTO palonex_private.identity_user
      (id,name,email,"emailVerified","createdAt","updatedAt","consentVersion","consentedAt")
      VALUES ($1,'Email UI Fixture',$2,false,now(),now(),'test',now())`, [target, email]);
    await db.query(`INSERT INTO palonex_private.identity_account
      (id,"accountId","providerId","userId",password,"createdAt","updatedAt")
      VALUES ($1,$2,'credential',$2,$3,now(),now())`, [randomUUID(), target, hash]);
    await db.query(`INSERT INTO palonex_private.admin_user (id,name,email,"emailVerified","createdAt","updatedAt")
      VALUES ($1,'Email UI Staff',$2,true,now(),now())`, [staff, staffEmail]);
    await db.query(`INSERT INTO palonex_private.admin_account
      (id,"accountId","providerId","userId",password,"createdAt","updatedAt")
      VALUES ($1,$2,'credential',$2,$3,now(),now())`, [randomUUID(), staff, hash]);
    await db.query("INSERT INTO palonex_private.admin_staff (user_id,account_role) VALUES ($1,'manager')", [staff]);
    expect((await page.request.post("/api/admin/session", { headers, data: { email: staffEmail, password } })).status()).toBe(200);
    await page.goto(detail);
    const heading = page.getByRole("heading", { name: "Email & verification" });
    await expect(heading).toHaveCount(0);
    await db.query("UPDATE palonex_private.admin_staff SET account_role='email' WHERE user_id=$1", [staff]);
    await page.reload();
    await expect(heading).toBeVisible();
    await expect(page.getByRole("heading", { name: "Account security" })).toHaveCount(0);
    const toggle = page.getByRole("button", { name: "Manually verify email" });
    await toggle.focus();
    await toggle.press("Enter");
    const reason = page.getByLabel("Reason");
    const submit = page.getByRole("button", { name: "Confirm email action" });
    await page.getByLabel("Current staff password").fill(password);
    await submit.press("Enter");
    expect(await reason.evaluate((element: HTMLSelectElement) => element.validity.valueMissing)).toBe(true);
    await reason.selectOption("ownership_confirmed");
    const pending = Promise.withResolvers<void>();
    let writes = 0;
    await page.route("**/api/admin/accounts", async route => {
      if (route.request().postDataJSON().action === "verify_email") {
        writes++;
        await pending.promise;
      }
      await route.continue();
    });
    try {
      await submit.press("Enter");
      await expect(submit).toBeDisabled();
      await expect.poll(() => writes).toBe(1);
    } finally { pending.resolve(); }
    const panel = page.getByRole("region", { name: "Email & verification" });
    await expect(panel.getByText("Verified", { exact: true })).toBeVisible();
    await expect(toggle).toHaveCount(0);
    expect((await page.request.post("/api/admin/accounts", {
      headers, data: { action: "status", id: target, from: "active", to: "suspended" },
    })).status()).toBe(403);
    expect((await accountContext.request.post("/api/identity/login", { headers, data: { email, password } })).status()).toBe(200);
    const holder = await accountContext.newPage();
    await holder.goto("/account");
    await holder.getByLabel("New email address").fill(`${randomUUID()}@example.test`);
    await holder.getByLabel("Current account password", { exact: true }).fill(password);
    await holder.getByRole("button", { name: "Request email change" }).click();
    await expect(holder.getByRole("status").filter({ hasText: "confirmation message has been queued" })).toBeVisible();
    await page.reload();
    await expect(panel.getByText("Awaiting confirmation")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => innerWidth));
  } finally {
    await accountContext.close();
    await db.query("DELETE FROM palonex_private.identity_user WHERE id=$1", [target]);
    await db.query("DELETE FROM palonex_private.admin_user WHERE id=$1", [staff]);
    await db.end();
  }
});
