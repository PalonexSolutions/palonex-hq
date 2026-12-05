import { z } from "zod";

export const activityCategories = ["account", "authentication", "security", "email", "lifecycle", "recovery", "notifications", "administration"] as const;
export const activityOutcomes = ["recorded", "succeeded", "denied", "failed", "cancelled", "queued", "provider_accepted"] as const;
export const activityActors = ["staff", "public", "system", "unavailable"] as const;
export const activitySources = ["account_record", "security_audit", "legacy_lifecycle", "identity_mail"] as const;
export const eventKey = z.string().max(64).refine(value => {
  const [source, id, extra] = value.split(":");
  return extra === undefined && (source === "3" ? /^\d{20}$/u.test(id ?? "") && BigInt(id) > BigInt(0) && BigInt(id) <= BigInt("9223372036854775807")
    : ["1", "2", "4"].includes(source) && z.uuid().safeParse(id).success);
});
const activityDate = z.iso.date().refine(value => !value.startsWith("0000-"));
export const activityFilters = z.strictObject({
  category: z.enum(activityCategories).optional(),
  outcome: z.enum(activityOutcomes).optional(),
  actor: z.enum(activityActors).optional(),
  source: z.enum(activitySources).optional(),
  search: z.string().trim().max(80).optional(),
  from: activityDate.optional(),
  to: activityDate.optional(),
}).refine(({ from, to }) => {
  if (!from && !to) return true;
  if (!from || !to || from > to) return false;
  return Date.parse(to) - Date.parse(from) <= 365 * 864e5;
});
export type ActivityFilters = z.infer<typeof activityFilters>;

export type ActivityEvent = {
  key: string;
  category: typeof activityCategories[number];
  action: string;
  title: string;
  description: string;
  outcome: typeof activityOutcomes[number];
  actor: typeof activityActors[number];
  at: string;
  source: typeof activitySources[number];
};

export type ActivityDetail = ActivityEvent & {
  actorReference: string | null;
  reason: string | null;
  requestId: string | null;
  affectedSessions: number | null;
};

export type ActivityPage = { events: ActivityEvent[]; nextCursor: string | null };

export type AccountOperations = {
  asOf: string;
  mail: { purpose: string; state: string; attempts: number; expiresAt: string; providerAcceptedAt: string | null }[];
};

export const activityLabels: Record<string, string> = {
  account: "Account", authentication: "Authentication", security: "Security", email: "Email",
  lifecycle: "Lifecycle", recovery: "Recovery", notifications: "Notifications", administration: "Administration",
  public: "Account holder", staff: "Staff", system: "System", unavailable: "Unavailable",
  succeeded: "Succeeded", denied: "Denied", failed: "Failed", cancelled: "Cancelled", queued: "Queued",
  recorded: "Recorded", provider_accepted: "Accepted by provider", account_record: "Account record",
  security_audit: "Account security audit", legacy_lifecycle: "Legacy lifecycle audit", identity_mail: "Identity mail queue",
};
