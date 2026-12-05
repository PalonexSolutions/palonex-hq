import "server-only";
import type { PoolClient } from "pg";
import type { AccountSecurityReason } from "../../features/admin/account-security.ts";
import { getDatabase, transaction } from "./database.ts";
import { getAdminAuth, limitLogin, requireAdmin } from "./admin-auth.ts";
import { capabilityAllowed } from "./staff-capabilities.ts";
import { HttpError } from "./http.ts";

type Staff = Awaited<ReturnType<typeof requireAdmin>>;
type SecurityAction = "revoke_sessions" | "require_password_reset";
type SecurityEvent = {
  target: string;
  actor: string;
  actorType: "staff" | "public";
  action: SecurityAction | "complete_password_reset";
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

function unavailable() {
  return new HttpError(404, "Public account unavailable.");
}

export async function accountSecurityStatus(id: string) {
  const { rows: [row] } = await getDatabase().query<{ resetRequired: boolean }>(
    'SELECT reset_required AS "resetRequired" FROM palonex_private.identity_user WHERE id=$1', [id]);
  if (!row) throw unavailable();
  return row;
}

export async function accountSecurityAudit(id: string) {
  const { rows } = await getDatabase().query<{
    id: string; actorId: string; actorType: "staff" | "public"; actorName: string | null;
    action: SecurityEvent["action"]; outcome: SecurityEvent["outcome"]; reason: AccountSecurityReason | null;
    affectedSessions: number | null; createdAt: Date; requestId: string;
  }>(`
    SELECT a.id, a.actor_id AS "actorId", a.actor_type AS "actorType", u.name AS "actorName",
           a.action, a.outcome, a.reason_code AS reason, a.affected_sessions AS "affectedSessions",
           a.created_at AS "createdAt", a.request_id AS "requestId"
    FROM palonex_private.account_security_audit a
    LEFT JOIN palonex_private.admin_user u ON a.actor_type='staff' AND u.id=a.actor_id
    WHERE a.target_id=$1 ORDER BY a.created_at DESC, a.id DESC LIMIT 20`, [id]);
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

export async function changeAccountSecurity(actor: Staff, target: string, action: SecurityAction, reason: AccountSecurityReason, requestId: string) {
  const result = await transaction(async client => {
    const { rowCount } = await client.query(
      "SELECT 1 FROM palonex_private.identity_user WHERE id=$1 FOR UPDATE", [target]);
    const { rows: [staff] } = await client.query<{ role: string | null; fresh: boolean }>(`
      SELECT a.account_role AS role, COALESCE(s.reauthenticated_at >
        clock_timestamp()-interval '5 minutes' AND s.reauthenticated_at <= clock_timestamp(), false) AS fresh
      FROM palonex_private.admin_staff a JOIN palonex_private.admin_session s ON s."userId"=a.user_id
      WHERE a.user_id=$1 AND a.enabled AND s.id=$2 AND s."expiresAt">clock_timestamp()`, [actor.id, actor.sessionId]);
    if (!staff) throw new HttpError(401, "Administrator authentication required.");
    if (!capabilityAllowed("accounts", staff.role, action)) throw new HttpError(403, "Account security access is required.");
    if (!rowCount) throw unavailable();
    const event = { target, actor: actor.id, actorType: "staff", action, requestId } as const;
    if (!staff.fresh) {
      await recordAccountSecurity(client, { ...event, outcome: "denied" });
      return null;
    }
    if (action === "require_password_reset") {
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
