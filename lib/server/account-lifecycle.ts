import "server-only";
import type { PoolClient } from "pg";
import { verifyPassword } from "better-auth/crypto";
import type { AccountSecurityReason } from "../../features/admin/account-security.ts";
import type { LifecycleAction, LifecycleState } from "../../features/admin/account-lifecycle.ts";
import { getDatabase, transaction } from "./database.ts";
import { accountActionStaff, accountSecurityAudit, cancelPendingEmailChange, recordAccountSecurity, type Staff } from "./account-security.ts";
import { limitIdentity } from "./identity-auth.ts";
import {
  lifecycleRecoveryApproval, lockLifecycleRecovery, queueBoundMail, scheduleIdentityMail, type LifecycleMail, type MailTarget,
} from "./identity-mail.ts";
import { HttpError } from "./http.ts";
import { capabilityAllowed } from "./staff-capabilities.ts";

type Target = MailTarget & { lifecycle_version: number; status: LifecycleState; emailVerified: boolean };
type Desired = Exclude<LifecycleAction, "recover">;
type Reason = Exclude<AccountSecurityReason, "ownership_confirmed">;

const next: Record<Desired, LifecycleState> = { suspend: "suspended", reactivate: "active", soft_delete: "soft_deleted" };
const notices: Record<LifecycleState, LifecycleMail> = {
  active: "lifecycle_active", suspended: "lifecycle_suspended", soft_deleted: "lifecycle_deleted",
};

function conflict() {
  return new HttpError(409, "This account changed or the action is unavailable. Refresh its details.");
}

export async function lifecycleStatus(id: string) {
  const { rows: [row] } = await getDatabase().query<{
    status: LifecycleState; version: number; deletedAt: Date | null; changedAt: Date | null; recoveryPending: boolean;
  }>(`
    SELECT u.status,u.lifecycle_version AS version,u.deleted_at AS "deletedAt",
      (SELECT max(created_at) FROM palonex_private.account_security_audit WHERE target_id=u.id::uuid
        AND action IN ('suspend','reactivate','soft_delete','recover_completed') AND outcome='succeeded') AS "changedAt",
      EXISTS (SELECT 1 FROM palonex_private.identity_mail m WHERE m.user_id=u.id AND m.kind='lifecycle_recovery'
        AND m.lifecycle_version=u.lifecycle_version AND m.reset_generation=u.reset_generation
        AND m.consumed_at IS NULL AND expires_at>clock_timestamp()) AS "recoveryPending"
    FROM palonex_private.identity_user u WHERE u.id=$1`, [id]);
  if (!row) throw new HttpError(404, "Public account unavailable.");
  return { ...row, events: await accountSecurityAudit(id, "lifecycle") };
}

export async function retentionStatus(id: string) {
  const { rows: [row] } = await getDatabase().query<{
    softDeleted: boolean; internHub: boolean; connect: boolean; notifications: boolean;
  }>(`
    SELECT u.status='soft_deleted' AS "softDeleted",
      (EXISTS (SELECT 1 FROM palonex_private.intern_profile WHERE candidate_id=u.id)
       OR EXISTS (SELECT 1 FROM palonex_private.intern_application WHERE candidate_id=u.id)) AS "internHub",
      (EXISTS (SELECT 1 FROM palonex_private.connect_organization WHERE owner_id=u.id)
       OR EXISTS (SELECT 1 FROM palonex_private.connect_request WHERE owner_id=u.id)) AS connect,
      (EXISTS (SELECT 1 FROM palonex_private.notification_preference WHERE owner_id=u.id)
       OR EXISTS (SELECT 1 FROM palonex_private.platform_notification WHERE owner_id=u.id)) AS notifications
    FROM palonex_private.identity_user u WHERE u.id=$1`, [id]);
  if (!row) throw new HttpError(404, "Public account unavailable.");
  return { ...row, purgeEligible: false, policyApproved: false, operatorDocumentReviewRequired: true };
}

// All public credential and account state changes serialize on the same user row.
async function transition(client: PoolClient, target: Target, status: LifecycleState, actor: string, requestId: string) {
  await cancelPendingEmailChange(client, target.id, requestId);
  const { rows: obsolete } = await client.query<{ kind: string }>(`
    UPDATE palonex_private.identity_mail SET consumed_at=clock_timestamp(),payload=NULL,lease=NULL
    WHERE user_id=$1 AND consumed_at IS NULL AND payload IS NOT NULL RETURNING kind`, [target.id]);
  if (obsolete.some(row => row.kind.startsWith("lifecycle_"))) {
    await recordAccountSecurity(client, { target: target.id, actor: "identity-policy", actorType: "system",
      action: "lifecycle_notice_cancelled", outcome: "succeeded", requestId });
  }
  await client.query('DELETE FROM palonex_private.identity_verification WHERE value=$1', [target.id]);
  const { rowCount } = await client.query('DELETE FROM palonex_private.identity_session WHERE "userId"=$1', [target.id]);
  const { rows: [updated] } = await client.query<Target>(`
    UPDATE palonex_private.identity_user SET status=$2,lifecycle_version=lifecycle_version+1,
      reset_generation=reset_generation+1,"updatedAt"=clock_timestamp(),
      deleted_at=CASE WHEN $2='soft_deleted' THEN clock_timestamp() END,
      deleted_by=CASE WHEN $2='soft_deleted' THEN $3 END
    WHERE id=$1 RETURNING id,email,email_version,reset_generation,lifecycle_version,status,"emailVerified"`,
  [target.id, status, actor]);
  await client.query(`INSERT INTO palonex_private.identity_audit(user_id,actor_id,previous_status,new_status)
    VALUES ($1,$2,$3,$4)`, [target.id, actor, target.status, status]);
  await recordAccountSecurity(client, { target: target.id, actor: "identity-policy", actorType: "system",
    action: "lifecycle_links_invalidated", outcome: "succeeded", requestId });
  return { updated, affected: rowCount ?? 0 };
}

async function lifecycleNotice(client: PoolClient, target: Target, kind: LifecycleMail, requestId: string, authorizedBy?: string) {
  const job = await queueBoundMail(client, target, kind, target.email, requestId, undefined, authorizedBy);
  await recordAccountSecurity(client, { target: target.id, actor: "identity-policy", actorType: "system",
    action: "lifecycle_notice_queued", outcome: "succeeded", requestId });
  return job;
}

export async function manageLifecycle(request: Request, actor: Staff, id: string, action: LifecycleAction,
  version: number, reason: Reason, requestId: string) {
  await limitIdentity(request, "lifecycle_write", id);
  const result = await transaction(async client => {
    const { rows: [target] } = await client.query<Target>(`
      SELECT id,email,email_version,reset_generation,lifecycle_version,status,"emailVerified"
      FROM palonex_private.identity_user WHERE id=$1 FOR UPDATE`, [id]);
    const staff = await accountActionStaff(client, actor, action);
    if (!target) throw new HttpError(404, "Public account unavailable.");
    const audit = { target: id, actor: actor.id, actorType: "staff", requestId } as const;
    if (!staff.fresh) {
      await recordAccountSecurity(client, { ...audit, action, outcome: "denied" });
      return;
    }
    if (target.lifecycle_version !== version || target.status === "soft_deleted" ||
        (action === "suspend" && target.status !== "active") ||
        ((action === "reactivate" || action === "recover") && target.status !== "suspended") ||
        (action === "recover" && !target.emailVerified)) throw conflict();
    if (action === "recover") {
      const job = await lifecycleNotice(client, target, "lifecycle_recovery", requestId, actor.id);
      await recordAccountSecurity(client, { ...audit, action, outcome: "succeeded", reason });
      return { status: target.status, version: target.lifecycle_version, job };
    }
    const initiated = { suspend: "suspend_initiated", reactivate: "reactivate_initiated", soft_delete: "soft_delete_initiated" } as const;
    await recordAccountSecurity(client, { ...audit, action: initiated[action], outcome: "succeeded", reason });
    const { updated, affected } = await transition(client, target, next[action], actor.id, requestId);
    const job = updated.emailVerified ? await lifecycleNotice(client, updated, notices[updated.status], requestId) : undefined;
    await recordAccountSecurity(client, { ...audit, action, outcome: "succeeded", reason, affected });
    return { status: updated.status, version: updated.lifecycle_version, job };
  });
  if (!result) throw new HttpError(403, "Verify your staff password before continuing.");
  if (result.job) scheduleIdentityMail([result.job]);
  return { status: result.status, version: result.version, queued: Boolean(result.job) };
}

export async function recoverSuspendedAccount(request: Request, link: string, password: string, requestId: string) {
  await limitIdentity(request, "lifecycle_recovery", link);
  const result = await transaction(async client => {
    const target = await lockLifecycleRecovery<Target>(client, link);
    if (!target) return;
    const audit = { target: target.id, actor: target.id, actorType: "public", requestId } as const;
    const approver = target.status === "suspended" && target.emailVerified
      ? await lifecycleRecoveryApproval(client, target, link) : undefined;
    const approval = approver ? (await client.query<{ account_role: string }>(
      "SELECT account_role FROM palonex_private.admin_staff WHERE user_id=$1 AND enabled", [approver])).rows[0] : undefined;
    const credential = approval && capabilityAllowed("accounts", approval.account_role, "recover") ?
      (await client.query<{ password: string | null }>(
        `SELECT password FROM palonex_private.identity_account WHERE "userId"=$1 AND "providerId"='credential'`, [target.id])).rows[0] : undefined;
    if (!credential?.password || !await verifyPassword({ hash: credential.password, password })
      || await lifecycleRecoveryApproval(client, target, link) !== approver) {
      await recordAccountSecurity(client, { ...audit, actor: "identity-policy", actorType: "system", action: "recover_denied", outcome: "denied" });
      return;
    }
    const { updated, affected } = await transition(client, target, "active", target.id, requestId);
    const job = await lifecycleNotice(client, updated, "lifecycle_active", requestId);
    await recordAccountSecurity(client, { ...audit, action: "recover_completed", outcome: "succeeded", affected });
    return job;
  });
  if (!result) throw new HttpError(400, "Recovery could not be completed. Contact PaLoNex support.");
  scheduleIdentityMail([result]);
}
