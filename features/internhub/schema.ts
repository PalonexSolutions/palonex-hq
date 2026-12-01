import { z } from "zod";

const text = (max: number) => z.string().trim().max(max).regex(/^[^\x00-\x08\x0b\x0c\x0e-\x1f\x7f]*$/u);
const required = (max: number) => text(max).min(1);
export const slug = z.string().max(80).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
export const roles = ["reviewer", "manager"] as const;
export type RecruitmentRole = typeof roles[number];
export const arrangements = ["remote", "hybrid", "on_site"] as const;
export const opportunityStatuses = ["draft", "published", "closed", "archived"] as const;
export type OpportunityStatus = typeof opportunityStatuses[number];
export const opportunityTransitions: Record<OpportunityStatus, readonly OpportunityStatus[]> = {
  draft: ["published", "archived"], published: ["closed"], closed: ["archived"], archived: [],
};
export const opportunityInput = z.strictObject({
  slug: slug.refine(value => value !== "new"), title: required(140), department: required(100),
  description: required(3000), responsibilities: required(2400), skills: required(1500),
  eligibility: required(1500), education: text(1000), duration: required(100), location: text(120),
  opens_at: z.iso.datetime(), closes_at: z.iso.datetime(), arrangement: z.enum(arrangements),
  openings: z.number().int().min(1).max(32767).nullable(), status: z.enum(opportunityStatuses),
  version: z.number().int().min(0).max(2_147_483_646),
}).refine(value => Date.parse(value.closes_at) > Date.parse(value.opens_at))
  .refine(value => value.arrangement === "remote" || Boolean(value.location));
export type OpportunityInput = z.infer<typeof opportunityInput>;

export const profileInput = z.strictObject({
  education: required(160), institution: required(160), skills: required(1000), experience: text(1800), location: text(120),
});
export type ProfileInput = z.infer<typeof profileInput>;
export const applicationStatuses = ["submitted","under_review","shortlisted","interview","selected","rejected","withdrawn"] as const;
export type ApplicationStatus = typeof applicationStatuses[number];
export const applicationTransitions: Record<ApplicationStatus, readonly ApplicationStatus[]> = {
  submitted: ["under_review","rejected"], under_review: ["shortlisted","rejected"],
  shortlisted: ["selected","rejected"], interview: ["selected","rejected"], selected: [], rejected: [], withdrawn: [],
};
export function withdrawable(status: ApplicationStatus) {
  return ["submitted", "under_review", "shortlisted", "interview"].includes(status);
}
export const applicationInput = z.strictObject({ opportunity: slug, statement: text(2000), consent: z.literal(true) });
const staffId = z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/);
export const reviewInput = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("status"), from: z.enum(applicationStatuses), to: z.enum(applicationStatuses) }),
  z.strictObject({ action: z.literal("note"), note: required(2000) }),
  z.strictObject({ action: z.literal("assign"), staff: staffId.nullable() }),
  z.strictObject({ action: z.literal("interview"), scheduled_at: z.iso.datetime(), time_zone: required(80).refine(value => {
    try { new Intl.DateTimeFormat("en", { timeZone: value }); return true; } catch { return false; }
  }), kind: z.enum(["video","phone","in_person"]), details: required(1000), interviewer: staffId,
    invite: z.boolean() }),
  z.strictObject({ action: z.literal("cancel"), id: z.uuid() }),
  z.strictObject({ action: z.literal("complete"), id: z.uuid(), evaluation: required(2000) }),
]);
export type ReviewInput = z.infer<typeof reviewInput>;
