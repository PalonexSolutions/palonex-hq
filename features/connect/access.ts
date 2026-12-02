import "server-only";
import { cache } from "react";
import { notFound } from "next/navigation";
import { adminPage } from "@/features/admin/access";
import { connectRole } from "@/lib/server/connect";

export const connectStaffPage = cache(async (manager = false) => {
  const staff = await adminPage();
  const role = await connectRole(staff.id);
  if (!role || (manager && role!=="manager")) notFound();
  return {id:staff.id,role};
});
