import "server-only";
import { cache } from "react";
import { notFound } from "next/navigation";
import { adminPage } from "@/features/admin/access";
import { HttpError } from "@/lib/server/http";
import { publishingStaff } from "@/lib/server/insights";

export const publishingPage = cache(async () => {
  const staff = await adminPage();
  try {
    return await publishingStaff(staff.id);
  } catch (error) {
    if (error instanceof HttpError && error.status === 403) notFound();
    throw error;
  }
});
