import { z } from "zod";
import { forms } from "@/features/identity/schema";
import { checkOrigin } from "@/lib/server/enquiry-security";
import { transaction } from "@/lib/server/database";
import { currentIdentity, identityAuth, identityAuthInTransaction, limitIdentity, requireIdentity } from "@/lib/server/identity-auth";
import { registerIdentity } from "@/lib/server/register-identity";
import { consumeIdentityLink, lockResetTarget } from "@/lib/server/identity-mail";
import { recoverSuspendedAccount } from "@/lib/server/account-lifecycle";
import { confirmEmailChange, requestEmailChange } from "@/lib/server/account-email";
import { cancelPendingEmailChange, recordAccountSecurity } from "@/lib/server/account-security";
import { apiRequest, handleError, HttpError, json, readJson } from "@/lib/server/http";

export const maxDuration = 30;

type Props = { params: Promise<{ operation: string }> };

function parse<T>(schema: z.ZodType<T>, payload: unknown): T {
  const parsed = schema.safeParse(payload);
  if (parsed.success) return parsed.data;
  const message = parsed.error.issues.find(issue => issue.path.includes("password") || issue.path.length === 0)?.message;
  throw new HttpError(400, message ?? "Check your details and try again.");
}

function checked(response: Response, message: string, status = 400) {
  if (response.status >= 500) throw new Error("Authentication failed.");
  if (!response.ok) throw new HttpError(status, message);
  return response;
}

function cookies(response: Response) {
  const result = json({ ok: true });
  for (const value of response.headers.getSetCookie()) result.headers.append("Set-Cookie", value);
  return result;
}

export async function GET(request: Request, { params }: Props) {
  if ((await params).operation !== "session") return json({ error: "Not found." }, 404);
  try {
    const session = await currentIdentity(request.headers);
    return json({ authenticated: !!session });
  } catch {
    return json({ authenticated: false });
  }
}

export async function POST(request: Request, { params }: Props) {
  const { operation } = await params;
  if (operation === "register") return registerIdentity(request);
  const requestId = crypto.randomUUID();
  try {
    checkOrigin(request);
    const auth = identityAuth().api;
    const headers = request.headers;

    if (operation === "logout") {
      const user = await requireIdentity(headers);
      await transaction(async client => {
        await client.query("SELECT 1 FROM palonex_private.identity_user WHERE id=$1 FOR UPDATE", [user.id]);
        await client.query('DELETE FROM palonex_private.identity_session WHERE id=$1 AND "userId"=$2', [user.sessionId, user.id]);
      });
      return cookies(checked(await auth.signOut({ headers, asResponse: true }), "Sign-out could not be completed."));
    }
    const payload = await readJson(request, 6500);
    if (operation === "login") {
      const body = parse(forms.login, payload);
      await limitIdentity(request, operation, body.email);
      return await transaction(async client => {
        // Serialize session creation with revocation and reset on the public user row.
        const { rows: [account] } = await client.query<{
          id: string; status: string; emailVerified: boolean; reset_required: boolean;
        }>('SELECT id,status,"emailVerified",reset_required FROM palonex_private.identity_user WHERE email=$1 FOR UPDATE', [body.email]);
        const response = await identityAuthInTransaction(client).api.signInEmail({ body, headers, asResponse: true });
        if (response.status === 403 && account?.status === "active" && !account.reset_required) {
          throw new HttpError(403, "Verify your email before signing in. You can request another link.");
        }
        checked(response, "Invalid email or password.", 401);
        const { user } = await response.json() as { user: { id: string } };
        if (!account || user.id !== account.id || account.status !== "active" || !account.emailVerified || account.reset_required) {
          throw new HttpError(401, "Invalid email or password.");
        }
        await recordAccountSecurity(client, { target: account.id, actor: account.id, actorType: "public",
          action: "public_sign_in", outcome: "succeeded", requestId });
        return cookies(response);
      });
    }
    if (operation === "resend" || operation === "forgot") {
      const { email } = parse(forms[operation], payload);
      await limitIdentity(request, operation, email);
      const start = Date.now();
      const response = operation === "resend"
        ? await auth.sendVerificationEmail({ body: { email }, asResponse: true })
        : await auth.requestPasswordReset({ body: { email }, asResponse: true });
      if (operation === "forgot") await new Promise(resolve => setTimeout(resolve, Math.max(0, 500 - (Date.now() - start))));
      checked(response, "The request could not be completed.");
      return json({ ok: true }, 202);
    }
    if (operation === "verify") {
      const { link } = parse(forms.verify, payload);
      await limitIdentity(request, operation, link);
      await transaction(async client => {
        const { id: target } = await lockResetTarget(client, link, "verify");
        const token = await consumeIdentityLink(operation, link, client);
        checked(await identityAuthInTransaction(client).api.verifyEmail({ query: { token }, asResponse: true }),
          "This link is invalid, expired or already used. Request a new link.");
        await recordAccountSecurity(client, { target, actor: target, actorType: "public",
          action: "self_email_verified", outcome: "succeeded", requestId });
      });
      return json({ ok: true });
    }
    if (operation === "reset") {
      const response = apiRequest("identity.request_failed");
      try {
        const { link, password } = parse(forms.reset, payload);
        await limitIdentity(request, operation, link);
        await transaction(async client => {
          const { id: target, reset_generation: generation } = await lockResetTarget(client, link);
          const token = await consumeIdentityLink("reset", link, client, target);
          const reset = await identityAuthInTransaction(client).api.resetPassword({
            body: { token, newPassword: password }, asResponse: true,
          });
          checked(reset, "This link is invalid, expired or already used. Request a new link.");
          const { rowCount } = await client.query(
            "UPDATE palonex_private.identity_user SET reset_required=false WHERE id=$1 AND reset_generation=$2", [target, generation]);
          if (!rowCount) throw new Error("Reset generation changed.");
          await cancelPendingEmailChange(client, target, response.requestId);
          await recordAccountSecurity(client, { target, actor: target, actorType: "public",
            action: "complete_password_reset", outcome: "succeeded", requestId: response.requestId });
        });
        return response.json({ ok: true });
      } catch (error) { return response.error(error); }
    }
    if (operation === "recover-account") {
      const response = apiRequest("identity.recovery_failed");
      try {
        const { link, password } = parse(forms.recover, payload);
        await recoverSuspendedAccount(request, link, password, response.requestId);
        return response.json({ ok: true });
      } catch (error) { return response.error(error); }
    }
    if (operation === "email-change" || operation === "confirm-email-change") {
      const response = apiRequest("identity.email_change_failed");
      try {
        if (operation === "email-change") {
          const { email, password } = parse(forms.emailChange, payload);
          await requestEmailChange(request, email, password, response.requestId);
          return response.json({ ok: true }, 202);
        }
        const { link } = parse(forms.confirmEmailChange, payload);
        await confirmEmailChange(request, link, response.requestId);
        return response.json({ ok: true });
      } catch (error) { return response.error(error); }
    }
    if (operation === "profile" || operation === "password") {
      const user = await requireIdentity(headers);
      await limitIdentity(request, operation, user.id);
      if (operation === "profile") {
        const { name } = parse(forms.profile, payload);
        await transaction(async client => {
          // Serialize on the same account row as logout-sensitive security and lifecycle changes.
          const locked = await client.query(`SELECT 1 FROM palonex_private.identity_user WHERE id=$1
            AND status='active' AND "emailVerified" AND NOT reset_required FOR UPDATE`, [user.id]);
          const session = locked.rowCount && (await client.query(`SELECT 1 FROM palonex_private.identity_session
            WHERE id=$1 AND "userId"=$2 AND "expiresAt">clock_timestamp()`, [user.sessionId, user.id])).rowCount;
          if (!session) throw new HttpError(401, "Sign in to your verified PaLoNex account.");
          const { rowCount } = await client.query(`UPDATE palonex_private.identity_user SET name=$2,"updatedAt"=now()
            WHERE id=$1 AND name IS DISTINCT FROM $2`, [user.id, name]);
          if (rowCount) await recordAccountSecurity(client, { target: user.id, actor: user.id, actorType: "public",
            action: "profile_updated", outcome: "succeeded", requestId });
        });
        return json({ ok: true });
      }
      const { currentPassword, password } = parse(forms.password, payload);
      return await transaction(async client => {
        const { rowCount } = await client.query(
          "SELECT 1 FROM palonex_private.identity_user WHERE id=$1 AND status='active' AND NOT reset_required FOR UPDATE", [user.id]);
        if (!rowCount) throw new HttpError(401, "Sign in to your verified PaLoNex account.");
        const changed = checked(await identityAuthInTransaction(client).api.changePassword({
          headers, body: { currentPassword, newPassword: password, revokeOtherSessions: true }, asResponse: true,
        }), "Check your current password and try again.");
        await cancelPendingEmailChange(client, user.id, crypto.randomUUID());
        return cookies(changed);
      });
    }
    return json({ error: "Not found." }, 404);
  } catch (error) { return handleError("identity.request_failed", error); }
}
