import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { adminPage } from "@/features/admin/access";
import { currentIdentity } from "@/lib/server/identity-auth";
import { recruitmentRole } from "@/lib/server/internhub";

export const candidatePage = cache(async () => {
  const user = await currentIdentity(new Headers(await headers()));
  if (!user) redirect("/login");
  return user;
});

export const recruitmentPage = cache(async (manager = false) => {
  const staff = await adminPage();
  const role = await recruitmentRole(staff.id);
  if (!role || (manager && role !== "manager")) notFound();
  return { id: staff.id, role };
});
