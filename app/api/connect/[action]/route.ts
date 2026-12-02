import { z } from "zod";
import { organization, proposal, response } from "@/features/connect/schema";
import { requireIdentity, limitIdentity } from "@/lib/server/identity-auth";
import { checkOrigin } from "@/lib/server/enquiry-security";
import { apiRequest, readJson, HttpError } from "@/lib/server/http";
import { applicantAction, saveDraft, saveOrganization, submit } from "@/lib/server/connect";

const actions = z.discriminatedUnion("operation", [
  z.strictObject({operation:z.literal("organization"),input:organization}),
  z.strictObject({operation:z.literal("draft"),id:z.uuid(),input:proposal}),
  z.strictObject({operation:z.literal("submit"),id:z.uuid(),consent:z.literal(true)}),
  z.strictObject({operation:z.literal("withdraw"),id:z.uuid()}),
  z.strictObject({operation:z.literal("respond"),id:z.uuid(),body:response}),
]);
export async function POST(request:Request,{params}:RouteContext<"/api/connect/[action]">) {
  const response = apiRequest("connect.applicant_action_failed");
  try {
    const actor = await requireIdentity(request.headers);
    checkOrigin(request);
    const body = await readJson(request,40_000);
    const parsed = actions.safeParse({...body as object,operation:(await params).action});
    if (!parsed.success) throw new HttpError(400,"Check the required collaboration fields and their lengths.");
    const value = parsed.data;
    await limitIdentity(request,value.operation==="submit"?"connect_submit":"connect_write",actor.id);
    switch(value.operation) {
      case "organization": await saveOrganization(actor,value.input); break;
      case "draft": await saveDraft(actor,value.id,value.input); return response.json({id:value.id});
      case "submit": await submit(actor,value.id); break;
      case "withdraw": await applicantAction(actor,value.id,"withdraw",""); break;
      case "respond": await applicantAction(actor,value.id,"respond",value.body); break;
    }
    return response.json({ok:true});
  } catch(error) { return response.error(error); }
}
