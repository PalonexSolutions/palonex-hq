import { z } from "zod";
import { accountSecurityReason } from "@/features/admin/account-security";
import { accountSecurityAudit, accountSecurityStatus, changeAccountSecurity, reauthenticateStaff } from "@/lib/server/account-security";
import { canStaff } from "@/lib/server/staff-capabilities";
import { requireAdmin } from "@/lib/server/admin-auth";
import { checkOrigin } from "@/lib/server/enquiry-security";
import { changeIdentityStatus, identityListing } from "@/lib/server/identity-admin";
import { apiRequest, HttpError, readJson } from "@/lib/server/http";

const status = z.enum(["active", "suspended"]);
const schema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("list"), search: z.string().trim().max(150), page: z.number().int().min(1).max(400) }),
  z.strictObject({ action: z.literal("reauthenticate"), password: z.string().min(1).max(128) }),
  z.strictObject({ action: z.literal("security"), id: z.uuid() }),
  z.strictObject({ action: z.literal("audit"), id: z.uuid() }),
  z.strictObject({ action: z.literal("revoke_sessions"), id: z.uuid(), reason: accountSecurityReason }),
  z.strictObject({ action: z.literal("require_password_reset"), id: z.uuid(), reason: accountSecurityReason }),
  z.strictObject({ action: z.literal("status"), id: z.uuid(), from: status, to: status }),
]);

export async function POST(request: Request) {
  const response = apiRequest("admin.accounts_failed");
  try {
    const actor = await requireAdmin(request.headers);
    checkOrigin(request);
    const parsed = schema.safeParse(await readJson(request, 5000));
    if (!parsed.success) throw new HttpError(400, "Check the account or search fields.");
    const input = parsed.data;
    const capability = input.action === "security" ? "security_read" : input.action === "audit" ? "audit_read"
      : input.action === "list" || input.action === "status" ? "manage"
      : input.action === "reauthenticate" ? "security_read" : input.action;
    if (!await canStaff(actor.id, "accounts", capability)) throw new HttpError(403, "Account access is required.");
    if (input.action === "reauthenticate") {
      await reauthenticateStaff(request, actor, input.password);
      return response.json({ ok: true });
    }
    if (input.action === "security") return response.json(await accountSecurityStatus(input.id));
    if (input.action === "audit") return response.json({ events: await accountSecurityAudit(input.id) });
    if (input.action === "revoke_sessions" || input.action === "require_password_reset") {
      return response.json(await changeAccountSecurity(actor, input.id, input.action, input.reason, response.requestId));
    }
    if (input.action === "list") return response.json(await identityListing(input.search, input.page));
    await changeIdentityStatus(actor.id, input.id, input.from, input.to);
    return response.json({ ok: true });
  } catch (error) { return response.error(error); }
}
