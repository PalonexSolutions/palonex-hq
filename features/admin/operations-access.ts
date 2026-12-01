import "server-only";
import { cache } from "react";
import { notFound } from "next/navigation";
import { adminPage } from "./access";
import { operationsRole } from "@/lib/server/operations-access";

export const operationsPage = cache(async (manager = false) => {
  const actor = await adminPage();
  const role = await operationsRole(actor.id);
  if (!role || (manager && role !== "manager")) notFound();
  return { id: actor.id, name: actor.name, role };
});
