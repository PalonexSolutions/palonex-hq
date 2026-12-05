import "server-only";
import type { LifecycleAction } from "../../features/admin/account-lifecycle.ts";
import type { PoolClient } from "pg";
import type { AccountSecurityReason } from "../../features/admin/account-security.ts";
import { getDatabase, transaction } from "./database.ts";
import { getAdminAuth, limitLogin, requireAdmin } from "./admin-auth.ts";
import { capabilityAllowed } from "./staff-capabilities.ts";
import { HttpError } from "./http.ts";

export type Staff = Awaited<ReturnType<typeof requireAdmin>>;
type SecurityAction = "revoke_sessions" | "require_password_reset";
type SecurityEvent = {
  target: string;
  actor: string;
  actorType: "staff" | "public" | "system";
  action: SecurityAction | "complete_password_reset" | "send_password_reset" | "resend_verification" | "verify_email"
    | "email_change_requested" | "email_change_superseded" | "email_change_expired" | "email_change_completed"
    | "old_address_notice_queued" | "email_delivery_failed" | "email_delivery_cancelled"
    | LifecycleAction | "suspend_initiated" | "reactivate_initiated" | "soft_delete_initiated"
    | "recover_completed" | "recover_denied" | "lifecycle_links_invalidated"
    | "lifecycle_notice_queued" | "lifecycle_notice_cancelled" | "lifecycle_notice_failed"
    | "public_sign_in" | "profile_updated" | "self_email_verified";
  requestId: string;
  outcome: "succeeded" | "denied";
  reason?: AccountSecurityReason;
  affected?: number;
};

export async function recordAccountSecurity(client: PoolClient, event: SecurityEvent) {
  await client.query(`INSERT INTO palonex_private.account_security_audit
    (target_id, actor_id, actor_type, action, outcome, reason_code, affected_sessions, request_id)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
  [event.target, event.actor, event.actorType, event.action, event.outcome, event.reason ?? null, event.affected ?? null, event.requestId]);
}

// Call while holding the public user row lock. Audit cancellation with the same state change.
export async function cancelPendingEmailChange(client: PoolClient, target: string, requestId: string) {
  const { rows } = await client.query<{ kind: string; expired: boolean }>(`
    UPDATE palonex_private.identity_mail SET consumed_at=clock_timestamp(),payload=NULL
    WHERE user_id=$1 AND kind IN ('change','change_notice') AND consumed_at IS NULL AND payload IS NOT NULL
    RETURNING kind, expires_at<=clock_timestamp() AS expired`, [target]);
  const change = rows.find(row => row.kind === "change");
  if (!change) return;
  await recordAccountSecurity(client, { target, actor: "identity-policy", actorType: "system",
    action: change.expired ? "email_change_expired" : "email_change_superseded", outcome: "succeeded", requestId });
}

function unavailable() {
  return new HttpError(404, "Public account unavailable.");
}

export async function accountSecurityStatus(id: string) {
  const { rows: [row] } = await getDatabase().query<{ resetRequired: boolean }>(
    `SELECT reset_required AS "resetRequired" FROM palonex_private.identity_user WHERE id=$1 AND status<>'soft_deleted'`, [id]);
  if (!row) throw unavailable();
  return row;
}

export async function accountSecurityAudit(id: string, domain: "security" | "email" | "lifecycle" = "security") {
  const { rows } = await getDatabase().query<{
    id: string; actorId: string; actorType: "staff" | "public" | "system"; actorName: string | null;
    action: SecurityEvent["action"]; outcome: SecurityEvent["outcome"]; reason: AccountSecurityReason | null;
    affectedSessions: number | null; createdAt: Date; requestId: string;
  }>(`
    SELECT a.id, a.actor_id AS "actorId", a.actor_type AS "actorType", u.name AS "actorName",
           a.action, a.outcome, a.reason_code AS reason, a.affected_sessions AS "affectedSessions",
           a.created_at AS "createdAt", a.request_id AS "requestId"
    FROM palonex_private.account_security_audit a
    LEFT JOIN palonex_private.admin_user u ON a.actor_type='staff' AND u.id=a.actor_id
    WHERE a.target_id=$1 AND CASE
      WHEN a.action IN ('revoke_sessions','require_password_reset','complete_password_reset') THEN 'security'
      WHEN a.action IN ('suspend','reactivate','soft_delete','recover','suspend_initiated','reactivate_initiated',
        'soft_delete_initiated','recover_completed','recover_denied','lifecycle_links_invalidated',
        'lifecycle_notice_queued','lifecycle_notice_cancelled','lifecycle_notice_failed') THEN 'lifecycle'
      WHEN a.action IN ('public_sign_in','profile_updated','self_email_verified') THEN 'activity'
      ELSE 'email' END=$2
    ORDER BY a.created_at DESC, a.id DESC LIMIT 20`, [id, domain]);
  return rows;
}

export async function reauthenticateStaff(request: Request, actor: Staff, password: string) {
  await limitLogin(request, actor.id, "reauthentication");
  const result = await getAdminAuth().api.verifyPassword({
    headers: request.headers, body: { password }, asResponse: true,
  });
  if (result.status >= 500) throw new Error("Staff password verification unavailable.");
  if (!result.ok) throw new HttpError(401, "Staff password verification failed.");
  const { rowCount } = await getDatabase().query(`
    UPDATE palonex_private.admin_session s SET reauthenticated_at=clock_timestamp()
    FROM palonex_private.admin_staff a WHERE s.id=$1 AND s."userId"=$2
      AND a.user_id=s."userId" AND a.enabled AND s."expiresAt">clock_timestamp()`, [actor.sessionId, actor.id]);
  if (!rowCount) throw new HttpError(401, "Administrator authentication required.");
}

export async function accountActionStaff(client: PoolClient, actor: Staff,
  action: SecurityAction | LifecycleAction | "send_password_reset" | "resend_verification" | "verify_email") {
  const { rows: [staff] } = await client.query<{ role: string | null; fresh: boolean; recovery_version: string }>(`
    SELECT a.account_role AS role,a.recovery_authorization_version AS recovery_version, COALESCE(s.reauthenticated_at >
      clock_timestamp()-interval '5 minutes' AND s.reauthenticated_at <= clock_timestamp(), false) AS fresh
    FROM palonex_private.admin_staff a JOIN palonex_private.admin_session s ON s."userId"=a.user_id
    WHERE a.user_id=$1 AND a.enabled AND s.id=$2 AND s."expiresAt">clock_timestamp()`, [actor.id, actor.sessionId]);
  if (!staff) throw new HttpError(401, "Administrator authentication required.");
  if (!capabilityAllowed("accounts", staff.role, action)) throw new HttpError(403, "Account security access is required.");
  return staff;
}

export async function activeRecoveryApproval(db: Pick<PoolClient, "query">, reference: string | undefined) {
  const [staffId, approvalVersion] = reference?.split(":") ?? [];
  if (!staffId || !approvalVersion) return false;
  const { rows: [approval] } = await db.query<{ account_role: string }>(`
    SELECT account_role FROM palonex_private.admin_staff
    WHERE user_id=$1 AND enabled AND recovery_authorization_version::text=$2`, [staffId, approvalVersion]);
  return !!approval && capabilityAllowed("accounts", approval.account_role, "recover");
}

export async function changeAccountSecurity(actor: Staff, target: string, action: SecurityAction, reason: AccountSecurityReason, requestId: string) {
  const result = await transaction(async client => {
    const { rowCount } = await client.query(
      "SELECT 1 FROM palonex_private.identity_user WHERE id=$1 AND status<>'soft_deleted' FOR UPDATE", [target]);
    const staff = await accountActionStaff(client, actor, action);
    if (!rowCount) throw unavailable();
    const event = { target, actor: actor.id, actorType: "staff", action, requestId } as const;
    if (!staff.fresh) {
      await recordAccountSecurity(client, { ...event, outcome: "denied" });
      return null;
    }
    if (action === "require_password_reset") {
      await cancelPendingEmailChange(client, target, requestId);
      await client.query(`UPDATE palonex_private.identity_user
        SET reset_required=true, reset_generation=reset_generation+1 WHERE id=$1`, [target]);
      await client.query(`UPDATE palonex_private.identity_mail SET consumed_at=clock_timestamp(), payload=NULL
        WHERE user_id=$1 AND kind='reset' AND consumed_at IS NULL`, [target]);
    }
    const { rowCount: removed } = await client.query(
      'DELETE FROM palonex_private.identity_session WHERE "userId"=$1', [target]);
    const affectedSessions = removed ?? 0;
    await recordAccountSecurity(client, { ...event, outcome: "succeeded", reason, affected: affectedSessions });
    return { affectedSessions };
  });
  if (!result) throw new HttpError(403, "Verify your staff password before continuing.");
  return result;
}
