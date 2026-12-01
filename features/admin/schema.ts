import { z } from "zod";
import { categories } from "../enquiries/constants.ts";
import { statuses, type Status } from "../enquiries/schema.ts";

export const staffEmail = z.string().trim().max(254).email().transform(email => email.toLowerCase());

export const loginSchema = z.strictObject({
  email: staffEmail,
  password: z.string().min(1).max(128),
});

export const priorities = ["LOW", "NORMAL", "HIGH", "URGENT"] as const;
export const operationsRoles = ["agent", "manager"] as const;
export type Priority = typeof priorities[number];
export type OperationsRole = typeof operationsRoles[number];
export function mayChangeStatus(role: OperationsRole, from: Status, to: Status) {
  return role === "manager" || (
    !["CLOSED", "SPAM", "RESOLVED"].includes(from) &&
    !["CONVERTED", "CLOSED", "SPAM", "RESOLVED", "ARCHIVED"].includes(to)
  );
}
export const staffId = z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/);
const internalText = (max: number) => z.string().trim().min(1).max(max).regex(/^[^\x00-\x08\x0b\x0c\x0e-\x1f\x7f]+$/u);
const reportDay = z.iso.date().refine(value => value >= "2000-01-01" && value <= "9998-12-31");
export const adminListSchema = z.strictObject({
  status: z.enum(statuses).optional(),
  category: z.enum(Object.keys(categories) as [keyof typeof categories, ...(keyof typeof categories)[]]).optional(),
  search: z.string().trim().max(150).regex(/^[^\x00]*$/u).optional(),
  start: reportDay.optional(),
  end: reportDay.optional(),
  priority: z.enum(priorities).optional(),
  assignment: z.union([z.enum(["unassigned", "mine"]), staffId]).optional(),
  order: z.enum(["newest", "oldest"]).default("newest"),
  cursor: z.strictObject({ time: z.iso.datetime(), id: z.uuid() }).optional(),
});

export const reportPeriod = z.strictObject({ start: reportDay, end: reportDay })
  .refine(({ start, end }) => {
    const span = (Date.parse(end) - Date.parse(start)) / 86_400_000;
    return span >= 0 && span <= 365;
  });

export const enquiryChange = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("status"), from: z.enum(statuses), to: z.enum(statuses), reason: internalText(500).optional() }),
  z.strictObject({ action: z.literal("note"), note: internalText(2000) }),
  z.strictObject({ action: z.literal("priority"), priority: z.enum(priorities) }),
  z.strictObject({ action: z.literal("assign"), staff: staffId.nullable() }),
  z.strictObject({
    action: z.literal("followup"), id: z.uuid().optional(), staff: staffId, due: z.iso.datetime(),
    description: internalText(1000),
  }),
  z.strictObject({ action: z.literal("complete"), id: z.uuid() }),
]);
