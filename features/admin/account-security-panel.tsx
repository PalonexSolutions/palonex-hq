"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { lifecycleLabels, type LifecycleAction } from "./account-lifecycle";
import { adminRequest } from "./client";
import { accountSecurityReasons } from "./account-security";

export type AccountAction = "revoke_sessions" | "require_password_reset" | "send_password_reset" | "resend_verification" | "verify_email" | LifecycleAction;
const labels: Record<AccountAction, string> = {
  ...lifecycleLabels,
  revoke_sessions: "Revoke public sessions",
  require_password_reset: "Require password reset",
  send_password_reset: "Send password reset email",
  resend_verification: "Resend verification email",
  verify_email: "Manually verify email",

};

export function AccountSecurityPanel({ id, actions, version }: { id: string; actions: AccountAction[]; version?: number }) {
  const router = useRouter();
  const [action, setAction] = useState<AccountAction>();
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const active = useRef(false);
  const password = useRef<HTMLInputElement>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (active.current || !action || !password.current) return;
    const data = new FormData(event.currentTarget);
    const entered = password.current.value;
    password.current.value = "";
    active.current = true;
    setPending(true);
    setNotice("");
    setError("");
    try {
      await adminRequest("/api/admin/accounts", "POST", { action: "reauthenticate", password: entered });
      const { affectedSessions } = await adminRequest<{ affectedSessions: number }>("/api/admin/accounts", "POST", {
        action, id, reason: data.get("reason"), ...(version === undefined ? {} : { version }),
      });
      setNotice(version !== undefined ? action === "recover" ? "Recovery authorized and notice queued." : "Account lifecycle updated."
        : action === "verify_email" ? "Email verified." : action === "resend_verification" || action === "send_password_reset"
        ? "Email queued." : `${action === "require_password_reset" ? "Password reset required. " : ""}Sessions revoked: ${affectedSessions}.`);
      setAction(undefined);
      router.refresh();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The operation could not be completed.");
    } finally {
      active.current = false;
      setPending(false);
    }
  }

  return <>
    <div className="admin-actions">
      {actions.map(item => <button className="button" type="button" key={item} disabled={pending}
        aria-expanded={action === item} onClick={() => setAction(item)}>{labels[item]}</button>)}
    </div>
    {action && <form key={action} className="admin-form" onSubmit={submit}>
      <fieldset className="product-detail-fields" disabled={pending}>
        <legend>Confirm: {labels[action]}</legend>
        <p>{version !== undefined ? action === "recover" ? "The account holder must prove mailbox access and enter their current password."
          : action === "soft_delete" ? "Access and pending links will be revoked. Product records and audit history will be retained."
            : action === "suspend" ? "Access, sessions, and pending links will be revoked."
              : "Existing email verification and password-reset requirements still apply."
          : action === "require_password_reset"
          ? "The account holder will be signed out and must request a reset link to sign in again."
          : action === "revoke_sessions" ? "The account holder will be signed out on all devices."
            : action === "verify_email" ? "Independently verify ownership of the current mailbox before confirming."
              : "The message will be queued for the current account email address."}</p>
        <label>Reason<select name="reason" required defaultValue="">
          <option value="" disabled>Select a reason</option>
          {Object.entries(accountSecurityReasons).filter(([value]) =>
            (action === "verify_email") === (value === "ownership_confirmed")).map(([value, title]) => <option key={value} value={value}>{title}</option>)}
        </select></label>
        <label>Current staff password<input ref={password} type="password" autoComplete="current-password" required maxLength={128} /></label>
        <div className="admin-actions">
          <button className="button" type="submit">Confirm {version !== undefined ? "lifecycle action" : action === "revoke_sessions" ? "revocation" : action === "require_password_reset" ? "reset requirement" : "email action"}</button>
          <button className="button" type="button" onClick={() => setAction(undefined)}>Cancel</button>
        </div>
      </fieldset>
    </form>}
    <p role="status">{pending ? "Applying security action…" : notice}</p>
    {error && <p className="admin-error" role="alert">{error}</p>}
  </>;
}
