import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { after } from "next/server.js";
import { getDatabase, transaction } from "./database.ts";
import { identityConfig, identityKey } from "./identity-config.ts";
import { HttpError } from "./http.ts";
import type { MailProvider } from "./notifications.ts";
import { mailWorkersEnabled, workerProvider } from "./worker.ts";

type Kind = "verify" | "reset";
type MailSelection = { jobId: string; kind: Kind };
type Payload = { link: string; token: string };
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

export async function enqueueIdentityEmail(kind: Kind, userId: string, token: string) {
  const id = randomUUID();
  const link = randomBytes(32).toString("base64url");
  const queued = await transaction(async client => {
    const { rowCount } = await client.query(`
      SELECT id FROM palonex_private.identity_user
      WHERE id=$1 AND status='active' AND ($2 <> 'verify' OR NOT "emailVerified") FOR UPDATE`, [userId, kind]);
    if (!rowCount) return false;
    await client.query(`
      UPDATE palonex_private.identity_mail SET consumed_at=now(), payload=NULL
      WHERE user_id=$1 AND kind=$2 AND consumed_at IS NULL`, [userId, kind]);
    await client.query(`
      INSERT INTO palonex_private.identity_mail (id,user_id,kind,digest,payload,expires_at,reset_generation)
      SELECT $1,id,$3,$4,$5,now() + make_interval(secs => $6),reset_generation
      FROM palonex_private.identity_user WHERE id=$2`,
    [id, userId, kind, digest(link), encrypt({ link, token }, id), kind === "verify" ? 3600 : 1800]);
    return true;
  });
  if (!queued || !mailWorkersEnabled()) return;

  // Send only after COMMIT and keep provider timing out of the account response.
  try {
    after(async () => {
      try {
        const from = process.env.IDENTITY_EMAIL_FROM;
        if (!from) throw new Error("Identity mail sender is missing.");
        await deliverIdentityMail(workerProvider(), from, { jobId: id, kind });
      } catch {
        console.warn(JSON.stringify({ event: "identity.mail_immediate_failed", id }));
      }
    });
  } catch {
    // If the caller has no request lifecycle, the durable job remains available.
    console.warn(JSON.stringify({ event: "identity.mail_immediate_not_scheduled", id }));
  }
}

export async function lockResetTarget(client: PoolClient, link: string) {
  // Enqueue and staff reset also lock the user before modifying mail rows.
  const { rows: [row] } = await client.query<{ id: string; reset_generation: string }>(`
    SELECT u.id,u.reset_generation FROM palonex_private.identity_user u
    JOIN palonex_private.identity_mail m ON m.user_id=u.id
    WHERE m.digest=$1 AND m.kind='reset' FOR UPDATE OF u`, [digest(link)]);
  if (!row) throw new HttpError(400, "This link is invalid, expired or already used. Request a new link.");
  return row;
}

export async function consumeIdentityLink(kind: "verify", link: string): Promise<string>;
export async function consumeIdentityLink(kind: "reset", link: string, client: PoolClient, targetId: string): Promise<string>;
export async function consumeIdentityLink(kind: Kind, link: string, client?: PoolClient, targetId?: string) {
  const db = client ?? getDatabase();
  // The encrypted payload is retained until use or expiry, including after successful delivery.
  const { rows } = await db.query<{ id: string; payload: string }>(`
    UPDATE palonex_private.identity_mail AS m SET consumed_at=now()
    FROM palonex_private.identity_user AS u
    WHERE m.user_id=u.id AND m.digest=$1 AND m.kind=$2 AND m.consumed_at IS NULL
      AND m.expires_at > clock_timestamp() AND m.payload IS NOT NULL AND u.status='active'
      AND (($2 = 'verify' AND NOT u."emailVerified") OR
           ($2 = 'reset' AND u.id=$3 AND m.reset_generation=u.reset_generation))
    RETURNING m.id,m.payload`, [digest(link), kind, targetId ?? null]);
  const row = rows[0];
  if (!row) throw new HttpError(400, "This link is invalid, expired or already used. Request a new link.");
  const { token } = decrypt(row.payload, row.id);
  await db.query("UPDATE palonex_private.identity_mail SET payload=NULL WHERE id=$1", [row.id]);
  return token;
}

export function identityMailLink(kind: Kind, ciphertext: string, id: string) {
  const { link } = decrypt(ciphertext, id);
  // Fragments stay in the browser and out of HTTP access logs.
  return `${identityConfig().origin}/${kind === "verify" ? "verify-email" : "reset-password"}#${link}`;
}

export async function deliverIdentityMail(provider: MailProvider, from: string, selection?: MailSelection) {
  const db = getDatabase();
  const lease = randomUUID();
  const { rows } = await db.query<{ id: string; kind: Kind; payload: string; email: string }>(`
    WITH jobs AS (
      SELECT m.id FROM palonex_private.identity_mail m JOIN palonex_private.identity_user u ON u.id=m.user_id
      WHERE m.expires_at>now() AND m.consumed_at IS NULL AND m.payload IS NOT NULL
        AND m.sent_at IS NULL AND m.attempts<5 AND m.available_at<=now() AND u.status='active'
        AND (m.kind <> 'verify' OR NOT u."emailVerified")
        AND ($3::boolean OR (m.id=$2::uuid AND m.kind=$4))
      ORDER BY m.available_at, m.id LIMIT (CASE WHEN $3 THEN 5 ELSE 1 END) FOR UPDATE OF m SKIP LOCKED
    ), claimed AS (
      UPDATE palonex_private.identity_mail m SET lease=$1,attempts=attempts+1,available_at=now()+interval '2 minutes'
      FROM jobs WHERE m.id=jobs.id RETURNING m.id,m.kind,m.payload,m.user_id
    )
    SELECT claimed.id, claimed.kind, claimed.payload,u.email FROM claimed JOIN palonex_private.identity_user u ON u.id=claimed.user_id`, [lease, selection?.jobId ?? null, selection === undefined, selection?.kind ?? null]);
  const results = await Promise.all(rows.map(async row => {
    try {
      // Recheck just before handing the message to the provider. A concurrent
      // supersession or account change after provider handoff cannot recall mail.
      const current = await db.query(`
        SELECT 1 FROM palonex_private.identity_mail m JOIN palonex_private.identity_user u ON u.id=m.user_id
        WHERE m.id=$1 AND m.lease=$2 AND m.available_at>now() AND m.expires_at>now()
          AND m.consumed_at IS NULL AND m.payload IS NOT NULL AND u.status='active'
          AND (m.kind<>'verify' OR NOT u."emailVerified")`,[row.id,lease]);
      if (!current.rowCount) return "skipped";
      const verify = row.kind === "verify";
      const url = identityMailLink(row.kind, row.payload, row.id);
      const subject = verify ? "Verify your PaLoNex account" : "Reset your PaLoNex password";
      const text = `${subject}\n\n${url}\n\nIf you did not request this email, you can ignore it.`;
      await provider.send({ from, to: row.email, subject, text, html: `<p>${subject}</p><p><a href="${url}">Continue to PaLoNex</a></p><p>If you did not request this email, you can ignore it.</p>` }, `identity-${row.id}`);
      await db.query("UPDATE palonex_private.identity_mail SET sent_at=now(),lease=NULL WHERE id=$1 AND lease=$2", [row.id, lease]);
      return true;
    } catch {
      await db.query("UPDATE palonex_private.identity_mail SET available_at=now()+interval '5 minutes',lease=NULL WHERE id=$1 AND lease=$2", [row.id, lease]);
      console.warn(JSON.stringify({ event: "identity.mail_delivery_failed", id: row.id }));
      return false;
    }
  }));
  return { sent: results.filter(value => value === true).length, failed: results.filter(value => value === false).length };
}
