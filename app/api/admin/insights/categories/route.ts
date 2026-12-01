import { publishingMutation } from "@/features/insights/api";
import { categoryInput } from "@/features/insights/schema";
import { handleError, HttpError, json, readJson } from "@/lib/server/http";
import { updateCategory } from "@/lib/server/insights";

export async function POST(request: Request) {
  try {
    const actor = await publishingMutation(request);
    const parsed = categoryInput.safeParse(await readJson(request, 1500));
    if (!parsed.success) throw new HttpError(400, "Enter a valid category slug and name.");
    await updateCategory(actor, parsed.data);
    return json({ ok: true });
  } catch (error) {
    return handleError("admin.insight_category_failed", error);
  }
}
