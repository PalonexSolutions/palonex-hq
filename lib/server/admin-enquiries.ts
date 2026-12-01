import "server-only";
import type { PoolClient } from "pg";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { enquiryChange, mayChangeStatus } from "../../features/admin/schema.ts";
import { getDatabase, transaction } from "./database.ts";
import { getEnquiry, transitionEnquiry } from "./enquiries.ts";
import { HttpError } from "./http.ts";
import { enquiryScope, type OperationsActor } from "./operations-access.ts";

export type Followup = {
  id: string; enquiry_id: string; assigned_to: string | null; assignee_name: string | null;
  due_at: Date; description: string; created_at: Date; completed_at: Date | null;
};
export async function operationsStaff() {
  return (await getDatabase().query<{ id: string; name: string }>(`
    SELECT s.user_id AS id, u.name FROM palonex_private.admin_staff s
    JOIN palonex_private.admin_user u ON u.id=s.user_id
    WHERE s.enabled AND s.operations_role IS NOT NULL ORDER BY u.name, s.user_id`
  )).rows;
}

export type QueueStats = { pending: number; accepted: number; failed: number; oldest_pending: Date | null; pending_hours: number | null };
export async function queueStats() {
  const { rows } = await getDatabase().query<QueueStats>(`
    SELECT count(*) FILTER (WHERE sent_at IS NULL AND failed_at IS NULL)::int AS pending,
      count(sent_at)::int AS accepted, count(failed_at)::int AS failed,
      min(e.created_at) FILTER (WHERE sent_at IS NULL AND failed_at IS NULL) AS oldest_pending,
      floor(extract(epoch FROM now() - min(e.created_at) FILTER (WHERE sent_at IS NULL AND failed_at IS NULL)) / 3600)::int AS pending_hours
    FROM palonex_private.enquiry_notifications n JOIN palonex_private.enquiries e ON n.enquiry_id=e.id`);
  return rows[0];
}

export async function overview(actor: OperationsActor) {
  const db = getDatabase();
  const scope = enquiryScope(actor);
  const [counts, recent, followups, activity, pending] = await Promise.all([
    db.query<{ total: number; new: number; reviewing: number; qualified: number; converted: number }>(`
      SELECT count(*)::int AS total, count(*) FILTER (WHERE status='NEW')::int AS new,
        count(*) FILTER (WHERE status='REVIEWING')::int AS reviewing,
        count(*) FILTER (WHERE status='QUALIFIED')::int AS qualified,
        count(converted_at)::int AS converted FROM palonex_private.enquiries
      WHERE ($1::text IS NULL OR assigned_to=$1)`, [scope]),
    db.query<{ id: string; status: string; subject: string; created_at: Date }>(`
      SELECT id, status, subject, created_at FROM palonex_private.enquiries
      WHERE ($1::text IS NULL OR assigned_to=$1) ORDER BY created_at DESC, id DESC LIMIT 5`, [scope]),
    db.query<Pick<Followup, "id" | "enquiry_id" | "due_at" | "assignee_name"> & { overdue: boolean }>(`
      WITH pending AS NOT MATERIALIZED (
        SELECT f.id, f.enquiry_id, f.due_at, u.name AS assignee_name, f.due_at < now() AS overdue
        FROM palonex_private.enquiry_followup f JOIN palonex_private.enquiries e ON e.id=f.enquiry_id
        LEFT JOIN palonex_private.admin_user u ON u.id=f.assigned_to
        WHERE f.completed_at IS NULL AND ($1::text IS NULL OR (e.assigned_to=$1 AND f.assigned_to=$1))
      )
      (SELECT * FROM pending WHERE overdue ORDER BY due_at, id LIMIT 4)
      UNION ALL (SELECT * FROM pending WHERE NOT overdue ORDER BY due_at, id LIMIT 4)
      ORDER BY due_at, id`, [scope]),
    db.query<{ enquiry_id: string; action: string; created_at: Date; actor_name: string | null }>(`
      SELECT enquiry_id, action, created_at, actor_name FROM (
        (SELECT a.enquiry_id, a.action, a.created_at, u.name AS actor_name
         FROM palonex_private.enquiry_audit a JOIN palonex_private.enquiries e ON e.id=a.enquiry_id
         LEFT JOIN palonex_private.admin_user u ON u.id=a.actor_id
         WHERE ($1::text IS NULL OR e.assigned_to=$1) ORDER BY a.created_at DESC, a.id DESC LIMIT 8)
        UNION ALL
        (SELECT id, 'created', created_at, NULL FROM palonex_private.enquiries
         WHERE ($1::text IS NULL OR assigned_to=$1) ORDER BY created_at DESC, id DESC LIMIT 8)
      ) events ORDER BY created_at DESC, enquiry_id LIMIT 8`, [scope]),
    db.query<{ total: number; overdue: number }>(`
      SELECT count(*)::int AS total, count(*) FILTER (WHERE f.due_at < now())::int AS overdue
      FROM palonex_private.enquiry_followup f JOIN palonex_private.enquiries e ON e.id=f.enquiry_id
      WHERE f.completed_at IS NULL AND ($1::text IS NULL OR (e.assigned_to=$1 AND f.assigned_to=$1))`, [scope]),
  ]);
  return { counts: counts.rows[0], recent: recent.rows, followups: followups.rows, activity: activity.rows, pending: pending.rows[0] };
}

export async function publishingActivity(id: string) {
  return (await getDatabase().query<{ action: string; created_at: Date }>(`
    SELECT a.action, a.created_at FROM palonex_private.insight_audit a
    JOIN palonex_private.insight_article i ON i.id=a.article_id
    JOIN palonex_private.admin_staff s ON s.user_id=$1 AND s.enabled
    WHERE s.publishing_role IN ('editor','administrator') OR (s.publishing_role='writer' AND i.owner_id=$1)
    ORDER BY a.created_at DESC, a.id DESC LIMIT 5`, [id])).rows;
}

export async function recentDeliveries() {
  const { rows } = await getDatabase().query<{
    enquiry_id: string; kind: string; attempts: number; available_at: Date;
    sent_at: Date | null; failed_at: Date | null; first_attempt_at: Date | null; queued_at: Date;
  }>(`
    SELECT n.enquiry_id, n.kind, n.attempts, n.available_at, n.sent_at, n.failed_at, n.first_attempt_at, e.created_at AS queued_at
    FROM palonex_private.enquiry_notifications n JOIN palonex_private.enquiries e ON n.enquiry_id=e.id
    ORDER BY coalesce(n.failed_at, n.sent_at, n.first_attempt_at, e.created_at) DESC, n.enquiry_id, n.kind LIMIT 50`);
  return rows;
}

export async function adminEnquiry(id: string, actor: OperationsActor) {
  const scope = enquiryScope(actor);
  // Read all parts under the same authorization snapshot.
  return transaction(async client => {
    const enquiry = await getEnquiry(id, scope, client);
    if (!enquiry) return null;
    const notes = await client.query<{ id: string; actor_id: string; actor_name: string | null; body: string; created_at: Date }>(`
      SELECT n.id, n.actor_id, u.name AS actor_name, n.body, n.created_at
      FROM palonex_private.enquiry_notes n LEFT JOIN palonex_private.admin_user u ON u.id=n.actor_id
      WHERE n.enquiry_id=$1 ORDER BY n.created_at DESC, n.id DESC LIMIT 50`, [id]);
    const audit = await client.query<{ id: string; actor_id: string; actor_name: string | null; action: string; detail: string | null; previous_status: string | null; new_status: string | null; created_at: Date }>(`
      SELECT a.*, u.name AS actor_name FROM palonex_private.enquiry_audit a
      LEFT JOIN palonex_private.admin_user u ON u.id=a.actor_id
      WHERE a.enquiry_id=$1 ORDER BY a.id DESC LIMIT 50`, [id]);
    const followups = await client.query<Followup>(`
      SELECT f.*, u.name AS assignee_name FROM palonex_private.enquiry_followup f
      LEFT JOIN palonex_private.admin_user u ON u.id=f.assigned_to
      WHERE f.enquiry_id=$1 ORDER BY f.completed_at IS NOT NULL, f.due_at, f.id LIMIT 50`, [id]);
    return { enquiry, notes: notes.rows, audit: audit.rows, followups: followups.rows };
  }, getDatabase(), 5000, true);
}

async function validateAssignee(client: PoolClient, staff: string) {
  const { rowCount } = await client.query(`
    SELECT 1 FROM palonex_private.admin_staff WHERE user_id=$1 AND enabled AND operations_role IS NOT NULL`, [staff]);
  if (!rowCount) throw new HttpError(400, "Choose an enabled operations staff member.");
}

export async function changeEnquiry(actor: OperationsActor, id: string, change: z.output<typeof enquiryChange>) {
  await transaction(async client => {
    const { rows: [enquiry] } = await client.query<{ assigned_to: string | null; priority: string; status: string }>(`
      SELECT assigned_to, priority, status FROM palonex_private.enquiries
      WHERE id=$1 AND ($2::text IS NULL OR assigned_to=$2) FOR UPDATE`, [id, enquiryScope(actor)]);
    if (!enquiry) throw new HttpError(404, "Enquiry not found.");
    const log = (action: string, detail: string | null = null, from: string | null = null, to: string | null = null) =>
      client.query(`INSERT INTO palonex_private.enquiry_audit (enquiry_id, actor_id, action, detail, previous_status, new_status)
        VALUES ($1,$2,$3,$4,$5,$6)`, [id, actor.id, action, detail, from, to]);

    switch (change.action) {
      case "status":
        if (!mayChangeStatus(actor.role, change.from, change.to)) {
          throw new HttpError(403, "A manager is required for that status change.");
        }
        await transitionEnquiry(id, change.from, change.to, client, change.reason);
        await log("status_changed", null, change.from, change.to);
        break;
      case "note":
        await client.query("INSERT INTO palonex_private.enquiry_notes (id, enquiry_id, actor_id, body) VALUES ($1,$2,$3,$4)",
          [randomUUID(), id, actor.id, change.note]);
        await log("note_added");
        break;
      case "priority":
        if (enquiry.priority === change.priority) return;
        await client.query("UPDATE palonex_private.enquiries SET priority=$2, updated_at=now() WHERE id=$1", [id, change.priority]);
        await log("priority_changed", `${enquiry.priority} → ${change.priority}`);
        break;
      case "assign":
        if (actor.role !== "manager") throw new HttpError(403, "Only managers can assign enquiries.");
        if (change.staff) await validateAssignee(client, change.staff);
        if (enquiry.assigned_to === change.staff) return;
        await client.query("UPDATE palonex_private.enquiries SET assigned_to=$2, updated_at=now() WHERE id=$1", [id, change.staff]);
        await log("assignment_changed", `${enquiry.assigned_to ?? "Unassigned"} → ${change.staff ?? "Unassigned"}`);
        break;
      case "followup": {
        if (actor.role !== "manager" && change.staff !== actor.id) throw new HttpError(403, "Assign follow-ups to yourself.");
        if (enquiry.status === "ARCHIVED") throw new HttpError(409, "Archived enquiries cannot schedule follow-ups.");
        await validateAssignee(client, change.staff);
        const due = new Date(change.due);
        if (due.getUTCFullYear() < 2000 || due.getUTCFullYear() > 9998) throw new HttpError(400, "Choose a valid follow-up date.");
        const scope = enquiryScope(actor);
        if (change.id) {
          const { rowCount } = await client.query(`
            UPDATE palonex_private.enquiry_followup SET assigned_to=$3, due_at=$4, description=$5
            WHERE id=$1 AND enquiry_id=$2 AND completed_at IS NULL AND ($6::text IS NULL OR assigned_to=$6)`,
          [change.id, id, change.staff, due, change.description, scope]);
          if (!rowCount) throw new HttpError(404, "Pending follow-up not found.");
          await log("followup_updated", `${change.id} · ${change.due}`);
        } else {
          const followup = randomUUID();
          await client.query(`INSERT INTO palonex_private.enquiry_followup
            (id,enquiry_id,assigned_to,due_at,description) VALUES ($1,$2,$3,$4,$5)`,
          [followup, id, change.staff, due, change.description]);
          await log("followup_scheduled", `${followup} · ${change.due}`);
        }
        break;
      }
      case "complete": {
        const { rowCount } = await client.query(`
          UPDATE palonex_private.enquiry_followup SET completed_at=now()
          WHERE id=$1 AND enquiry_id=$2 AND completed_at IS NULL AND ($3::text IS NULL OR assigned_to=$3)`,
        [change.id, id, enquiryScope(actor)]);
        if (!rowCount) throw new HttpError(404, "Pending follow-up not found.");
        await log("followup_completed", change.id);
        break;
      }
    }
  });
}
