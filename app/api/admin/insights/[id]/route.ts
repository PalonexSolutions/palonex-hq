import { z } from "zod";
import { publishingMutation } from "@/features/insights/api";
import { articleInput } from "@/features/insights/schema";
import { handleError, HttpError, json, readJson } from "@/lib/server/http";
import { saveInsight } from "@/lib/server/insights";

export async function PATCH(request: Request, { params }: RouteContext<"/api/admin/insights/[id]">) {
  try {
    const actor = await publishingMutation(request);
    const id = z.uuid().safeParse((await params).id);
    if (!id.success) throw new HttpError(404, "Article not found.");
    const parsed = articleInput.safeParse(await readJson(request, 250_000));
    if (!parsed.success) throw new HttpError(400, "Check the article fields, slug, tags and image description.");
    if (parsed.data.version === 0) throw new HttpError(409, "Open the saved article before editing.");
    const saved = await saveInsight(actor, id.data, parsed.data);
    return json({ id: id.data, version: saved.version });
  } catch (error) {
    return handleError("admin.insight_update_failed", error);
  }
}
