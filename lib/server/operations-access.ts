import "server-only";
import type { OperationsRole } from "../../features/admin/schema.ts";
import { getDatabase } from "./database.ts";
import { HttpError } from "./http.ts";

export type OperationsActor = { id: string; role: OperationsRole };

export async function operationsRole(id: string) {
  const { rows } = await getDatabase().query<{ operations_role: OperationsRole | null }>(
    "SELECT operations_role FROM palonex_private.admin_staff WHERE user_id=$1 AND enabled", [id],
  );
  return rows[0]?.operations_role ?? null;
}

export async function requireOperations(id: string, manager = false): Promise<OperationsActor> {
  const role = await operationsRole(id);
  if (!role || (manager && role !== "manager")) throw new HttpError(403, "Operations access is required.");
  return { id, role };
}

export function enquiryScope(actor: OperationsActor) {
  return actor.role === "agent" ? actor.id : null;
}
