import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import pg from "pg";
import { articleInput } from "../../features/insights/schema.ts";
import { HttpError } from "../../lib/server/http.ts";
import { adminInsight, insightAudit, listInsights, publicInsight, publicInsightSlugs, saveInsight, updateCategory } from "../../lib/server/insights.ts";

const url = process.env.TEST_DATABASE_URL;
if (!url || !["localhost", "127.0.0.1"].includes(new URL(url).hostname)) throw new Error("Use a dedicated local database.");
process.env.DATABASE_URL = url;

test("publishing workflow, filtered visibility, pagination and atomic audit", async () => {
  const owner = new pg.Client({ connectionString: url });
  await owner.connect();
  const key = randomUUID();
  const writer = { id: key, role: "writer" } as const;
  const editor = { id: randomUUID(), role: "editor" } as const;
  const admin = { id: randomUUID(), role: "administrator" } as const;
  const category = `fixture-${key}`;
  const id = randomUUID();
  const input = articleInput.parse({
    slug: category, title: "Synthetic Publishing Test", excerpt: "Fixture summary", body: "## Fixture body",
    author: "Fixture Author", category, tags: [category], cover: "", cover_alt: "", featured: false,
    version: 0, action: "save",
  });
  const rejects = (status: number) => (error: unknown) => error instanceof HttpError && error.status === status;
  const results = (page = 1) => listInsights({ q: "synthetic", category, tag: category, page });
  try {
    await assert.rejects(updateCategory(editor, { slug: category, name: "Test only" }), rejects(403));
    await updateCategory(admin, { slug: category, name: "Test only" });
    await saveInsight(writer, id, input);
    await assert.rejects(saveInsight(writer, randomUUID(), input), rejects(409));
    await assert.rejects(saveInsight(writer, id, { ...input, version: 1, action: "publish" }), rejects(403));
    await assert.rejects(saveInsight({ id: "other", role: "writer" }, id, { ...input, version: 1 }), rejects(404));
    assert.equal(await adminInsight({ id: "other", role: "writer" }, id), undefined);
    assert.equal(await publicInsight(category), undefined);
    assert.equal((await results()).articles.length, 0);
    assert.equal((await publicInsightSlugs()).some(row => row.slug === category), false);
    await saveInsight(writer, id, { ...input, title: "Synthetic updated draft", version: 1 });
    await assert.rejects(saveInsight(writer, id, { ...input, version: 1 }), rejects(409));
    await saveInsight(writer, id, { ...input, version: 2, action: "review" });
    assert.equal(await publicInsight(category), undefined);
    await saveInsight(editor, id, { ...input, version: 3, action: "schedule", publication_at: new Date(Date.now() + 60_000).toISOString() });
    assert.equal(await publicInsight(category), undefined);
    await owner.query("UPDATE palonex_private.insight_article SET publication_at=now()-interval '1 second' WHERE id=$1", [id]);
    assert.equal((await publicInsight(category))?.slug, category);
    assert.equal((await publicInsightSlugs()).some(row => row.slug === category), true);
    assert.equal((await results()).articles.length, 1);
    assert.equal((await listInsights({ q: "absentword", category, page: 1 })).articles.length, 0);
    assert.equal((await listInsights({ q: "", tag: "absent-tag", category, page: 1 })).articles.length, 0);
    await owner.query(`
      INSERT INTO palonex_private.insight_article (slug,title,excerpt,body,author,category,owner_id,tags,status,publication_at)
      SELECT $1 || '-' || n, 'Synthetic row', 'Fixture', 'Body', 'Fixture', $1, $2, ARRAY[$1], 'published', now()
      FROM generate_series(1, 11) AS n
    `, [category, key]);
    assert.equal((await results()).articles.length, 9);
    assert.equal((await results()).more, true);
    assert.equal((await results(2)).articles.length, 3);
    await saveInsight(editor, id, { ...input, version: 4, action: "publish" });
    await saveInsight(editor, id, { ...input, version: 5, action: "archive" });
    assert.equal(await publicInsight(category), undefined);
    assert.equal((await publicInsightSlugs()).some(row => row.slug === category), false);
    assert.deepEqual(new Set((await insightAudit(id)).map(audit => audit.action)),
      new Set(["created", "updated", "review", "schedule", "publish", "archive"]));
  } finally {
    await owner.query("DELETE FROM palonex_private.insight_audit WHERE article_id=$1", [id]);
    await owner.query("DELETE FROM palonex_private.insight_article WHERE category=$1", [category]);
    await owner.query("DELETE FROM palonex_private.insight_category WHERE slug=$1", [category]);
    await owner.end();
  }
});
