import { z } from "zod";

export const accountSecurityReason = z.enum(["user_request", "suspected_compromise", "policy_requirement"]);
export type AccountSecurityReason = z.infer<typeof accountSecurityReason> | "ownership_confirmed";

export const accountSecurityReasons: Readonly<Record<AccountSecurityReason, string>> = {
  user_request: "Account holder requested it",
  suspected_compromise: "Suspected account compromise",
  ownership_confirmed: "Mailbox ownership independently confirmed",
  policy_requirement: "Security policy requirement",
};
