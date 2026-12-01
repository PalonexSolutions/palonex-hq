import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import pg from "pg";
import { destinationURL, productInput } from "../../features/products/schema.ts";
import { approvedDestinations, getPublicProductSlugs, productForStaff, publicProduct, publicProducts, saveProduct, saveProductCategory, updateDestination } from "../../lib/server/products.ts";

const url = process.env.TEST_DATABASE_URL;
if (!url || !["localhost", "127.0.0.1"].includes(new URL(url).hostname)) throw new Error("Use a dedicated local database.");
process.env.DATABASE_URL = url;

test("concept seed, product publishing, destination approval and revocation, and audit history", async () => {
  const db = new pg.Pool({ connectionString: url, allowExitOnIdle: true });
  const slug = `fixture-${randomUUID()}`;
  const editor = { id: "fixture-editor", role: "editor" } as const;
  const publisher = { id: "fixture-publisher", role: "publisher" } as const;
  const destination = "https://products.example.com/beta";
  const input = productInput.parse({
    slug, name: "Fixture product", category: slug, description: "Private product fixture", headline: "Private fixture",
    motif: "rings", problem: "Problem", solution: "Approach", audience: "Audience", direction: "Direction",
    capabilities: [{ title: "Capability", text: "Fixture capability" }], use_cases: [{ title: "Case", text: "Fixture case" }],
    use_cases_first: false, status: "concept", published: false, featured: false, sort_order: 100,
    website_url: null, application_url: null, seo_title: null, seo_description: null, version: 0,
  });
  try {
    const originals = ["foodsnap", "rentify", "mediassist", "skilledge", "visioncare", "eventease", "talksign"];
    const catalog = (await publicProducts()).filter(product => originals.includes(product.slug));
    assert.deepEqual(catalog.map(product => product.slug), originals);
    assert.ok(catalog.every(product => product.status === "concept" && !product.application_url && !product.website_url));
    assert.equal(await productForStaff(editor, "foodsnap"), undefined);
    await assert.rejects(saveProductCategory(editor, { slug, name: "Fixture" }), { status: 403 });
    await saveProductCategory(publisher, { slug, name: "Fixture" });
    await assert.rejects(saveProduct(editor, { ...input, published: true }), { status: 403 });
    await saveProduct(editor, input);
    await assert.rejects(saveProduct(editor, input), { status: 409 });
    assert.equal(await publicProduct(slug), undefined);
    assert.ok(!(await getPublicProductSlugs()).some(product => product.slug === slug));
    await saveProduct(editor, { ...input, name: "Edited fixture", version: 1 });
    await assert.rejects(saveProduct(editor, { ...input, status: "development", version: 2 }), { status: 403 });
    await assert.rejects(saveProduct(publisher, { ...input, status: "available", version: 2 }), { status: 409 });
    await saveProduct(publisher, { ...input, status: "development", published: true, version: 2 });
    assert.equal((await publicProduct(slug))?.status, "development");
    await assert.rejects(saveProduct(publisher, { ...input, status: "beta", published: true, version: 3 }), { status: 400 });
    await assert.rejects(saveProduct(publisher, { ...input, status: "beta", application_url: destination, published: true, version: 3 }), { status: 400 });
    await updateDestination(db, publisher.id, slug, destination, true);
    assert.deepEqual(await approvedDestinations(slug), [destination]);
    await saveProduct(publisher, { ...input, status: "beta", application_url: destination, published: true, version: 3 });
    assert.equal((await publicProduct(slug))?.application_url, destination);
    await updateDestination(db, publisher.id, slug, destination, false);
    assert.equal((await publicProduct(slug))?.application_url, null);
    assert.equal((await publicProduct(slug))?.status, "maintenance");
    await saveProduct(publisher, { ...input, status: "discontinued", published: true, version: 5 });
    assert.ok((await getPublicProductSlugs()).some(product => product.slug === slug));
    await saveProduct(publisher, { ...input, status: "discontinued", published: false, version: 6 });
    assert.equal(await publicProduct(slug), undefined);
    const audit = await db.query("SELECT action FROM palonex_private.product_audit WHERE product_slug=$1", [slug]);
    assert.equal(audit.rows.length, 8);
    assert.ok(audit.rows.some(row => row.action === "destination_revoked"));
  } finally {
    await db.query("DELETE FROM palonex_private.product_audit WHERE product_slug=$1 OR details->>'category'=$1", [slug]);
    await db.query("DELETE FROM palonex_private.product_destination WHERE product_slug=$1", [slug]);
    await db.query("DELETE FROM palonex_private.product WHERE slug=$1", [slug]);
    await db.query("DELETE FROM palonex_private.product_category WHERE slug=$1", [slug]);
    await db.end();
  }
});

test("destination validation accepts canonical public HTTPS paths and rejects ambiguous URLs", () => {
  assert.ok(destinationURL.safeParse("https://products.example.com/beta").success);
  for (const value of ["javascript:alert(1)", "http://products.example.com/", "https://user@products.example.com/",
    "https://localhost/", "https://127.0.0.1/", "https://products.example.com:444/", "https://products.example.com/?token=fixture",
    "https://products.example.com/#hash", "https://products.example.com/./open", "https://products.example.com\\@evil.example.com/"]) {
    assert.equal(destinationURL.safeParse(value).success, false, value);
  }
});
