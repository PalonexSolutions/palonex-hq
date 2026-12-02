import "server-only";
import { capabilityAllowed, staffRole } from "./staff-capabilities.ts";
import type { OperationsRole } from "../../features/admin/schema.ts";
import { HttpError } from "./http.ts";

export type OperationsActor = { id: string; role: OperationsRole };

export function operationsRole(id: string) { return staffRole("operations",id); }

export async function requireOperations(id: string, manager = false): Promise<OperationsActor> {
  const role = await operationsRole(id);
  if (!role || !capabilityAllowed("operations",role,manager?"manage":"read")) throw new HttpError(403, "Operations access is required.");
  return { id, role };
}

export function enquiryScope(actor: OperationsActor) {
  return actor.role === "agent" ? actor.id : null;
}
