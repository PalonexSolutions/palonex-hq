import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { expect, test } from "@playwright/test";
import pg from "pg";

const database = process.env.TEST_DATABASE_URL;
const origin = "http://127.0.0.1:3100";
const headers = { Origin: origin };
test.skip(!database, "Requires disposable local PostgreSQL.");

test("activity summaries, detail and mail status respect distinct staff permissions", async ({ page, request, browser }) => {
  if (!database || !["127.0.0.1", "localhost"].includes(new URL(database).hostname)) throw new Error("Use a disposable database.");
  const db = new pg.Pool({ connectionString: database });
  const actor = randomUUID(), target = randomUUID(), password = randomUUID();
  const email = `${actor}@example.test`, publicEmail = `${target}@example.test`;
  const publicAccount = await browser.newContext({ baseURL: origin });
  const scope = page.getByRole("region", { name: "Activity", exact: true });
  const api = (data: object) => page.request.post("/api/admin/accounts", { headers, data: { id: target, ...data } });
  try {
    await db.query(`INSERT INTO palonex_private.identity_user
      (id,name,email,"emailVerified","createdAt","updatedAt","consentVersion","consentedAt")
      VALUES ($1,'Timeline Fixture',$2,true,now()-interval '2 days',now(),'test',now())`, [target, publicEmail]);
    const hash = await hashPassword(password);
    await db.query(`INSERT INTO palonex_private.identity_account
      (id,"accountId","providerId","userId",password,"createdAt","updatedAt")
      VALUES ($1,$2,'credential',$2,$3,now(),now())`, [randomUUID(), target, hash]);
    await db.query(`INSERT INTO palonex_private.admin_user (id,name,email,"emailVerified","createdAt","updatedAt")
      VALUES ($1,'Activity Staff Fixture',$2,true,now(),now())`, [actor, email]);
    await db.query(`INSERT INTO palonex_private.admin_account
      (id,"accountId","providerId","userId",password,"createdAt","updatedAt")
      VALUES ($1,$2,'credential',$2,$3,now(),now())`, [randomUUID(), actor, hash]);
    await db.query("INSERT INTO palonex_private.admin_staff (user_id,account_role) VALUES ($1,'manager')", [actor]);
    await db.query(`INSERT INTO palonex_private.account_security_audit
      (target_id,actor_id,actor_type,action,outcome,reason_code,request_id,created_at)
      SELECT $1,$2,'staff','revoke_sessions','succeeded','policy_requirement',gen_random_uuid(),
        now()-n*interval '1 minute' FROM generate_series(1,21) n`, [target, actor]);
    expect((await request.post("/api/admin/accounts", { headers, data: { action: "activity", id: target } })).status()).toBe(401);
    expect((await publicAccount.request.post("/api/identity/login", { headers, data: { email: publicEmail, password } })).status()).toBe(200);
    expect((await publicAccount.request.post("/api/admin/accounts", {
      headers, data: { action: "activity", id: target },
    })).status()).toBe(401);
    expect((await page.request.post("/api/admin/session", { headers, data: { email, password } })).status()).toBe(200);
    expect((await api({ action: "activity" })).status()).toBe(403);
    await page.goto(`/admin/accounts/${target}`);
    await expect(scope).toHaveCount(0);

    await db.query("UPDATE palonex_private.admin_staff SET account_role='activity_viewer' WHERE user_id=$1", [actor]);
    await page.reload();
    await expect(scope.getByRole("status")).toHaveText("20 events shown.");
    const first = await (await api({ action: "activity", pageSize: 1 })).json();
    expect((await api({ action: "activity_detail", key: first.events[0].key })).status()).toBe(403);
    expect((await api({ action: "notification_status" })).status()).toBe(403);
    expect((await api({ action: "lifecycle_status" })).status()).toBe(403);
    expect((await api({ action: "activity", pageSize: 51 })).status()).toBe(400);
    expect((await api({ action: "activity", filters: { where: "arbitrary" } })).status()).toBe(400);
    expect((await api({ action: "activity", filters: { search: "x".repeat(81) } })).status()).toBe(400);
    expect((await api({ action: "activity", filters: { from: "2020-01-01", to: "2024-01-01" } })).status()).toBe(400);

    await scope.getByRole("button", { name: "Load more activity" }).press("Enter");
    await expect(scope.getByRole("status")).toHaveText("22 events shown.");
    await scope.getByRole("combobox", { name: "Category" }).selectOption("email");
    await scope.getByRole("button", { name: "Apply filters" }).press("Enter");
    await expect(scope.getByText("No recorded events match these filters.")).toBeVisible();
    await expect(scope.getByText(/Active filters/)).toContainText("Email");
    await scope.getByRole("button", { name: "Clear filters" }).click();
    await expect(scope.getByRole("status")).toHaveText("20 events shown.");

    await db.query("UPDATE palonex_private.admin_staff SET account_role='activity_operator' WHERE user_id=$1", [actor]);
    await page.reload();
    const inspect = scope.getByRole("button", { name: "Inspect Session revocation", exact: true }).first();
    await inspect.press("Enter");
    await expect(scope.getByRole("heading", { name: "Session revocation details" })).toBeFocused();
    await expect(scope.getByText("Security policy requirement", { exact: true })).toBeVisible();
    await scope.getByRole("button", { name: "Close event details" }).click();
    await expect(inspect).toBeFocused();
    await scope.getByRole("button", { name: "View mail status" }).click();
    await expect(scope.getByText("No identity mail records.")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => innerWidth));

    await db.query("UPDATE palonex_private.admin_staff SET enabled=false WHERE user_id=$1", [actor]);
    expect((await api({ action: "activity" })).status()).toBe(401);
    await scope.getByRole("button", { name: "Clear filters" }).click();
    await expect(scope.getByRole("alert")).toBeVisible();
  } finally {
    await publicAccount.close();
    await db.query("DELETE FROM palonex_private.account_security_audit WHERE target_id=$1", [target]);
    await db.query("DELETE FROM palonex_private.identity_user WHERE id=$1", [target]);
    await db.query("DELETE FROM palonex_private.admin_user WHERE id=$1", [actor]);
    await db.end();
  }
});
