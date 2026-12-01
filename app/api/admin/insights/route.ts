import { randomUUID } from "node:crypto";
import { publishingMutation } from "@/features/insights/api";
import { articleInput } from "@/features/insights/schema";
import { handleError, HttpError, json, readJson } from "@/lib/server/http";
import { saveInsight } from "@/lib/server/insights";

export async function POST(request: Request) {
  try {
    const actor = await publishingMutation(request);
    const parsed = articleInput.safeParse(await readJson(request, 250_000));
    if (!parsed.success) throw new HttpError(400, "Check the article fields, slug, tags and image description.");
    const id = randomUUID();
    const saved = await saveInsight(actor, id, parsed.data);
    return json({ id, version: saved.version }, 201);
  } catch (error) {
    return handleError("admin.insight_create_failed", error);
  }
}
