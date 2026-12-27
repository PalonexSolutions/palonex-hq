import { fork } from "node:child_process";
import { once } from "node:events";
import { expect, test } from "@playwright/test";

test("Contact integrates with published, missing, private and failing catalog reads", async ({ page }) => {
  const server = fork("tests/integration/contact-server.mjs", [], {
    env: { NODE_ENV: "production", NEXT_TELEMETRY_DISABLED: "1" },
    silent: true,
  });
  let log = "";
  server.stderr!.on("data", data => { log += data; });
  const reads: { sql: string; slug: string }[] = [];
  server.on("message", (message: { sql: string; slug: string }) => {
    if (message.sql) reads.push(message);
  });
  try {
    const [{ port }] = await Promise.race([
      once(server, "message"),
      once(server, "exit").then(() => { throw new Error("Contact fixture exited before startup"); }),
    ]);
    for (const slug of ["foodsnap", "unknown", "private-draft", "catalog-failure"]) {
      const response = await page.goto(`http://127.0.0.1:${port}/contact?category=product&product=${slug}`);
      expect(response?.status()).toBe(200);
      expect(await response!.text()).not.toMatch(/Confidential fixture|Sensitive fixture detail/);
      await expect(page.locator("form.enquiry-form")).toBeVisible();
      await expect(page.getByLabel("Enquiry category")).toHaveValue("product");
      const subject = page.getByLabel("Subject");
      await expect(subject).toHaveValue(slug === "foodsnap" ? "Question about FoodSnap" : "");
      await expect(subject).toBeEditable();
      expect(reads.at(-1)).toEqual({ sql: expect.stringMatching(/FROM palonex_private\.product_public WHERE slug=\$1/), slug });
    }
    expect(log).toContain('{"event":"contact.product_lookup_failed"}');
    expect(log).not.toMatch(/catalog-failure|Sensitive fixture detail/);
  } finally {
    server.kill();
  }
});

test("enquiry errors, confirmation and restart recover focus without losing the draft", async ({ page }) => {
  let attempts = 0;
  await page.route("**/api/enquiries", route => {
    if (route.request().method() === "GET") return route.fulfill({ json: { token: "fixture", minimumWaitMs: 0 } });
    attempts++;
    if (attempts === 1) return route.fulfill({ status: 422, json: {
      error: "Check the highlighted fields.", fields: { subject: "Enter a more specific subject." },
    } });
    if (attempts === 2) return route.fulfill({ status: 503, json: { error: "Service unavailable." } });
    return route.fulfill({ status: 201, json: { id: "reference-fixture" } });
  });
  await page.goto("/contact?category=product");
  const name = page.getByLabel("Full name");
  const subject = page.locator('[name="subject"]');
  const message = page.getByLabel("Message", { exact: true });
  const send = page.getByRole("button", { name: "Send enquiry" });
  await name.fill("Test Visitor");
  await page.getByLabel("Email address").fill("visitor@example.test");
  await subject.fill("Question");
  await message.fill("An example message for testing.");
  await page.getByRole("checkbox", { name: /I consent/ }).check();
  await send.press("Enter");
  await expect(subject).toBeFocused();
  await expect(subject).toHaveAccessibleDescription("Enter a more specific subject.");
  await expect(subject).toHaveValue("Question");
  await subject.fill("Question about FoodSnap");
  await send.click();
  await expect(page.locator(".enquiry-form").getByRole("alert")).toHaveText("Service unavailable.");
  await expect(send).toBeFocused();
  await expect(subject).toHaveValue("Question about FoodSnap");
  await expect(message).toHaveValue("An example message for testing.");
  await send.press("Enter");
  const confirmation = page.getByRole("heading", { name: "Your enquiry has been received" });
  await expect(confirmation).toBeFocused();
  await expect(confirmation).toHaveAccessibleDescription("Reference reference-fixture");
  await expect(page.locator(".enquiry-card [role=status]")).toHaveCount(0);
  await page.getByRole("button", { name: "Send another enquiry" }).press("Enter");
  await expect(name).toBeFocused();
  await expect(name).toHaveValue("");
});

test("header tab sequence follows the visible rows", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const width of [390, 768, 1280]) {
    await page.setViewportSize({ width, height: 850 });
    await page.goto("/contact");
    const header = page.getByRole("banner");
    await expect(header.getByRole("navigation", { name: "Main navigation" })).toHaveCount(1);
    await expect(header.getByRole("link", { name: "Get in touch" })).toHaveCount(1);
    const controls = header.locator("a:visible,button:visible");
    expect(await controls.count()).toBe(11);
    await controls.first().focus();
    let lastTop = 0;
    for (const control of await controls.all()) {
      await expect(control).toBeFocused();
      const top = (await control.boundingBox())!.y;
      expect(top).toBeGreaterThanOrEqual(lastTop - 4);
      lastTop = top;
      await page.keyboard.press("Tab");
    }
  }
});
