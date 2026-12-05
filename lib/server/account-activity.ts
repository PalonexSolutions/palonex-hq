import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { PoolClient } from "pg";
import { z } from "zod";
import {
  activitySources, eventKey, type AccountOperations, type ActivityDetail, type ActivityEvent, type ActivityFilters, type ActivityPage,
} from "../../features/admin/account-activity.ts";
import { accountSecurityReasons } from "../../features/admin/account-security.ts";
import { transaction } from "./database.ts";
import { HttpError } from "./http.ts";
import { identityKey } from "./identity-config.ts";

const descriptions = {
  public_sign_in: ["authentication", "Account sign-in", "A public account session was issued."],
  profile_updated: ["account", "Profile updated", "The account holder updated their profile."],
  self_email_verified: ["email", "Email verified", "The account holder completed email verification."],
  registered: ["account", "Account created", "The account record was created."],
  revoke_sessions: ["security", "Session revocation", "Staff requested revocation of public sessions."],
  require_password_reset: ["security", "Password reset required", "Staff requested a password reset requirement."],
  complete_password_reset: ["authentication", "Password reset completed", "The password reset was committed."],
  send_password_reset: ["email", "Password reset email request", "Staff requested a password reset email."],
  resend_verification: ["email", "Verification email request", "Staff requested a verification email."],
  verify_email: ["email", "Manual email verification", "Staff reviewed verification of the current address."],
  email_change_requested: ["email", "Email change requested", "The account holder started an email change."],
  email_change_superseded: ["email", "Email change superseded", "An earlier email change ceased to apply."],
  email_change_expired: ["email", "Email change expired", "The email change window ended."],
  email_change_completed: ["email", "Email changed", "The verified address change was committed."],
  old_address_notice_queued: ["notifications", "Previous-address notice queued", "A notice was queued for the previous address."],
  email_delivery_failed: ["notifications", "Email submission failed", "The worker recorded a terminal submission failure."],
  email_delivery_cancelled: ["notifications", "Email cancelled", "The worker marked the email obsolete."],
  suspend: ["lifecycle", "Account suspension", "Staff requested suspension of the account."],
  reactivate: ["lifecycle", "Account reactivation", "Staff requested reactivation of the account."],
  soft_delete: ["lifecycle", "Account soft deletion", "Staff requested soft deletion of the account."],
  recover: ["recovery", "Recovery authorization", "Staff reviewed authorization to recover the suspended account."],
  suspend_initiated: ["administration", "Suspension initiated", "The suspension transaction recorded its initiation."],
  reactivate_initiated: ["administration", "Reactivation initiated", "The reactivation transaction recorded its initiation."],
  soft_delete_initiated: ["administration", "Soft deletion initiated", "The soft deletion transaction recorded its initiation."],
  recover_completed: ["recovery", "Recovery completed", "The account recovery was committed."],
  recover_denied: ["recovery", "Recovery denied", "The recovery request did not satisfy the required checks."],
  lifecycle_links_invalidated: ["lifecycle", "Account links invalidated", "The lifecycle transaction invalidated prior account links."],
  lifecycle_notice_queued: ["notifications", "Lifecycle notice queued", "The lifecycle transaction queued a notice."],
  lifecycle_notice_cancelled: ["notifications", "Lifecycle notice cancelled", "A lifecycle notice became obsolete."],
  lifecycle_notice_failed: ["notifications", "Lifecycle notice submission failed", "The worker recorded a terminal submission failure."],
  legacy_active: ["lifecycle", "Account reactivated", "The legacy lifecycle audit recorded reactivation."],
  legacy_suspended: ["lifecycle", "Account suspended", "The legacy lifecycle audit recorded suspension."],
  legacy_soft_deleted: ["lifecycle", "Account soft deleted", "The legacy lifecycle audit recorded soft deletion."],
  provider_accepted: ["notifications", "Email accepted by provider", "The worker recorded a successful provider submission."],
  unknown: ["administration", "Account event", "Additional event information is unavailable."],
} as const satisfies Record<string, readonly [ActivityEvent["category"], string, string]>;
type Action = keyof typeof descriptions;
const catalog = JSON.stringify(Object.entries(descriptions).map(([action, [category, title, description]]) => ({
  action, category, title, description,
})));

const formatTime = (column: string) => `to_char(${column} AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;
const utcTime = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/u);
const cursorShape = z.strictObject({ at: utcTime, anchor: utcTime, key: eventKey });

function cursorMac(body: string, binding: string) {
  return createHmac("sha256", identityKey("account-activity-cursor"))
    .update(binding).update("\0").update(body).digest("base64url");
}

function decodeCursor(cursor: string | undefined, binding: string) {
  if (!cursor) return;
  const [body, signature, extra] = cursor.split(".");
  if (!body || !signature || extra !== undefined) throw new HttpError(400, "The activity page link is invalid.");
  const expected = cursorMac(body, binding);
  if (signature.length !== expected.length || !/^[\w-]+$/u.test(signature)
    || !timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) {
    throw new HttpError(400, "The activity page link is invalid.");
  }
  try {
    const position = cursorShape.parse(JSON.parse(Buffer.from(body, "base64url").toString("utf8")));
    const age = Date.now() - Date.parse(position.anchor);
    if (!Number.isFinite(age) || age >= 15 * 60_000) throw new Error("Expired cursor");
    return position;
  }
  catch { throw new HttpError(400, "The activity page link is invalid."); }
}

type Row = { source_rank: number; sort_id: string; at: string; action: string; outcome: ActivityEvent["outcome"];
  actor: ActivityEvent["actor"]; actor_reference: string | null; reason: string | null; request_id: string | null; affected_sessions: number | null };

export function projectActivitySummary(row: Row): ActivityEvent {
  const action = Object.hasOwn(descriptions, row.action) ? row.action as Action : "unknown";
  const [category, title, description] = descriptions[action];
  return { key: `${row.source_rank}:${row.sort_id}`, category, action, title, description,
    actor: row.actor, outcome: row.outcome, at: row.at, source: activitySources[row.source_rank - 1] };
}

async function accountScope(client: PoolClient, id: string) {
  const { rows: [account] } = await client.query<{ version: number; now: string }>(`
    SELECT lifecycle_version AS version,${formatTime("clock_timestamp()")} AS now
    FROM palonex_private.identity_user WHERE id=$1 AND status<>'soft_deleted'`, [id]);
  if (!account) throw new HttpError(404, "Account activity unavailable.");
  return account;
}

// The ID cutoff removes the last lifecycle_version legacy rows. Since 013 every
// lifecycle version increment writes exactly one mirror row in the same transaction.
const sources = [
  {
    rank: 1, at: 'u."createdAt"', sort: 'u.id', native: 'u.id', cast: 'text',
    from: "palonex_private.identity_user u", where: "u.id=$1",
    columns: "'registered' AS action,'recorded' AS outcome,'unavailable' AS actor,NULL::text AS actor_reference,NULL::text AS reason,NULL::text AS request_id,NULL::int AS affected_sessions",
  },
  {
    rank: 2, at: "a.created_at", sort: "a.id::text", native: "a.id", cast: "uuid",
    from: "palonex_private.account_security_audit a", where: "a.target_id=$1::uuid",
    columns: `a.action,CASE
      WHEN a.action IN ('email_delivery_failed','lifecycle_notice_failed') THEN 'failed'
      WHEN a.action IN ('email_delivery_cancelled','lifecycle_notice_cancelled','email_change_superseded') THEN 'cancelled'
      WHEN a.action IN ('old_address_notice_queued','lifecycle_notice_queued') THEN 'queued'
      ELSE a.outcome END AS outcome,a.actor_type AS actor,
      a.actor_id AS actor_reference,a.reason_code AS reason,a.request_id::text AS request_id,a.affected_sessions`,
  },
  {
    rank: 3, at: "a.created_at", sort: "lpad(a.id::text,20,'0')", native: "a.id", cast: "bigint",
    from: "palonex_private.identity_audit a",
    where: `a.user_id=$1 AND ($15::int=0 OR a.id<=(
      WITH account_ids AS MATERIALIZED (SELECT id FROM palonex_private.identity_audit
        WHERE user_id=$1)
      SELECT id FROM account_ids ORDER BY id DESC OFFSET $15 LIMIT 1
    ))`,
    columns: `'legacy_'||a.new_status AS action,'succeeded' AS outcome,'staff' AS actor,
      a.actor_id AS actor_reference,NULL::text AS reason,NULL::text AS request_id,NULL::int AS affected_sessions`,
  },
  {
    rank: 4, at: "m.sent_at", sort: "m.id::text", native: "m.id", cast: "uuid",
    from: "palonex_private.identity_mail m", where: "m.user_id=$1 AND m.sent_at IS NOT NULL",
    columns: `'provider_accepted' AS action,'provider_accepted' AS outcome,'system' AS actor,
      NULL::text AS actor_reference,NULL::text AS reason,m.request_id::text AS request_id,NULL::int AS affected_sessions`,
  },
] as const;

const activityQuery = `
  WITH catalog AS MATERIALIZED (
    SELECT * FROM jsonb_to_recordset($2::jsonb) AS definitions(action text, category text, title text, description text)
  ), events AS (
    ${sources.map(s => `(
      SELECT ${s.rank} AS source_rank,${s.sort} AS sort_id,${s.at} AS event_at,
        COALESCE(catalog.action,'unknown') AS action,x.outcome,x.actor,x.actor_reference,x.reason,x.request_id,x.affected_sessions
      FROM ${s.from}
      CROSS JOIN LATERAL (SELECT ${s.columns}) x
      LEFT JOIN catalog ON catalog.action=x.action
      WHERE ${s.where}
        AND ${s.at}<=$3::timestamptz
        AND ($4::timestamptz IS NULL OR ${s.at}>=$4)
        AND ($5::timestamptz IS NULL OR ${s.at}<$5 + interval '24 hours')
        AND ($6::text IS NULL OR COALESCE(catalog.category,'administration')=$6)
        AND ($7::text IS NULL OR x.outcome=$7)
        AND ($8::text IS NULL OR x.actor=$8)
        AND ($9::text IS NULL OR strpos(lower(COALESCE(catalog.title,'Account event')||' '||COALESCE(catalog.description,'')),lower($9))>0)
        AND ($10::int IS NULL OR ${s.rank}=$10)
        AND ($11::timestamptz IS NULL OR ${s.at}<=$11)
        AND ($11::timestamptz IS NULL OR ${s.at}<$11 OR (${s.at}=$11 AND
          (${s.rank}<$12::int OR (${s.rank}=$12 AND ${s.native}<CASE WHEN $12=${s.rank} THEN ($13::text)::${s.cast} END))))
        AND ($14::text IS NULL OR ${s.native}=CASE WHEN $10=${s.rank} THEN ($14::text)::${s.cast} END)
      ORDER BY ${s.at} DESC,${s.native} DESC LIMIT $16
    )`).join(" UNION ALL ")}
  )
  SELECT source_rank,sort_id,${formatTime("event_at")} AS at,action,outcome,actor,actor_reference,reason,request_id,affected_sessions
  FROM events ORDER BY event_at DESC,source_rank DESC,sort_id COLLATE "C" DESC LIMIT $16`;

function queryArguments(id: string, account: { now: string; version: number }, filters: ActivityFilters,
  limit: number, cursor?: z.infer<typeof cursorShape>, key?: string) {
  const [rank, sortId] = key?.split(":") ?? [];
  const [cursorRank, cursorId] = cursor?.key.split(":") ?? [];
  return [id, catalog, cursor?.anchor ?? account.now, filters.from ? `${filters.from}T00:00:00Z` : null, filters.to ? `${filters.to}T00:00:00Z` : null,
    filters.category ?? null, filters.outcome ?? null, filters.actor ?? null, filters.search || null,
    rank ? Number(rank) : filters.source ? activitySources.indexOf(filters.source) + 1 : null,
    cursor?.at ?? null, cursorRank ? Number(cursorRank) : null, cursorId ?? null, sortId ?? null, account.version, limit];
}

export async function accountActivity(id: string, staffId: string, filters: ActivityFilters,
  pageSize: number, cursor?: string): Promise<ActivityPage> {
  const binding = createHash("sha256").update(JSON.stringify([id, staffId, Object.entries(filters).sort(), pageSize])).digest("base64url");
  const position = decodeCursor(cursor, binding);
  return transaction(async client => {
    const account = await accountScope(client, id);
    const { rows } = await client.query<Row>(activityQuery, queryArguments(id, account, filters, pageSize + 1, position));
    const events = rows.slice(0, pageSize).map(projectActivitySummary);
    const last = events.at(-1);
    const body = last && rows.length > pageSize
      ? Buffer.from(JSON.stringify({ at: last.at, key: last.key, anchor: position?.anchor ?? account.now })).toString("base64url")
      : null;
    return { events, nextCursor: body ? `${body}.${cursorMac(body, binding)}` : null };
  }, undefined, 5000, true);
}

const uuid = z.uuid();
export async function accountActivityDetail(id: string, key: string): Promise<ActivityDetail> {
  return transaction(async client => {
    const account = await accountScope(client, id);
    const { rows: [row] } = await client.query<Row>(activityQuery, queryArguments(id, account, {}, 1, undefined, key));
    if (!row) throw new HttpError(404, "Account activity unavailable.");
    const reason = row.reason && Object.hasOwn(accountSecurityReasons, row.reason)
      ? accountSecurityReasons[row.reason as keyof typeof accountSecurityReasons] : null;
    return { ...projectActivitySummary(row), reason,
      actorReference: row.actor === "staff" && uuid.safeParse(row.actor_reference).success ? row.actor_reference : null,
      requestId: row.request_id, affectedSessions: row.affected_sessions };
  }, undefined, 5000, true);
}

export async function accountNotificationStatus(id: string): Promise<AccountOperations> {
  return transaction(async client => {
    const account = await accountScope(client, id);
    const { rows } = await client.query<AccountOperations["mail"][number]>(`
      SELECT kind AS purpose,attempts,${formatTime("expires_at")} AS "expiresAt",${formatTime("sent_at")} AS "providerAcceptedAt",
        CASE WHEN sent_at IS NOT NULL THEN 'provider_accepted'
          WHEN terminal_outcome IS NOT NULL THEN terminal_outcome
          WHEN terminal_at IS NOT NULL AND consumed_at IS NULL THEN 'failed'
          WHEN consumed_at IS NOT NULL THEN 'closed'
          WHEN expires_at<=$2::timestamptz THEN 'expired'
          WHEN lease IS NOT NULL AND available_at>$2::timestamptz THEN 'leased'
          WHEN attempts>0 THEN 'retry_pending'
          ELSE 'queued' END AS state
      FROM palonex_private.identity_mail WHERE user_id=$1 ORDER BY expires_at DESC,id DESC LIMIT 20`, [id, account.now]);
    return { asOf: account.now, mail: rows };
  }, undefined, 5000, true);
}
