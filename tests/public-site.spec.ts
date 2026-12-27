import { expect, test } from "@playwright/test";

test("homepage introduces the company and links to the ecosystem", async ({ page }) => {
  const response = await page.goto("/");
  expect(response?.ok()).toBe(true);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/Building with AI/);
  await page.getByRole("link", { name: "Explore the ecosystem" }).click();
  await expect(page).toHaveURL(/#ecosystem$/);
  await expect(page.getByRole("heading", { name: "Four ways to build with PaLoNex" })).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    await page.evaluate(() => innerWidth),
  );
});

test("navigation opens the catalog and each original product is labeled a concept", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Products" }).click();
  await expect(page).toHaveURL(/\/products$/);
  await expect(page.getByRole("heading", { name: "AI product concepts" })).toBeVisible();
  for (const [name] of productPages) {
    const card = page.getByRole("article").filter({ has: page.getByRole("heading", { name, exact: true }) });
    await expect(card.getByText("Concept", { exact: true })).toBeVisible();
  }
  await page.getByRole("link", { name: "Get in touch" }).click();
  await expect(page).toHaveURL("/contact");
  await expect(page.getByRole("heading", { name: "Business enquiries" })).toBeVisible();
});

const productPages = [
  ["FoodSnap", "foodsnap"],
  ["Rentify", "rentify"],
  ["MediAssist", "mediassist"],
  ["SkillEdge", "skilledge"],
  ["VisionCare", "visioncare"],
  ["EventEase", "eventease"],
  ["TalkSign", "talksign"],
] as const;

for (const [index, [name, slug]] of productPages.entries()) {
  test(`${name} is discoverable and has a complete concept page`, async ({ page }) => {
    await page.goto("/products");
    await page.getByRole("link", { name: `Explore ${name}`, exact: true }).click();
    await expect(page).toHaveURL(`/products/${slug}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(name);
    await expect(page.getByText("Concept", { exact: true })).toBeVisible();

    for (const heading of ["The problem", "The proposed solution", "Who it’s for",
      "Proposed capabilities", "Example use cases", "Future development"]) {
      await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible();
    }

    await expect(page.getByRole("link", { name: `Ask about ${name}` })).toHaveAttribute("href", `/contact?category=product&product=${slug}`);
    await expect(page.getByRole("navigation", { name: "Main navigation" }).locator("[aria-current=location]")).toHaveText("Products");
    await expect(page).toHaveTitle(`${name} AI concept | PaLoNex`);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `https://palonexsolutions.in/products/${slug}`);
    await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /^A concept for .+/);
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", `${name} AI concept`);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      await page.evaluate(() => innerWidth),
    );
    const next = page.getByRole("navigation", { name: "Explore more products" }).getByRole("link", { name: /^Next (concept|product): / });
    const nextPath = await next.getAttribute("href");
    expect(nextPath).toMatch(/^\/products\/[a-z0-9-]+$/);
    expect(nextPath).not.toBe(`/products/${slug}`);
    if (index + 1 < productPages.length) {
      const [nextName, nextSlug] = productPages[index + 1];
      await expect(next).toHaveText(`Next concept: ${nextName}`);
      expect(nextPath).toBe(`/products/${nextSlug}`);
    }
    await next.click();
    await expect(page).toHaveURL(nextPath!);
    await page.getByRole("link", { name: "Explore the portfolio" }).click();
    await expect(page).toHaveURL("/products");
  });
}

test("sitemap lists the catalog and seven product concepts", async ({ request }) => {
  const response = await request.get("/sitemap.xml");
  expect(response.ok()).toBe(true);
  const sitemap = await response.text();
  for (const [, slug] of productPages) {
    expect(sitemap).toContain(`https://palonexsolutions.in/products/${slug}</loc>`);
  }
});

test("an unknown product returns 404", async ({ request }) => {
  const response = await request.get("/products/unknown-concept");
  expect(response.status()).toBe(404);
});

test("first visit follows the OS and theme changes persist across routes and reloads", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });

  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  const root = page.locator("html");
  const toggle = page.getByRole("button", { name: "Light theme" });
  await expect(root).toHaveAttribute("data-theme", "light");
  await expect(toggle).toHaveAttribute("aria-pressed", "true");

  await toggle.focus();
  await page.keyboard.press("Space");
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await expect(root).toHaveAttribute("data-theme", "dark");

  await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Products" }).click();
  await expect(page).toHaveURL("/products");
  await page.reload();
  await expect(root).toHaveAttribute("data-theme", "dark");
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  expect(errors).toEqual([]);
});

test("saved theme is applied before external hydration scripts run", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.addInitScript(() => localStorage.setItem("palonex-theme", "light"));
  await page.route("**/_next/static/**/*.js", (route) => route.abort());
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await expect(page.locator("html")).toHaveCSS("color-scheme", "light");
});

for (const theme of ["dark", "light"] as const) {
  test(`each public page and its brand artwork renders in ${theme} mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    const paths = ["/", "/about", "/products", "/labs", "/opportunities", "/contact", "/internhub", "/connect",
      ...productPages.map(([, slug]) => `/products/${slug}`)];

    for (const path of paths) {
      expect((await page.goto(path))?.ok(), path).toBe(true);
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

      const artwork = [
        [page.getByRole("link", { name: "PaLoNex home", exact: true }).locator("img"), 806, 993] as const,
        [page.getByRole("contentinfo").getByRole("img", { name: "PaLoNex", exact: true }), 602, 227] as const,
      ];
      for (const [image, width, height] of artwork) {
        await image.scrollIntoViewIfNeeded();
        await image.evaluate((element: HTMLImageElement) => element.decode());
        const dimensions = await image.evaluate((element: HTMLImageElement) => ({
          width: element.naturalWidth,
          height: element.naturalHeight,
          ratio: element.getBoundingClientRect().width / element.getBoundingClientRect().height,
        }));
        expect(dimensions.width).toBe(width);
        expect(dimensions.height).toBe(height);
        expect(dimensions.ratio).toBeCloseTo(width / height, 2);
      }
    }
    await expect(page.locator('link[rel="icon"]')).toHaveAttribute("href", "/brand/palonex-logo.png");
  });
}

test("the homepage exposes useful actions through the keyboard at narrow widths", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/");
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Skip to content" });
  await expect(skip).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#main$/);
  await expect(page.getByRole("main")).toBeFocused();

  const tools = page.getByRole("link", { name: "Open engineering tools", exact: true });
  await tools.focus();
  await expect(tools).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL("/tools");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});

test("the hero and footer display the original gold brand artwork", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");

  const hero = page.locator(".home-hero-brand");
  await expect(hero.locator(".home-hero-mark")).toHaveAttribute("src", "/brand/palonex-logo.png");
  const wordmarks = [hero.locator(".brand-wordmark"), page.getByRole("contentinfo").locator(".brand-wordmark")];
  for (const wordmark of wordmarks) {
    const image = wordmark.locator("img");
    await expect(image).toHaveAttribute("src", "/brand/palonex-name-slogan.png");
    await wordmark.scrollIntoViewIfNeeded();
    await image.evaluate((element: HTMLImageElement) => element.decode());
    const visibleBottom = await image.evaluate(element => {
      const image = element.getBoundingClientRect();
      const frame = element.parentElement!.getBoundingClientRect();
      return (frame.bottom - image.top) / image.height;
    });
    expect(visibleBottom).toBeCloseTo(111 / 227, 2);
    await expect(wordmark).toHaveCSS("overflow", "hidden");
  }

  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(8, 8, 8)");
  await expect(page.getByRole("heading", { level: 1 }).locator("span")).toHaveCSS("color", "rgb(232, 213, 160)");
  await page.getByRole("button", { name: "Light theme" }).click();
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(243, 239, 229)");
  await expect(page.getByRole("heading", { level: 1 }).locator("span")).toHaveCSS("color", "rgb(100, 72, 32)");
});

test("planned platform pages lead to the existing enquiry form with an editable category", async ({ page }) => {
  await page.goto("/");
  for (const [name, path, heading, category] of [
    ["InternHub", "/internhub", "PaLoNex InternHub", "careers"],
    ["Connect", "/connect", "PaLoNex Connect", "collaboration"],
  ] as const) {
    await page.locator("#ecosystem").getByRole("link", { name: new RegExp(`^${name}`) }).click();
    await expect(page).toHaveURL(path);
    await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Browse opportunities" })).toBeVisible();
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `https://palonexsolutions.in${path}`);
    await page.getByRole("link", { name: `Contact us about ${name}` }).click();
    await expect(page).toHaveURL(`/contact?category=${category}`);
    await expect(page.locator("form.enquiry-form")).toHaveAttribute("method", "post");
    const select = page.getByLabel("Enquiry category");
    await expect(select).toHaveValue(category);
    await select.selectOption("general");
    await expect(select).toHaveValue("general");
    await page.goto("/");
  }

  for (const query of ["?category=constructor", "?category=careers&category=collaboration"]) {
    await page.goto(`/contact${query}`);
    await expect(page.getByLabel("Enquiry category")).toHaveValue("");
  }
});

for (const theme of ["dark", "light"] as const) {
  test(`company and research pages are linked and fit the viewport in ${theme} mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await page.goto("/about");
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Palonex Solutions Private Limited");
    await expect(page.getByRole("heading", { name: "Mission and vision" })).toBeVisible();
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", "https://palonexsolutions.in/about");
    const fitsViewport = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
    expect(await fitsViewport()).toBe(true);

    await page.getByRole("main").getByRole("link", { name: "Explore PaLoLabs" }).click();
    await expect(page).toHaveURL("/labs");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("PaLoLabs");
    await expect(page.getByRole("heading", { name: "Planned exploration" })).toBeVisible();
    await expect(page.locator('meta[property="og:url"]')).toHaveAttribute("content", "https://palonexsolutions.in/labs");
    expect(await fitsViewport()).toBe(true);

    await page.getByRole("main").getByRole("link", { name: "About PaLoNex" }).click();
    await expect(page).toHaveURL("/about");
  });
}

test("research alias, keyboard navigation and unpublished enquiry fallback", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/palolabs");
  await expect(page).toHaveURL("/labs");
  await expect(page.locator("html")).toHaveCSS("scroll-behavior", "auto");
  const active = page.getByRole("navigation", { name: "Main navigation" }).locator("[aria-current=page]");
  await expect(active).toHaveText("PaLoLabs");
  await active.focus();
  await page.keyboard.press("Tab");
  const insights = page.getByRole("navigation", { name: "Main navigation" }).locator("a[href='/insights']");
  await expect(insights).toBeFocused();
  await expect(insights).toHaveCSS("outline-style", "solid");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL("/insights");
  await page.goto("/contact?category=product&product=unknown-concept");
  await expect(page.getByLabel("Subject")).toHaveValue("");
});
