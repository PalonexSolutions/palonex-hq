"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { adminRequest } from "./client";
import { accountSecurityReasons } from "./account-security";

type Action = "revoke_sessions" | "require_password_reset";
const labels: Record<Action, string> = {
  revoke_sessions: "Revoke public sessions",
  require_password_reset: "Require password reset",
};

export function AccountSecurityPanel({ id, canRevoke, canReset }: { id: string; canRevoke: boolean; canReset: boolean }) {
  const router = useRouter();
  const [action, setAction] = useState<Action>();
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
        action, id, reason: data.get("reason"),
      });
      setNotice(`${action === "require_password_reset" ? "Password reset required. " : ""}Sessions revoked: ${affectedSessions}.`);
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
      {canRevoke && <button className="button" type="button" disabled={pending}
        aria-expanded={action === "revoke_sessions"} onClick={() => setAction("revoke_sessions")}>{labels.revoke_sessions}</button>}
      {canReset && <button className="button" type="button" disabled={pending}
        aria-expanded={action === "require_password_reset"} onClick={() => setAction("require_password_reset")}>{labels.require_password_reset}</button>}
    </div>
    {action && <form key={action} className="admin-form" onSubmit={submit}>
      <fieldset className="product-detail-fields" disabled={pending}>
        <legend>Confirm: {labels[action]}</legend>
        <p>{action === "require_password_reset"
          ? "The account holder will be signed out and must request a reset link to sign in again."
          : "The account holder will be signed out on all devices."}</p>
        <label>Reason<select name="reason" required defaultValue="">
          <option value="" disabled>Select a reason</option>
          {Object.entries(accountSecurityReasons).map(([value, title]) => <option key={value} value={value}>{title}</option>)}
        </select></label>
        <label>Current staff password<input ref={password} type="password" autoComplete="current-password" required maxLength={128} /></label>
        <div className="admin-actions">
          <button className="button" type="submit">Confirm {action === "revoke_sessions" ? "revocation" : "reset requirement"}</button>
          <button className="button" type="button" onClick={() => setAction(undefined)}>Cancel</button>
        </div>
      </fieldset>
    </form>}
    <p role="status">{pending ? "Applying security action…" : notice}</p>
    {error && <p className="admin-error" role="alert">{error}</p>}
  </>;
}
