import { productMutation } from "@/features/products/access";
import { categoryInput } from "@/features/products/schema";
import { handleError, HttpError, json, readJson } from "@/lib/server/http";
import { saveProductCategory } from "@/lib/server/products";

export async function POST(request: Request) {
  try {
    const actor = await productMutation(request);
    const parsed = categoryInput.safeParse(await readJson(request, 1500));
    if (!parsed.success) throw new HttpError(400, "Enter a valid category name and slug.");
    await saveProductCategory(actor, parsed.data);
    return json({ ok: true });
  } catch (error) {
    return handleError("admin.product_category_failed", error);
  }
}
