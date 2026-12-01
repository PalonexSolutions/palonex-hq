import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { validateInsightCover } from "../../lib/server/insight-media.ts";

test("Insight media accepts only existing local images within the size limit and matching their format", async () => {
  const path = `/insights/media/test-${randomUUID()}.png`;
  const file = join(process.cwd(), "public", path);
  const pixel = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lGQAAAAASUVORK5CYII=", "base64");
  try {
    await assert.rejects(validateInsightCover("https://example.test/cover.png"), /repository-managed/);
    await assert.rejects(validateInsightCover(path), /unavailable/);
    await writeFile(file, pixel, { flag: "wx" });
    await validateInsightCover(path);
    await writeFile(file, "not an image");
    await assert.rejects(validateInsightCover(path), /format/);
    await writeFile(file, Buffer.alloc(2_000_001));
    await assert.rejects(validateInsightCover(path), /2 MB/);
  } finally {
    await rm(file, { force: true });
  }
});
