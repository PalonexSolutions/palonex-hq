import { productMutation } from "@/features/products/access";
import { productInput } from "@/features/products/schema";
import { handleError, HttpError, json, readJson } from "@/lib/server/http";
import { saveProduct } from "@/lib/server/products";

export async function POST(request: Request) {
  try {
    const actor = await productMutation(request);
    const parsed = productInput.safeParse(await readJson(request, 130_000));
    if (!parsed.success || parsed.data.version !== 0) throw new HttpError(400, "Check the product fields and create a private concept.");
    const saved = await saveProduct(actor, parsed.data);
    return json(saved, 201);
  } catch (error) {
    return handleError("admin.product_create_failed", error);
  }
}
