import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { after } from "next/server.js";
import { getDatabase, transaction } from "./database.ts";
import { identityConfig, identityKey } from "./identity-config.ts";
import { activeRecoveryApproval, recordAccountSecurity } from "./account-security.ts";
import { HttpError } from "./http.ts";
import { PermanentMailFailure, type MailProvider } from "./notifications.ts";
import { mailWorkersEnabled, workerProvider } from "./worker.ts";

export type AuthMailKind = "verify" | "reset";
export type LifecycleMail = "lifecycle_suspended" | "lifecycle_active" | "lifecycle_deleted" | "lifecycle_recovery";
type Kind = LifecycleMail | AuthMailKind | "change" | "change_notice" | "changed_old" | "changed_new" | "verified_notice";
type MailSelection = { jobId: string; kind: Kind };
type Payload = { recipient: string; link: string; userId: string; kind: Kind; version: number; lifecycle?: number; authorizedBy?: string; source?: string; token?: string };
export type MailTarget = { id: string; email: string; email_version: number; reset_generation: string; lifecycle_version?: number };
const digest = (link: string) => createHash("sha256").update(link).digest("base64url");

function encrypt(value: Payload, id: string) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", identityKey("mail"), nonce).setAAD(Buffer.from(id));
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(value)), cipher.final()]);
  return Buffer.concat([nonce, cipher.getAuthTag(), encrypted]).toString("base64url");
}

function decrypt(value: string, id: string): Payload {
  const bytes = Buffer.from(value, "base64url");
  const cipher = createDecipheriv("aes-256-gcm", identityKey("mail"), bytes.subarray(0, 12))
    .setAAD(Buffer.from(id)).setAuthTag(bytes.subarray(12, 28));
  return JSON.parse(Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString("utf8"));
}

export async function queueBoundMail(client: PoolClient, target: MailTarget, kind: Kind, recipient: string,
  requestId: string, token?: string, authorizedBy?: string): Promise<MailSelection> {
  const id = randomUUID();
  const link = randomBytes(32).toString("base64url");
  const lifecycle = kind.startsWith("lifecycle_") ? target.lifecycle_version : undefined;
  await client.query(`
    UPDATE palonex_private.identity_mail SET consumed_at=clock_timestamp(), payload=NULL
    WHERE user_id=$1 AND kind=$2 AND consumed_at IS NULL`, [target.id, kind]);
  await client.query(`
    INSERT INTO palonex_private.identity_mail
      (id,user_id,kind,digest,payload,expires_at,reset_generation,email_version,request_id,lifecycle_version)
    VALUES ($1,$2,$3,$4,$5,clock_timestamp()+make_interval(secs=>$6),$7,$8,$9,$10)`,
  [id, target.id, kind, digest(link), encrypt({ recipient, link, token, userId: target.id, kind, version: target.email_version, lifecycle, authorizedBy, source: kind === "change" ? target.email : undefined }, id),
    kind === "verify" ? 3600 : 1800, target.reset_generation, target.email_version, requestId, lifecycle ?? null]);
  return { jobId: id, kind };
}

export async function enqueueIdentityEmail(kind: AuthMailKind, userId: string, token: string,
  expected?: { email: string; version: number; generation: string }) {
  const job = await transaction(async client => {
    const { rows: [target] } = await client.query<MailTarget>(`
      SELECT id,email,email_version,reset_generation FROM palonex_private.identity_user
      WHERE id=$1 AND status='active' AND ($2 <> 'verify' OR NOT "emailVerified") FOR UPDATE`, [userId, kind]);
    if (!target || (expected && (target.email !== expected.email || target.email_version !== expected.version || target.reset_generation !== expected.generation))) return;
    return queueBoundMail(client, target, kind, target.email, randomUUID(), token);
  });
  if (job) scheduleIdentityMail([job]);
}

export function scheduleIdentityMail(jobs: MailSelection[]) {
  if (!jobs.length || !mailWorkersEnabled()) return;
  try {
    after(async () => {
      const from = process.env.IDENTITY_EMAIL_FROM;
      for (const job of jobs) {
        try {
          if (!from) throw new Error("Identity mail sender is missing.");
          await deliverIdentityMail(workerProvider(), from, job);
        } catch {
          console.warn(JSON.stringify({ event: "identity.mail_immediate_failed", id: job.jobId }));
        }
      }
    });
  } catch {
    console.warn(JSON.stringify({ event: "identity.mail_immediate_not_scheduled" }));
  }
}

export async function consumeEmailChange(client: PoolClient, target: MailTarget, link: string) {
  const { rows: [row] } = await client.query<{ id: string; payload: string }>(`
    UPDATE palonex_private.identity_mail SET consumed_at=clock_timestamp()
    WHERE user_id=$1 AND kind='change' AND digest=$2 AND email_version=$3 AND reset_generation=$4
      AND consumed_at IS NULL AND payload IS NOT NULL AND expires_at>clock_timestamp()
    RETURNING id,payload`, [target.id, digest(link), target.email_version, target.reset_generation]);
  if (!row) throw new HttpError(400, "This link is invalid, expired or already used. Request a new link.");
  const payload = decrypt(row.payload, row.id);
  if (payload.userId !== target.id || payload.kind !== "change" || payload.version !== target.email_version || payload.source !== target.email) {
    throw new Error("Invalid encrypted identity job.");
  }
  return payload.recipient;
}

export async function lockLifecycleRecovery<T extends MailTarget>(client: PoolClient, link: string) {
  const { rows: [target] } = await client.query<T & { status: string; emailVerified: boolean }>(`
    SELECT u.id,u.email,u.email_version,u.reset_generation,u.lifecycle_version,u.status,u."emailVerified"
    FROM palonex_private.identity_user u JOIN palonex_private.identity_mail m ON m.user_id=u.id
    WHERE m.digest=$1 AND m.kind='lifecycle_recovery' FOR UPDATE OF u`, [digest(link)]);
  return target;
}

export async function lifecycleRecoveryApproval(client: PoolClient, target: MailTarget, link: string) {
  const { rows: [row] } = await client.query<{ id: string; payload: string }>(`
    SELECT id,payload FROM palonex_private.identity_mail
    WHERE user_id=$1 AND kind='lifecycle_recovery' AND digest=$2 AND email_version=$3 AND reset_generation=$4
      AND lifecycle_version=$5 AND consumed_at IS NULL AND payload IS NOT NULL AND expires_at>clock_timestamp()`,
  [target.id, digest(link), target.email_version, target.reset_generation, target.lifecycle_version]);
  if (!row) return;
  const payload = decrypt(row.payload, row.id);
  if (payload.userId === target.id && payload.kind === "lifecycle_recovery" && payload.version === target.email_version
    && payload.lifecycle === target.lifecycle_version && payload.recipient === target.email) {
    return payload.authorizedBy;
  }
}

export async function lockResetTarget(client: PoolClient, link: string, kind: AuthMailKind = "reset") {
  // Enqueue and staff reset also lock the user before modifying mail rows.
  const { rows: [row] } = await client.query<{ id: string; reset_generation: string }>(`
    SELECT u.id,u.reset_generation FROM palonex_private.identity_user u
    JOIN palonex_private.identity_mail m ON m.user_id=u.id
    WHERE m.digest=$1 AND m.kind=$2 FOR UPDATE OF u`, [digest(link), kind]);
  if (!row) throw new HttpError(400, "This link is invalid, expired or already used. Request a new link.");
  return row;
}

export async function consumeIdentityLink(kind: "verify", link: string, client?: PoolClient): Promise<string>;
export async function consumeIdentityLink(kind: "reset", link: string, client: PoolClient, targetId: string): Promise<string>;
export async function consumeIdentityLink(kind: Kind, link: string, client?: PoolClient, targetId?: string) {
  const db = client ?? getDatabase();
  // The encrypted payload is retained until use or expiry, including after successful delivery.
  const { rows } = await db.query<{ id: string; payload: string; email: string; email_version: number; user_id: string }>(`
    UPDATE palonex_private.identity_mail AS m SET consumed_at=now()
    FROM palonex_private.identity_user AS u
    WHERE m.user_id=u.id AND m.digest=$1 AND m.kind=$2 AND m.consumed_at IS NULL
      AND m.email_version=u.email_version AND m.expires_at > clock_timestamp() AND m.payload IS NOT NULL AND u.status='active'
      AND (($2 = 'verify' AND NOT u."emailVerified") OR
           ($2 = 'reset' AND u.id=$3 AND m.reset_generation=u.reset_generation))
    RETURNING m.id,m.payload,m.email_version,m.user_id,u.email`, [digest(link), kind, targetId ?? null]);
  const row = rows[0];
  if (!row) throw new HttpError(400, "This link is invalid, expired or already used. Request a new link.");
  const { token, recipient, userId, kind: purpose, version } = decrypt(row.payload, row.id);
  if (!token || recipient !== row.email || userId !== row.user_id || purpose !== kind || version !== row.email_version) throw new Error("Invalid encrypted identity job.");
  await db.query("UPDATE palonex_private.identity_mail SET payload=NULL WHERE id=$1", [row.id]);
  return token;
}

export function identityMailLink(kind: AuthMailKind | "change" | "lifecycle_recovery", ciphertext: string, id: string) {
  const { link } = decrypt(ciphertext, id);
  // Fragments stay in the browser and out of HTTP access logs.
  return `${identityConfig().origin}/${messages[kind].path}#${link}`;
}

const messages: Record<Kind, { subject: string; path?: string; notice?: string }> = {
  verify: { subject: "Verify your PaLoNex account", path: "verify-email" },
  reset: { subject: "Reset your PaLoNex password", path: "reset-password" },
  change: { subject: "Confirm your new PaLoNex email address", path: "account/confirm-email" },
  change_notice: { subject: "PaLoNex email change requested", notice: "If you did not request this change, sign in and review your security settings." },
  changed_old: { subject: "Your PaLoNex email address changed", notice: "Contact PaLoNex support if you did not authorize this change." },
  changed_new: { subject: "Your PaLoNex email address changed", notice: "You can now use this address to sign in." },
  lifecycle_suspended: { subject: "Your PaLoNex account was suspended", notice: "Contact PaLoNex support if you need help with your account." },
  lifecycle_active: { subject: "Your PaLoNex account was reactivated", notice: "Any existing verification or password-reset requirements still apply." },
  lifecycle_deleted: { subject: "Your PaLoNex account was marked for deletion", notice: "Contact PaLoNex support if you did not expect this change." },
  lifecycle_recovery: { subject: "PaLoNex account recovery authorized", path: "recover-account" },
  verified_notice: { subject: "Your PaLoNex email address was verified", notice: "Contact PaLoNex support if you did not expect this update." },
};

type DeliveryJob = { id: string; user_id: string; kind: Kind; payload: string; request_id: string; attempts: number; email_version: number; lifecycle_version: number | null };
export async function deliverIdentityMail(provider: MailProvider, from: string, selection?: MailSelection) {
  const db = getDatabase();
  const lease = randomUUID();
  const { rows } = await db.query<DeliveryJob>(`
    WITH jobs AS (
      SELECT m.id FROM palonex_private.identity_mail m
      WHERE m.consumed_at IS NULL AND m.payload IS NOT NULL
        AND ((m.sent_at IS NULL AND m.terminal_at IS NULL AND m.available_at<=now() AND m.expires_at>now())
          OR (m.kind='change' AND m.expires_at<=now() AND (m.lease IS NULL OR m.available_at<=now())))
        AND ($3::boolean OR (m.id=$2::uuid AND m.kind=$4))
      ORDER BY m.available_at, m.id LIMIT (CASE WHEN $3 THEN 5 ELSE 1 END) FOR UPDATE OF m SKIP LOCKED
    )
    UPDATE palonex_private.identity_mail m SET lease=$1,attempts=attempts+1,available_at=now()+interval '2 minutes'
    FROM jobs WHERE m.id=jobs.id RETURNING m.id,m.user_id,m.kind,m.payload,m.request_id,m.attempts,m.email_version,m.lifecycle_version`,
  [lease, selection?.jobId ?? null, selection === undefined, selection?.kind ?? null]);

  async function close(job: DeliveryJob, outcome: "cancelled" | "failed", expired = false) {
    await transaction(async client => {
      const { rowCount } = await client.query(`
        UPDATE palonex_private.identity_mail
        SET terminal_at=clock_timestamp(),terminal_outcome=$4,lease=NULL,
            consumed_at=CASE WHEN $3 THEN clock_timestamp() ELSE consumed_at END,
            payload=CASE WHEN $3 THEN NULL ELSE payload END
        WHERE id=$1 AND lease=$2 AND consumed_at IS NULL`, [job.id, lease, outcome === "cancelled", outcome]);
      if (!rowCount) return;
      await recordAccountSecurity(client, { target: job.user_id, actor: "identity-mail", actorType: "system",
        action: job.lifecycle_version !== null
          ? outcome === "cancelled" ? "lifecycle_notice_cancelled" : "lifecycle_notice_failed"
          : expired ? "email_change_expired" : outcome === "cancelled" ? "email_delivery_cancelled" : "email_delivery_failed",
        outcome: "denied", requestId: job.request_id });
    });
  }

  const results = await Promise.all(rows.map(async row => {
    let payload: Payload;
    try { payload = decrypt(row.payload, row.id); }
    catch {
      await close(row, "cancelled");
      return "skipped";
    }
    if (payload.userId !== row.user_id || payload.kind !== row.kind || payload.version !== row.email_version || (payload.lifecycle ?? null) !== row.lifecycle_version) {
      await close(row, "cancelled");
      return "skipped";
    }
    const { rows: [current] } = await db.query<{ valid: boolean; expired: boolean }>(`
      SELECT m.expires_at<=clock_timestamp() AS expired,
        (m.email_version=u.email_version AND CASE WHEN m.lifecycle_version IS NOT NULL THEN
           m.lifecycle_version=u.lifecycle_version AND $3=u.email AND
           CASE m.kind WHEN 'lifecycle_suspended' THEN u.status='suspended'
             WHEN 'lifecycle_recovery' THEN u.status='suspended' AND u."emailVerified" AND m.reset_generation=u.reset_generation
             WHEN 'lifecycle_deleted' THEN u.status='soft_deleted' ELSE u.status='active' END
         ELSE u.status='active' AND
         (m.kind NOT IN ('verify','reset','changed_new','verified_notice','change_notice') OR $3=u.email) AND
         (m.kind<>'verify' OR NOT u."emailVerified") AND
         (m.kind NOT IN ('reset','change') OR m.reset_generation=u.reset_generation) END) AS valid
      FROM palonex_private.identity_mail m JOIN palonex_private.identity_user u ON u.id=m.user_id
      WHERE m.id=$1 AND m.lease=$2 AND m.consumed_at IS NULL AND m.payload IS NOT NULL`,
    [row.id, lease, payload.recipient]);
    if (!current) return "skipped";
    if (!current.valid || current.expired || row.attempts > 5) {
      await close(row, current.valid && !current.expired ? "failed" : "cancelled", row.kind === "change" && current.expired);
      return "skipped";
    }
    if (row.kind === "lifecycle_recovery" && !await activeRecoveryApproval(db, payload.authorizedBy)) {
      await close(row, "cancelled");
      return "skipped";
    }
    const { subject, path, notice } = messages[row.kind];
    const url = path ? `${identityConfig().origin}/${path}#${payload.link}` : undefined;
    const detail = notice ?? "If you did not request this email, you can ignore it.";
    try {
      await provider.send({ from, to: payload.recipient, subject,
        text: `${subject}\n\n${url ? `${url}\n\n` : ""}${detail}`,
        html: `<p>${subject}</p>${url ? `<p><a href="${url}">Continue to PaLoNex</a></p>` : ""}<p>${detail}</p>`,
      }, `identity-${row.id}`);
      await db.query("UPDATE palonex_private.identity_mail SET sent_at=now(),lease=NULL WHERE id=$1 AND lease=$2", [row.id, lease]);
      return true;
    } catch (error) {
      if (error instanceof PermanentMailFailure || row.attempts >= 5) await close(row, "failed");
      else await db.query("UPDATE palonex_private.identity_mail SET available_at=now()+interval '5 minutes',lease=NULL WHERE id=$1 AND lease=$2", [row.id, lease]);
      console.warn(JSON.stringify({ event: "identity.mail_delivery_failed", id: row.id }));
      return false;
    }
  }));
  return { sent: results.filter(value => value === true).length, failed: results.filter(value => value === false).length };
}
