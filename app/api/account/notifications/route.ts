import { z } from "zod";
import { checkOrigin } from "@/lib/server/enquiry-security";
import { apiRequest, HttpError, readJson } from "@/lib/server/http";
import { limitIdentity, requireIdentity } from "@/lib/server/identity-auth";
import { markNotificationRead, notificationModules, setNotificationPreference } from "@/lib/server/platform-notifications";

const action = z.discriminatedUnion("action",[
  z.strictObject({action:z.literal("read"),id:z.uuid()}),
  z.strictObject({action:z.literal("preference"),module:z.enum(notificationModules),enabled:z.boolean()}),
]);
export async function POST(request:Request) {
  const response = apiRequest("notification.account_action_failed");
  try {
    const user = await requireIdentity(request.headers);
    checkOrigin(request);
    const parsed = action.safeParse(await readJson(request,2000));
    if (!parsed.success) throw new HttpError(400,"Invalid notification setting.");
    await limitIdentity(request,"notification_settings",user.id);
    const value = parsed.data;
    if (value.action==="read") await markNotificationRead(user.id,value.id);
    else await setNotificationPreference(user.id,value.module,value.enabled);
    return response.json({ok:true});
  } catch(error) { return response.error(error); }
}
