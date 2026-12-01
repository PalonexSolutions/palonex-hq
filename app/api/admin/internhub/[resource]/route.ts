import { z } from "zod";
import { opportunityInput, reviewInput } from "@/features/internhub/schema";
import { requireAdmin } from "@/lib/server/admin-auth";
import { checkOrigin } from "@/lib/server/enquiry-security";
import { handleError, HttpError, json, readJson } from "@/lib/server/http";
import { recruitmentRole, reviewApplication, saveOpportunity, staffApplications } from "@/lib/server/internhub";
import { applicationStatuses } from "@/features/internhub/schema";

export async function POST(request: Request, { params }: RouteContext<"/api/admin/internhub/[resource]">) {
  try {
    const staff = await requireAdmin(request.headers);
    checkOrigin(request);
    const role = await recruitmentRole(staff.id);
    if (!role) throw new HttpError(403,"Recruitment access is required.");
    const actor = {id:staff.id,role};
    const {resource} = await params;
    const body = await readJson(request,65_000);
    if (resource==="opportunity") {
      const parsed = opportunityInput.safeParse(body);
      if (!parsed.success) throw new HttpError(400,"Check the opportunity details, required fields and UTC dates.");
      await saveOpportunity(actor,parsed.data);
      return json({ok:true});
    }
    if (resource==="review") {
      const parsed = z.strictObject({id:z.uuid(),change:reviewInput}).safeParse(body);
      if (!parsed.success) throw new HttpError(400,"Check the recruitment update fields.");
      await reviewApplication(actor,parsed.data.id,parsed.data.change);
      return json({ok:true});
    }
    if (resource==="search") {
      const parsed = z.strictObject({
        q:z.string().trim().max(120).regex(/^[^\x00]*$/u),status:z.union([z.literal(""),z.enum(applicationStatuses)]),
        page:z.number().int().min(1).max(1000),
      }).safeParse(body);
      if (!parsed.success) throw new HttpError(400,"Check the application search filters.");
      return json({items:await staffApplications(parsed.data.q,parsed.data.status,parsed.data.page)});
    }
    throw new HttpError(404,"Unknown recruitment action.");
  } catch(error) { return handleError("internhub.staff_action_failed",error); }
}
