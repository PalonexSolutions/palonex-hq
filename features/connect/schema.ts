import { z } from "zod";

const text = (max: number) => z.string().trim().max(max).regex(/^[^\x00-\x08\x0b\x0c\x0e-\x1f\x7f]*$/u);
const required = (max: number) => text(max).min(1);
export const roles = ["viewer","reviewer","manager"] as const;
export type Role = typeof roles[number];
export const kinds = ["technology partnership","product collaboration","business proposal","research collaboration",
  "integration proposal","service enquiry","other"] as const;
export const statuses = ["draft","submitted","under_review","discussion","accepted","declined","withdrawn","closed"] as const;
export type Status = typeof statuses[number];
export const transitions: Record<Status, readonly Status[]> = {
  draft:[], submitted:["under_review","declined"], under_review:["discussion","accepted","declined","closed"],
  discussion:["under_review","accepted","declined","closed"], accepted:["closed"], declined:["closed"], withdrawn:[], closed:[],
};
export const active = (status: Status) => ["submitted","under_review","discussion"].includes(status);
export const slug = z.string().max(80).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const link = z.string().trim().max(300).refine(value => {
  if (!value) return true;
  const url = URL.parse(value);
  return Boolean(url && url.protocol === "https:" && url.hostname.includes(".") &&
    !url.username && !url.password && !url.port && !url.search && !url.hash && !/[\s\\]/u.test(value));
});
export const organization = z.strictObject({
  name: required(140), kind: required(80), website: link, location: text(100), description: text(500),
});
export type Organization = z.infer<typeof organization>;
export const proposal = z.strictObject({
  title: required(140), kind: z.enum(kinds), summary: required(500), description: required(3500),
  objectives: required(1200), technology: text(160), model: text(600), link, useOrganization: z.boolean(),
  opportunity: slug.nullable(),
});
export type Proposal = z.infer<typeof proposal>;
export const opportunityInput = z.strictObject({
  slug:slug.refine(value=>value!=="new"),title:required(140),kind:z.enum(kinds),description:required(3000),eligibility:required(1500),
  status:z.enum(["draft","published","closed"]), from:z.enum(["draft","published","closed"]).nullable(),
});
export type OpportunityInput = z.infer<typeof opportunityInput>;
const staff = z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/);
export const staffChange = z.discriminatedUnion("action", [
  z.strictObject({action:z.literal("status"),from:z.enum(statuses),to:z.enum(statuses)}),
  z.strictObject({action:z.literal("assign"),staff:staff.nullable()}),
  z.strictObject({action:z.enum(["note","message","information_requested"]),body:required(2000)}),
  z.strictObject({action:z.literal("meeting"),at:z.iso.datetime(),zone:required(80).refine(value=>{
    try { new Intl.DateTimeFormat("en",{timeZone:value}); return true; } catch { return false; }
  }),kind:z.enum(["phone","video","in_person"]),details:required(1000)}),
  z.strictObject({action:z.literal("meeting_cancelled"),id:z.uuid()}),
]);
export type StaffChange = z.infer<typeof staffChange>;
export const response = required(2000);
