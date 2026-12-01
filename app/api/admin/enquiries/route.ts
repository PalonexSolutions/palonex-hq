import { adminListSchema } from "@/features/admin/schema";
import { enquiryScope, requireOperations } from "@/lib/server/operations-access";
import { requireAdmin } from "@/lib/server/admin-auth";
import { checkOrigin } from "@/lib/server/enquiry-security";
import { inboxPage, listEnquiries } from "@/lib/server/enquiries";
import { handleError, HttpError, json, readJson } from "@/lib/server/http";

export async function POST(request: Request) {
  try {
    const staff = await requireAdmin(request.headers);
    checkOrigin(request);
    const actor = await requireOperations(staff.id);
    const parsed = adminListSchema.safeParse(await readJson(request, 4096));
    if (!parsed.success) throw new HttpError(400, "Invalid enquiry filters or page cursor.");
    const { start, end, assignment } = parsed.data;
    if (start && end && start > end) throw new HttpError(400, "The end date must follow the start date.");
    return json(inboxPage(await listEnquiries({
      ...parsed.data, assignment: assignment === "mine" ? actor.id : assignment,
    }, enquiryScope(actor))));
  } catch (error) { return handleError("admin.enquiries_failed", error); }
}
