import "server-only";
import type { PoolClient } from "pg";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { adminListSchema, type Priority } from "../../features/admin/schema.ts";
import { categories, privacyVersion } from "../../features/enquiries/constants.ts";
import type { EnquiryInput, Status } from "../../features/enquiries/schema.ts";
import { getDatabase, transaction } from "./database.ts";
import { sign } from "./enquiry-security.ts";
import { HttpError } from "./http.ts";

type RateKey = { key: string; limit: number };

export async function saveEnquiry(submissionId: string, input: EnquiryInput, rateKeys: RateKey[]) {
  const { fullName, email, organization, category, subject, message } = input;
  const fingerprint = sign("enquiry-body", JSON.stringify([fullName, email, organization, category, subject, message]));
  return transaction(async client => {
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [submissionId]);
    const existing = await client.query<{ id: string; fingerprint: string }>(
      "SELECT id, fingerprint FROM palonex_private.enquiries WHERE submission_id=$1", [submissionId]);
    if (existing.rows[0]) {
      if (existing.rows[0].fingerprint !== fingerprint) throw new HttpError(409, "This form was already submitted. Refresh it to send another enquiry.");
      return { id: existing.rows[0].id, duplicate: true };
    }

    for (const { key, limit } of rateKeys) {
      const { rows } = await client.query<{ hits: number }>(`
        INSERT INTO palonex_private.enquiry_rate_limits (key, window_start, hits)
        VALUES ($1, date_trunc('hour', now(), 'UTC'), 1)
        ON CONFLICT (key, window_start) DO UPDATE SET hits=enquiry_rate_limits.hits+1
        RETURNING hits`, [key]);
      if (rows[0].hits > limit) throw new HttpError(429, "Too many enquiries. Try again in an hour.", 3600);
    }

    const id = randomUUID();
    await client.query(`
      INSERT INTO palonex_private.enquiries (id, submission_id, fingerprint, full_name, email, organization, category, subject, message, privacy_version)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [id, submissionId, fingerprint, fullName, email, organization, category, subject, message, privacyVersion]);
    await client.query("INSERT INTO palonex_private.enquiry_notifications (enquiry_id, kind) VALUES ($1,'company'), ($1,'acknowledgement')", [id]);
    return { id, duplicate: false };
  });
}

interface EnquirySummary {
  id: string;
  subject: string;
  category: keyof typeof categories;
  status: Status;
  priority: Priority;
  assigned_to: string | null;
  assignee_name: string | null;
  created_at: Date;
  updated_at: Date;
  status_changed_at: Date;
}

const listOptions = adminListSchema.extend({
  limit: z.number().int().min(1).max(100).default(25),
});

export async function listEnquiries(options: z.input<typeof listOptions> = {}, scope: string | null = null) {
  const { status, category, search, limit, cursor, order, priority, assignment, start, end } = listOptions.parse(options);
  const direction = order === "oldest" ? "ASC" : "DESC";
  const comparator = order === "oldest" ? ">" : "<";
  const { rows } = await getDatabase().query<EnquirySummary & { cursor_time: string }>(`
    SELECT e.id, e.subject, e.category, e.status, e.created_at, e.updated_at, e.status_changed_at,
      e.priority, e.assigned_to, u.name AS assignee_name,
      to_char(e.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS cursor_time
    FROM palonex_private.enquiries e LEFT JOIN palonex_private.admin_user u ON u.id=e.assigned_to
    WHERE ($1::text IS NULL OR e.status=$1)
      AND ($2::text IS NULL OR e.category=$2)
      AND ($3::text IS NULL OR strpos(lower(concat_ws(' ', e.full_name, e.email, e.organization, e.subject, e.id::text)), lower($3)) > 0)
      AND ($4::timestamptz IS NULL OR (e.created_at, e.id) ${comparator} ($4::timestamptz, $5::uuid))
      AND ($7::text IS NULL OR e.assigned_to=$7)
      AND ($8::text IS NULL OR e.priority=$8)
      AND (NOT $9::boolean OR e.assigned_to IS NULL)
      AND ($10::text IS NULL OR e.assigned_to=$10)
      AND ($11::date IS NULL OR e.created_at >= $11::date::timestamp AT TIME ZONE 'UTC')
      AND ($12::date IS NULL OR e.created_at < ($12::date+1)::timestamp AT TIME ZONE 'UTC')
    ORDER BY e.created_at ${direction}, e.id ${direction} LIMIT $6`,
  [status ?? null, category ?? null, search || null, cursor?.time ?? null, cursor?.id ?? null, limit + 1, scope, priority ?? null, assignment === "unassigned",
    assignment && assignment !== "unassigned" ? assignment : null, start ?? null, end ?? null]);
  const page = rows.slice(0, limit).map(({ cursor_time, ...item }) => ({ item, cursor: { time: cursor_time, id: item.id } }));
  const last = page.at(-1);
  return {
    items: page.map(({ item }) => item),
    nextCursor: rows.length > limit && last ? last.cursor : null,
  };
}

export const transitions: Record<Status, readonly Status[]> = {
  NEW: ["REVIEWING", "IN_PROGRESS", "SPAM", "ARCHIVED"],
  REVIEWING: ["QUALIFIED", "IN_PROGRESS", "CLOSED", "SPAM", "ARCHIVED"],
  QUALIFIED: ["IN_PROGRESS", "CONVERTED", "CLOSED", "ARCHIVED"],
  IN_PROGRESS: ["QUALIFIED", "CONVERTED", "CLOSED", "RESOLVED", "ARCHIVED"],
  CONVERTED: ["ARCHIVED"],
  CLOSED: ["REVIEWING", "ARCHIVED"],
  SPAM: ["REVIEWING", "ARCHIVED"],
  RESOLVED: ["IN_PROGRESS", "ARCHIVED"],
  ARCHIVED: [],
};

export async function getEnquiry(id: string, scope: string | null = null, client?: PoolClient) {
  const { rows } = await (client ?? getDatabase()).query<EnquirySummary & {
    message: string; privacy_version: string; consented_at: Date; closure_reason: string | null;
    full_name: string; email: string; organization: string | null;
  }>(`
    SELECT e.id, e.full_name, e.email, e.organization, e.subject, e.category, e.message, e.privacy_version, e.consented_at,
      e.status, e.created_at, e.updated_at, e.status_changed_at, e.priority, e.assigned_to, e.closure_reason, u.name AS assignee_name FROM palonex_private.enquiries e
    LEFT JOIN palonex_private.admin_user u ON u.id=e.assigned_to
    WHERE e.id=$1 AND ($2::text IS NULL OR e.assigned_to=$2)`, [z.uuid().parse(id), scope]);
  return rows[0] ?? null;
}

export async function transitionEnquiry(id: string, from: Status, to: Status, client?: PoolClient, reason?: string) {
  if (!transitions[from]?.includes(to)) throw new HttpError(409, "Invalid status transition.");
  if ((to === "CLOSED" || to === "SPAM") && !reason) throw new HttpError(400, "Enter a reason for closing this enquiry.");
  const { rowCount } = await (client ?? getDatabase()).query(
    `UPDATE palonex_private.enquiries SET status=$3, updated_at=now(), status_changed_at=now(),
      converted_at=CASE WHEN $3='CONVERTED' THEN COALESCE(converted_at,now()) ELSE converted_at END,
      closure_reason=CASE WHEN $3 IN ('CLOSED','SPAM') THEN $4 WHEN $3='REVIEWING' THEN NULL ELSE closure_reason END
      WHERE id=$1 AND status=$2`, [z.uuid().parse(id), from, to, reason ?? null]);
  if (!rowCount) throw new HttpError(409, "The enquiry status has changed or the record is unavailable.");
}

export function inboxPage(page: Awaited<ReturnType<typeof listEnquiries>>) {
  return { ...page, items: page.items.map(({ id, subject, category, status, priority, assignee_name, created_at }) =>
    ({ id, subject, category, status, priority, assignee_name, created_at: created_at.toISOString() })) };
}
