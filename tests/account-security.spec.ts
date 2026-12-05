import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { expect, test } from "@playwright/test";
import pg from "pg";

const database = process.env.TEST_DATABASE_URL;
const runtime = process.env.TEST_RUNTIME_DATABASE_URL;
const headers = { Origin: "http://127.0.0.1:3100" };
test.skip(!database || !runtime, "Requires disposable PostgreSQL and restricted runtime connections.");

function connection(url: string | undefined) {
  if (!url || !["127.0.0.1", "localhost"].includes(new URL(url).hostname)) throw new Error("Use a dedicated local database.");
  return new pg.Pool({ connectionString: url });
}

test("security actions use explicit authorization, session freshness and an accessible confirmation", async ({ page, browser }) => {
  const db = connection(database);
  const other = await browser.newContext({ baseURL: headers.Origin });
  const outside = await browser.newContext({ baseURL: headers.Origin });
  const actor = randomUUID(), target = randomUUID();
  const staffEmail = `${actor}@example.test`, email = `${target}@example.test`, password = randomUUID();
  const call = (action: string, fields: object = {}) => page.request.post("/api/admin/accounts", { headers, data: { action, ...fields } });
  const act = (id: string = target) => call("revoke_sessions", { id, reason: "user_request" });
  try {
    expect((await act()).status()).toBe(401);
    await db.query(`INSERT INTO palonex_private.admin_user (id,name,email,"emailVerified","createdAt","updatedAt")
      VALUES ($1,'Security Staff',$2,true,now(),now())`, [actor, staffEmail]);
    const hash = await hashPassword(password);
    await db.query(`INSERT INTO palonex_private.admin_account (id,"accountId","providerId","userId",password,"createdAt","updatedAt")
      VALUES ($1,$2,'credential',$2,$3,now(),now())`, [randomUUID(), actor, hash]);
    await db.query("INSERT INTO palonex_private.admin_staff (user_id,account_role) VALUES ($1,'manager')", [actor]);
    await db.query(`INSERT INTO palonex_private.identity_user
      (id,name,email,"emailVerified","createdAt","updatedAt","consentVersion","consentedAt")
      VALUES ($1,'Security Fixture',$2,true,now(),now(),'test',now())`, [target, email]);
    await db.query(`INSERT INTO palonex_private.identity_account (id,"accountId","providerId","userId",password,"createdAt","updatedAt")
      VALUES ($1,$2,'credential',$2,$3,now(),now())`, [randomUUID(), target, hash]);

    const staffLogin = { headers, data: { email: staffEmail, password } };
    expect((await page.request.post("/api/admin/session", staffLogin)).status()).toBe(200);
    expect((await other.request.post("/api/admin/session", staffLogin)).status()).toBe(200);
    const publicLogin = () => outside.request.post("/api/identity/login", { headers, data: { email, password } });
    expect((await publicLogin()).status()).toBe(200);
    expect((await outside.request.post("/api/admin/accounts", { headers, data: { action: "security", id: target } })).status()).toBe(401);
    expect((await call("security", { id: target })).status()).toBe(403);
    expect((await call("audit", { id: target })).status()).toBe(403);
    expect((await act()).status()).toBe(403);
    await page.goto(`/admin/accounts/${target}`);
    await expect(page.getByRole("heading", { name: "Account security" })).toHaveCount(0);
    expect((await call("reauthenticate", { password })).status()).toBe(403);
    await db.query("UPDATE palonex_private.admin_staff SET account_role='security' WHERE user_id=$1", [actor]);
    expect((await act("invalid")).status()).toBe(400);
    expect((await call("revoke_sessions", { id: target, reason: "private free text" })).status()).toBe(400);
    expect((await page.request.post("/api/admin/accounts", {
      headers: { Origin: "https://other.example.test" }, data: { action: "revoke_sessions", id: target, reason: "user_request" },
    })).status()).toBe(403);
    expect((await act(actor)).status()).toBe(404);
    expect((await act()).status()).toBe(403);
    expect((await call("reauthenticate", { password: "incorrect" })).status()).toBe(401);
    const fresh = await call("reauthenticate", { password });
    expect(fresh.status()).toBe(200);
    expect(await fresh.json()).toEqual({ ok: true });
    expect(fresh.headers()["set-cookie"]).toBeUndefined();
    expect((await other.request.post("/api/admin/accounts", {
      headers, data: { action: "revoke_sessions", id: target, reason: "user_request" },
    })).status()).toBe(403);
    await db.query("UPDATE palonex_private.admin_staff SET account_role='manager' WHERE user_id=$1", [actor]);
    expect((await act()).status()).toBe(403);
    await db.query("UPDATE palonex_private.admin_staff SET account_role='security' WHERE user_id=$1", [actor]);
    await db.query(`UPDATE palonex_private.admin_session SET reauthenticated_at=now()-interval '5 minutes'
      WHERE "userId"=$1 AND reauthenticated_at IS NOT NULL`, [actor]);
    expect((await act()).status()).toBe(403);
    expect(await (await outside.request.get("/api/identity/session")).json()).toEqual({ authenticated: true });

    await page.reload();
    await expect(page.getByRole("heading", { name: "Account security" })).toBeVisible();
    const toggle = page.getByRole("button", { name: "Revoke public sessions" });
    await expect(toggle).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => innerWidth));
    await toggle.focus();
    await toggle.press("Enter");
    const confirm = page.getByRole("button", { name: "Confirm revocation" });
    await page.getByLabel("Current staff password").fill(password);
    await confirm.click();
    expect(await page.getByLabel("Reason").evaluate((element: HTMLSelectElement) => element.validity.valueMissing)).toBe(true);
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(confirm).toHaveCount(0);
    await toggle.press("Enter");
    await page.getByLabel("Current staff password").fill(password);
    await page.getByLabel("Reason").selectOption("user_request");
    const permitAction = Promise.withResolvers<void>();
    let requests = 0;
    await page.route("**/api/admin/accounts", async route => {
      if (route.request().postDataJSON().action === "revoke_sessions") {
        requests++;
        await permitAction.promise;
      }
      await route.continue();
    });
    await confirm.focus();
    try {
      await confirm.press("Enter");
      await expect(confirm).toBeDisabled();
      await expect(toggle).toBeDisabled();
      await expect.poll(() => requests).toBe(1);
    } finally { permitAction.resolve(); }
    await expect(page.getByRole("status")).toHaveText("Sessions revoked: 1.");
    expect(await (await outside.request.get("/api/identity/session")).json()).toEqual({ authenticated: false });
    const again = await act();
    expect(again.status()).toBe(200);
    expect(await again.json()).toEqual({ affectedSessions: 0 });
    const audit = await (await call("audit", { id: target })).json();
    expect(audit.events.filter((row: { outcome: string }) => row.outcome === "succeeded")).toEqual([
      expect.objectContaining({ actorId: actor, action: "revoke_sessions", affectedSessions: 0, reason: "user_request" }),
      expect.objectContaining({ actorId: actor, action: "revoke_sessions", affectedSessions: 1, reason: "user_request" }),
    ]);
    expect(JSON.stringify(audit)).not.toContain(password);
    const restricted = connection(runtime);
    try {
      await expect(restricted.query("DELETE FROM palonex_private.account_security_audit WHERE target_id=$1", [target])).rejects.toMatchObject({ code: "42501" });
      await expect(restricted.query("UPDATE palonex_private.account_security_audit SET reason_code=NULL WHERE target_id=$1", [target])).rejects.toMatchObject({ code: "42501" });
    } finally { await restricted.end(); }
    expect((await publicLogin()).status()).toBe(200);
    // Earlier attempts may belong to a previous rate-limit window. Observe a full
    // same-window burst, repeating only if PostgreSQL rolls over mid-burst.
    const bucket = async () => (await db.query<{ window: string }>(
      "SELECT date_bin('15 minutes',now(),'2000-01-01 00:00:00+00')::text AS \"window\"",
    )).rows[0].window;
    let rateLimited = false;
    for (let burst = 0; burst < 2 && !rateLimited; burst++) {
      const start = await bucket();
      for (let attempt = 0; attempt <= 10; attempt++) {
        const response = await call("reauthenticate", { password: "incorrect" });
        if (response.status() === 429) {
          expect(response.headers()["retry-after"]).toBe("900");
          rateLimited = true;
          break;
        }
        expect(response.status()).toBe(401);
      }
      if (!rateLimited && start === await bucket()) break;
    }
    expect(rateLimited).toBe(true);
    await db.query("UPDATE palonex_private.admin_staff SET enabled=false WHERE user_id=$1", [actor]);
    expect((await act()).status()).toBe(401);
    await db.query("DELETE FROM palonex_private.identity_user WHERE id=$1", [target]);
    expect((await db.query("SELECT 1 FROM palonex_private.account_security_audit WHERE target_id=$1", [target])).rowCount).toBeGreaterThan(0);
  } finally {
    await Promise.all([other.close(), outside.close()]);
    await db.query("DELETE FROM palonex_private.identity_user WHERE id=$1", [target]);
    await db.query("DELETE FROM palonex_private.admin_user WHERE id=$1", [actor]);
    await db.end();
  }
});
