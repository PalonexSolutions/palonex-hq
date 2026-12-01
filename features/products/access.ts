import "server-only";
import { cache } from "react";
import { notFound } from "next/navigation";
import { adminPage } from "@/features/admin/access";
import { productRole } from "@/lib/server/products";
import { requireAdmin } from "@/lib/server/admin-auth";
import { checkOrigin } from "@/lib/server/enquiry-security";
import { productStaff } from "@/lib/server/products";

export const productPage = cache(async () => {
  const staff = await adminPage();
  const role = await productRole(staff.id);
  if (!role) notFound();
  return { id: staff.id, role };
});

export async function productMutation(request: Request) {
  const staff = await requireAdmin(request.headers);
  checkOrigin(request);
  return productStaff(staff.id);
}
