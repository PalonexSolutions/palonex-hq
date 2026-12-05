import "server-only";
import type { PoolClient } from "pg";
import type { AccountSecurityReason } from "../../features/admin/account-security.ts";
import { accountActionStaff, recordAccountSecurity, type Staff } from "./account-security.ts";
import { getDatabase, transaction } from "./database.ts";
import { identityAuthInTransaction, limitIdentity, requireIdentity } from "./identity-auth.ts";
import { consumeEmailChange, queueBoundMail, scheduleIdentityMail, type AuthMailKind, type MailTarget } from "./identity-mail.ts";
import { HttpError } from "./http.ts";

export type StaffEmailAction = "send_password_reset" | "resend_verification" | "verify_email";
type Target = MailTarget & { status: string; emailVerified: boolean; reset_required: boolean };

async function lockAccount(client: PoolClient, id: string) {
  const { rows: [row] } = await client.query<Target>(`
    SELECT id,email,email_version,reset_generation,status,"emailVerified",reset_required
    FROM palonex_private.identity_user WHERE id=$1 FOR UPDATE`, [id]);
  return row;
}

async function pendingChange(client: PoolClient, target: Target) {
  const { rows: [row] } = await client.query<{ expires_at: Date; live: boolean }>(`
    SELECT expires_at, expires_at>clock_timestamp() AND email_version=$2 AND reset_generation=$3 AS live
    FROM palonex_private.identity_mail WHERE user_id=$1 AND kind='change' AND consumed_at IS NULL AND payload IS NOT NULL`,
  [target.id, target.email_version, target.reset_generation]);
  return row;
}

export async function accountEmailStatus(id: string) {
  const { rows: [row] } = await getDatabase().query<{ emailVerified: boolean; pending: boolean; lastVerificationRequest: Date | null }>(`
    SELECT u."emailVerified",
      EXISTS (SELECT 1 FROM palonex_private.identity_mail m WHERE m.user_id=u.id AND m.kind='change'
        AND m.consumed_at IS NULL AND m.payload IS NOT NULL AND m.email_version=u.email_version
        AND m.reset_generation=u.reset_generation AND m.expires_at>clock_timestamp()) AS pending,
      (SELECT max(m.expires_at-interval '1 hour') FROM palonex_private.identity_mail m
        WHERE m.user_id=u.id AND m.kind='verify' AND m.email_version=u.email_version) AS "lastVerificationRequest"
    FROM palonex_private.identity_user u WHERE u.id=$1 AND u.status<>'soft_deleted'`, [id]);
  if (!row) throw new HttpError(404, "Public account unavailable.");
  return row;
}

export async function manageAccountEmail(request: Request, actor: Staff, id: string, action: StaffEmailAction,
  reason: AccountSecurityReason, requestId: string) {
  const rateKey = { send_password_reset: "admin_reset_email", resend_verification: "admin_resend_email", verify_email: "admin_verify_email" } as const;
  await limitIdentity(request, rateKey[action], id);
  const job = await transaction(async client => {
    const target = await lockAccount(client, id);
    const staff = await accountActionStaff(client, actor, action);
    if (!target || target.status !== "active") throw new HttpError(404, "Public account unavailable.");
    const event = { target: id, actor: actor.id, actorType: "staff", action, requestId } as const;
    if (!staff.fresh) {
      await recordAccountSecurity(client, { ...event, outcome: "denied" });
      return;
    }
    let job: Awaited<ReturnType<typeof queueBoundMail>> | undefined;
    if (action === "verify_email") {
      if (reason !== "ownership_confirmed") throw new HttpError(400, "Confirm that mailbox ownership was independently verified.");
      if (target.emailVerified || (await pendingChange(client, target))?.live) {
        throw new HttpError(409, "Verification is unavailable for this account state.");
      }
      await client.query(`UPDATE palonex_private.identity_user SET "emailVerified"=true,"updatedAt"=clock_timestamp() WHERE id=$1`, [id]);
      await client.query(`UPDATE palonex_private.identity_mail SET consumed_at=clock_timestamp(),payload=NULL
        WHERE user_id=$1 AND kind='verify' AND consumed_at IS NULL`, [id]);
      job = await queueBoundMail(client, target, "verified_notice", target.email, requestId);
    } else {
      const expected: AuthMailKind = action === "send_password_reset" ? "reset" : "verify";
      if (expected === "verify" && target.emailVerified) throw new HttpError(409, "This account email is already verified.");
      const auth = identityAuthInTransaction(client, async (kind, user, token) => {
        if (kind !== expected || user.id !== id || user.email !== target.email) throw new Error("Unexpected identity mail binding.");
        job = await queueBoundMail(client, target, kind, target.email, requestId, token);
      }).api;
      const input = { body: { email: target.email }, asResponse: true } as const;
      const result = expected === "reset" ? await auth.requestPasswordReset(input) : await auth.sendVerificationEmail(input);
      if (!result.ok || !job) throw new Error("Identity mail could not be queued.");
    }
    await recordAccountSecurity(client, { ...event, outcome: "succeeded", reason });
    return job;
  });
  if (!job) throw new HttpError(403, "Verify your staff password before continuing.");
  scheduleIdentityMail([job]);
  return action === "verify_email" ? { emailVerified: true } : { queued: true };
}

type PublicActor = Awaited<ReturnType<typeof requireIdentity>>;

async function lockActiveIdentity(client: PoolClient, actor: PublicActor) {
  const target = await lockAccount(client, actor.id);
  if (!target || target.status !== "active" || !target.emailVerified || target.reset_required) {
    throw new HttpError(401, "Sign in to your verified PaLoNex account.");
  }
  const session = await client.query(`SELECT 1 FROM palonex_private.identity_session
    WHERE id=$1 AND "userId"=$2 AND "expiresAt">clock_timestamp()`, [actor.sessionId, actor.id]);
  if (!session.rowCount) throw new HttpError(401, "Sign in to your verified PaLoNex account.");
  return target;
}

export async function requestEmailChange(request: Request, email: string, password: string, requestId: string) {
  const actor = await requireIdentity(request.headers);
  await limitIdentity(request, "email_change", actor.id);
  const jobs = await transaction(async client => {
    const target = await lockActiveIdentity(client, actor);
    const verified = await identityAuthInTransaction(client).api.verifyPassword({
      headers: request.headers, body: { password }, asResponse: true,
    });
    if (verified.status >= 500) throw new Error("Identity password verification unavailable.");
    if (!verified.ok) throw new HttpError(401, "Check your current password and try again.");
    const event = { target: actor.id, actor: actor.id, actorType: "public", outcome: "succeeded", requestId } as const;
    const notice = await queueBoundMail(client, target, "change_notice", target.email, requestId);
    await recordAccountSecurity(client, { ...event, action: "old_address_notice_queued" });
    const owned = await client.query("SELECT 1 FROM palonex_private.identity_user WHERE lower(email)=$1", [email]);
    if (owned.rowCount) return [notice];
    const previous = await pendingChange(client, target);
    if (previous) {
      await recordAccountSecurity(client, { ...event, action: previous.expires_at.getTime() <= Date.now() ? "email_change_expired" : "email_change_superseded" });
    }
    const verification = await queueBoundMail(client, target, "change", email, requestId);
    await recordAccountSecurity(client, { ...event, action: "email_change_requested" });
    return [notice, verification];
  });
  scheduleIdentityMail(jobs);
}

export async function confirmEmailChange(request: Request, link: string, requestId: string) {
  const actor = await requireIdentity(request.headers);
  await limitIdentity(request, "email_confirm", actor.id);
  const jobs = await transaction(async client => {
    const old = await lockActiveIdentity(client, actor);
    const email = await consumeEmailChange(client, old, link);
    const { rows: [current] } = await client.query<MailTarget>(`
      UPDATE palonex_private.identity_user
      SET email=$2,"emailVerified"=true,"updatedAt"=clock_timestamp(),email_version=email_version+1,
          reset_generation=reset_generation+1
      WHERE id=$1 RETURNING id,email,email_version,reset_generation`, [actor.id, email]);
    await client.query(`UPDATE palonex_private.identity_mail SET payload=NULL,consumed_at=COALESCE(consumed_at,clock_timestamp())
      WHERE user_id=$1 AND payload IS NOT NULL`, [actor.id]);
    const sessions = await client.query('DELETE FROM palonex_private.identity_session WHERE "userId"=$1', [actor.id]);
    const messages = [
      await queueBoundMail(client, current, "changed_old", old.email, requestId),
      await queueBoundMail(client, current, "changed_new", current.email, requestId),
    ];
    await recordAccountSecurity(client, { target: actor.id, actor: actor.id, actorType: "public",
      action: "email_change_completed", outcome: "succeeded", requestId, affected: sessions.rowCount ?? 0 });
    return messages;
  }).catch(error => {
    if (error && typeof error === "object" && "code" in error && error.code === "23505") {
      throw new HttpError(409, "This email change could not be completed. Request a new link.");
    }
    throw error;
  });
  scheduleIdentityMail(jobs);
}
