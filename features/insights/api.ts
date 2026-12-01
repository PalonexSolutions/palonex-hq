import "server-only";
import { requireAdmin } from "@/lib/server/admin-auth";
import { checkOrigin } from "@/lib/server/enquiry-security";
import { publishingStaff } from "@/lib/server/insights";

export async function publishingMutation(request: Request) {
  const actor = await requireAdmin(request.headers);
  checkOrigin(request);
  return publishingStaff(actor.id);
}
