import { reportPeriod } from "@/features/admin/schema";
import { encodeReportCSV } from "@/lib/server/operations-reports";
import { z } from "zod";
import { opportunityInput, staffChange, statuses } from "@/features/connect/schema";
import { requireAdmin } from "@/lib/server/admin-auth";
import { checkOrigin } from "@/lib/server/enquiry-security";
import { apiRequest, readJson, HttpError } from "@/lib/server/http";
import { connectRole, reports, review, saveOpportunity, staffRequests } from "@/lib/server/connect";

export async function POST(request:Request,{params}:RouteContext<"/api/admin/connect/[action]">) {
  const response = apiRequest("connect.staff_action_failed");
  try {
    const staff = await requireAdmin(request.headers);
    checkOrigin(request);
    const role = await connectRole(staff.id);
    if (!role) throw new HttpError(403,"Connect staff access is required.");
    const actor = {id:staff.id,role};
    const body = await readJson(request,40_000);
    switch ((await params).action) {
      case "opportunity": {
        const result = opportunityInput.safeParse(body);
        if (!result.success) throw new HttpError(400,"Check opportunity details.");
        await saveOpportunity(actor,result.data);
        break;
      }
      case "review": {
        const result = z.strictObject({id:z.uuid(),change:staffChange}).safeParse(body);
        if (!result.success) throw new HttpError(400,"Check the collaboration update fields.");
        await review(actor,result.data.id,result.data.change);
        break;
      }
      case "search": {
        const result = z.strictObject({q:z.string().trim().max(120).regex(/^[^\x00]*$/u),
          status:z.union([z.literal(""),z.enum(statuses)]),page:z.number().int().min(1).max(1000)}).safeParse(body);
        if (!result.success) throw new HttpError(400,"Check the search filters.");
        const items = await staffRequests(result.data.q,result.data.status,result.data.page);
        return response.json({items:items.map(item=>({...item,created_at:item.submitted_at?.toISOString()??""}))});
      }
      case "export": {
        if (role!=="manager") throw new HttpError(403,"Connect manager access is required.");
        const period = reportPeriod.safeParse(body);
        if (!period.success) throw new HttpError(400,"Choose a valid report period.");
        const rows = await reports(period.data.start,period.data.end);
        return new Response(encodeReportCSV([
          ["Section","Label","Value"],["Period","First UTC day",period.data.start],["Period","Last UTC day",period.data.end],
          ...rows.map(row=>[row.section,row.label,row.value]),
        ]), {headers:{"Content-Type":"text/csv; charset=utf-8","Content-Disposition":'attachment; filename="palonex-connect.csv"',
          "Cache-Control":"private, no-store","X-Request-ID":response.requestId}});
      }
      default: throw new HttpError(404,"Unknown Connect action.");
    }
    return response.json({ok:true});
  } catch(error) { return response.error(error); }
}
