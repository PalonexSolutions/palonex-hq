import "server-only";
import type { z } from "zod";
import type { reportPeriod } from "../../features/admin/schema.ts";
import { getDatabase, transaction } from "./database.ts";

export type ReportPeriod = z.output<typeof reportPeriod>;
export function defaultReportPeriod(now = new Date()): ReportPeriod {
  return { start: new Date(now.getTime() - 29 * 86_400_000).toISOString().slice(0, 10), end: now.toISOString().slice(0, 10) };
}
type Group = { label: string; total: number };
export async function operationsReport(period: ReportPeriod) {
  const args = [period.start, period.end];
  const range = (column: string) => `${column} >= $1::date::timestamp AT TIME ZONE 'UTC'
    AND ${column} < ($2::date + 1)::timestamp AT TIME ZONE 'UTC'`;
  const enquiries = "palonex_private.enquiries";
  return transaction(async client => {
    const totals = await client.query<{ received: number; converted: number; open: number; closed: number }>(`
      SELECT count(*)::int AS received, count(converted_at)::int AS converted,
        count(*) FILTER (WHERE status IN ('NEW','REVIEWING','QUALIFIED','IN_PROGRESS'))::int AS open,
        count(*) FILTER (WHERE status IN ('CONVERTED','CLOSED','SPAM','RESOLVED','ARCHIVED'))::int AS closed
      FROM ${enquiries} WHERE ${range("created_at")}`, args);
    const days = await client.query<Group>(`
      SELECT to_char(created_at AT TIME ZONE 'UTC','YYYY-MM-DD') AS label, count(*)::int AS total
      FROM ${enquiries} WHERE ${range("created_at")} GROUP BY 1 ORDER BY 1`, args);
    const statuses = await client.query<Group>(`
      SELECT status AS label, count(*)::int AS total FROM ${enquiries}
      WHERE ${range("created_at")} GROUP BY 1 ORDER BY 1`, args);
    const categories = await client.query<Group>(`
      SELECT category AS label, count(*)::int AS total FROM ${enquiries}
      WHERE ${range("created_at")} GROUP BY 1 ORDER BY 1`, args);
    const followups = await client.query<{ scheduled: number; completed: number; overdue: number }>(`
      SELECT count(*)::int AS scheduled, count(completed_at)::int AS completed,
        count(*) FILTER (WHERE completed_at IS NULL AND due_at < now())::int AS overdue
      FROM palonex_private.enquiry_followup WHERE ${range("created_at")}`, args);
    return { ...totals.rows[0], days: days.rows, statuses: statuses.rows, categories: categories.rows, followups: followups.rows[0] };
  }, getDatabase(), 5000, true);
}

export function reportCSV(period: ReportPeriod, report: Awaited<ReturnType<typeof operationsReport>>) {
  const rows: (string | number)[][] = [
    ["Section", "Label", "Value"],
    ["Period", "First UTC date", period.start], ["Period", "Last UTC date", period.end],
    ["Enquiries", "Received", report.received], ["Enquiries", "Converted", report.converted],
    ["Enquiries", "Conversion percent", report.received ? (100 * report.converted / report.received).toFixed(2) : ""],
    ["Enquiries", "Open", report.open], ["Enquiries", "Closed", report.closed],
    ["Follow-ups", "Scheduled", report.followups.scheduled], ["Follow-ups", "Completed", report.followups.completed],
    ["Follow-ups", "Overdue", report.followups.overdue],
    ...report.days.map(item => ["Date (UTC)", item.label, item.total]),
    ...report.statuses.map(item => ["Status", item.label, item.total]),
    ...report.categories.map(item => ["Type", item.label, item.total]),
  ];
  return encodeReportCSV(rows);
}

export function encodeReportCSV(rows: (string | number)[][]) {
  return rows.map(row => row.map(value => {
    const raw = String(value);
    const safe = /^[\s\uFEFF]*[=+\-@]|^[\t\r\n]/u.test(raw) ? "'" + raw : raw;
    return '"' + safe.replaceAll('"', '""') + '"';
  }).join(",")).join("\r\n") + "\r\n";
}
