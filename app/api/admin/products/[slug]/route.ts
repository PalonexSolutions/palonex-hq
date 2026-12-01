import { productMutation } from "@/features/products/access";
import { productInput } from "@/features/products/schema";
import { handleError, HttpError, json, readJson } from "@/lib/server/http";
import { saveProduct } from "@/lib/server/products";

export async function PATCH(request: Request, { params }: RouteContext<"/api/admin/products/[slug]">) {
  try {
    const actor = await productMutation(request);
    const parsed = productInput.safeParse(await readJson(request, 130_000));
    if (!parsed.success || parsed.data.version === 0 || parsed.data.slug !== (await params).slug) {
      throw new HttpError(400, "Check the product fields. An existing product slug cannot be changed.");
    }
    return json(await saveProduct(actor, parsed.data));
  } catch (error) {
    return handleError("admin.product_update_failed", error);
  }
}
