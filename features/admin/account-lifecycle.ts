export const lifecycleActions = ["suspend", "reactivate", "soft_delete", "recover"] as const;
export type LifecycleAction = (typeof lifecycleActions)[number];
export type LifecycleState = "active" | "suspended" | "soft_deleted";

export const lifecycleLabels: Record<LifecycleAction, string> = {
  suspend: "Suspend account",
  reactivate: "Reactivate account",
  soft_delete: "Soft delete account",
  recover: "Authorize suspended-account recovery",
};
