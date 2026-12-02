import "server-only";
import { cache } from "react";
import { notFound } from "next/navigation";
import { adminPage } from "@/features/admin/access";
import { verifiedAccountPage } from "@/features/identity/page";
import { recruitmentRole } from "@/lib/server/internhub";

export const candidatePage = verifiedAccountPage;

export const recruitmentPage = cache(async (manager = false) => {
  const staff = await adminPage();
  const role = await recruitmentRole(staff.id);
  if (!role || (manager && role !== "manager")) notFound();
  return { id: staff.id, role };
});
