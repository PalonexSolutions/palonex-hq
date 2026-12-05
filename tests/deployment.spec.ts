import { expect, test } from "@playwright/test";

test("public pages and private endpoints return their security headers", async ({ request }) => {
  const home = await request.get("/");
  expect(home.ok()).toBe(true);
  expect(home.headers()["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(home.headers()["content-security-policy"]).toContain("form-action 'self'");
  expect(home.headers()["content-security-policy"]).toContain("script-src-attr 'none'");
  expect(home.headers()["x-content-type-options"]).toBe("nosniff");
  expect(home.headers()["permissions-policy"]).toContain("camera=()");
  expect(home.headers()["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(home.headers()["x-powered-by"]).toBeUndefined();
  for (const path of ["/admin/login", "/login", "/reset-password", "/recover-account", "/account/confirm-email", "/api/identity/session", "/api/health/database"]) {
    const result = await request.get(path);
    expect(result.headers()["cache-control"]).toContain("no-store");
    expect(result.headers()["referrer-policy"]).toBe("no-referrer");
    expect(result.headers()["x-robots-tag"]).toContain("noindex");
    if (path === "/api/health/database") {
      expect(result.status()).toBe(401);
      const secret = process.env.CRON_SECRET;
      if (secret && process.env.TEST_DATABASE_URL) {
        const authorized = await request.get(path, { headers: { Authorization: `Bearer ${secret}` } });
        expect(authorized.status()).toBe(200);
        expect(await authorized.json()).toEqual({ status: "ok" });
      }
    }
  }
});

test("both manual worker routes refuse anonymous and invalid requests and pause before delivery", async ({ request }) => {
  for (const path of ["/api/internal/notifications", "/api/internal/identity-mail"]) {
    const denied = await request.get(path);
    expect(denied.status()).toBe(401);
    expect(await denied.json()).toEqual({ error: "Unauthorized." });
    expect(denied.headers()["cache-control"]).toContain("no-store");
    const forged = await request.get(path, { headers: { authorization: "Bearer incorrect" } });
    expect(forged.status()).toBe(401);
    const secret = process.env.CRON_SECRET;
    if (secret && process.env.MAIL_WORKERS_ENABLED !== "true") {
      const paused = await request.get(path, { headers: { authorization: `Bearer ${secret}` } });
      expect(paused.status()).toBe(200);
      expect(await paused.json()).toEqual({ status: "paused" });
    }
  }
});

test("single verification delivery requires the worker secret and respects the pause", async ({ request }) => {
  const path = "/api/internal/identity-mail";
  const data = { jobId: "24c0601d-1ed0-439a-8e78-f35d7591c0bf" };
  expect((await request.post(path, { data })).status()).toBe(401);
  expect((await request.post(path, { data, headers: { authorization: "Bearer incorrect" } })).status()).toBe(401);

  const secret = process.env.CRON_SECRET;
  if (secret && process.env.MAIL_WORKERS_ENABLED !== "true") {
    const paused = await request.post(path, { data, headers: { authorization: `Bearer ${secret}` } });
    expect(paused.status()).toBe(200);
    expect(await paused.json()).toEqual({ status: "paused" });
    expect(paused.headers()["cache-control"]).toContain("no-store");
  }
});
