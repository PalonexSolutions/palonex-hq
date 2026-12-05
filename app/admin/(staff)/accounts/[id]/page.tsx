import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { AccountActivity } from "@/features/admin/account-activity-panel";
import { adminPage } from "@/features/admin/access";
import { dateTime } from "@/features/admin/view";
import { identityDetail } from "@/lib/server/identity-admin";
import { accountSecurityReasons } from "@/features/admin/account-security";
import { lifecycleStatus, retentionStatus } from "@/lib/server/account-lifecycle";
import { lifecycleActions } from "@/features/admin/account-lifecycle";
import { accountEmailStatus } from "@/lib/server/account-email";
import { AccountSecurityPanel } from "@/features/admin/account-security-panel";
import { accountSecurityAudit, accountSecurityStatus } from "@/lib/server/account-security";
import { capabilityAllowed, staffRole } from "@/lib/server/staff-capabilities";

export default async function PublicAccountDetail({ params }: { params: Promise<{ id: string }> }) {
  const staff = await adminPage();
  const role = await staffRole("accounts", staff.id);
  if (!capabilityAllowed("accounts", role, "read")) notFound();

  const id = z.uuid().safeParse((await params).id);
  if (!id.success) notFound();
  const canReadLifecycle = capabilityAllowed("accounts", role, "read_lifecycle");
  const account = await identityDetail(id.data, canReadLifecycle);
  if (!account) notFound();

  const canRevoke = capabilityAllowed("accounts", role, "revoke_sessions");
  const canReset = capabilityAllowed("accounts", role, "require_password_reset");
  const emailActions = (["send_password_reset","resend_verification","verify_email"] as const)
    .filter(action => account.status === "active" && capabilityAllowed("accounts", role, action)
      && (action === "send_password_reset" || !account.emailVerified));
  const emailRead = capabilityAllowed("accounts", role, "email_read");
  const [security, events, emailStatus, emailEvents, lifecycle, retention] = await Promise.all([
    capabilityAllowed("accounts", role, "security_read") ? accountSecurityStatus(id.data) : null,
    capabilityAllowed("accounts", role, "audit_read") ? accountSecurityAudit(id.data) : null,
    emailRead ? accountEmailStatus(id.data) : null,
    emailRead ? accountSecurityAudit(id.data, "email") : null,
    canReadLifecycle ? lifecycleStatus(id.data) : null,
    capabilityAllowed("accounts", role, "retention_read") ? retentionStatus(id.data) : null,

  ]);

  return <>
    <Link href="/admin/accounts" prefetch={false}>Back to public accounts</Link>
    <h1>Public account details</h1>
    <section className="card admin-section" aria-labelledby="public-account-name">
      <h2 id="public-account-name">{account.name}</h2>
      <dl className="admin-details">
        {account.status !== "soft_deleted" && <><dt>Email address</dt><dd>{account.email}</dd></>}
        <dt>Account ID</dt><dd>{account.id}</dd>
        <dt>Registration date</dt><dd><time dateTime={account.createdAt.toISOString()}>{dateTime(account.createdAt)}</time></dd>
        {account.status !== "soft_deleted" && <><dt>Email verification</dt><dd>{account.emailVerified ? "Verified" : "Unverified"}</dd></>}
        <dt>Account status</dt><dd>{account.status === "active" ? "Active" : account.status === "suspended" ? "Suspended" : "Soft deleted"}</dd>
      </dl>
    </section>
    {(security || events || canRevoke || canReset) && <section className="card admin-section" aria-labelledby="account-security">
      <h2 id="account-security">Account security</h2>
      {security && <p>Password reset: {security.resetRequired ? "Required" : "Not required"}</p>}
      {(canRevoke || canReset) && <AccountSecurityPanel id={id.data} actions={["revoke_sessions", "require_password_reset"].filter((action): action is "revoke_sessions" | "require_password_reset" => action === "revoke_sessions" ? canRevoke : canReset)} />}
      {events && <>
        <h3>Recent security events</h3>
        {events.length ? <ul>{events.map(event => <li key={event.id}>
          <strong>{event.action === "revoke_sessions" ? "Session revocation" : event.action === "require_password_reset"
            ? "Reset requirement" : "Password reset completed"}</strong>
          {" · "}{event.actorType === "public" ? "Account holder" : event.actorName ?? event.actorId}
          {" · "}<time dateTime={event.createdAt.toISOString()}>{dateTime(event.createdAt)}</time>
          {" · "}{event.outcome === "succeeded" ? "Succeeded" : "Denied"}
          {event.reason && <> · {accountSecurityReasons[event.reason]}</>}
        </li>)}</ul> : <p>No security events recorded.</p>}
      </>}
    </section>}
    {emailStatus && <section className="card admin-section" aria-labelledby="email-verification">
      <h2 id="email-verification">Email &amp; verification</h2>
      <dl className="admin-details">
        <dt>Current address</dt><dd>{account.email}</dd>
        <dt>Verification</dt><dd>{emailStatus.emailVerified ? "Verified" : "Unverified"}</dd>
        <dt>Email change</dt><dd>{emailStatus.pending ? "Awaiting confirmation" : "None pending"}</dd>
        <dt>Last verification request</dt><dd>{emailStatus.lastVerificationRequest ? dateTime(emailStatus.lastVerificationRequest) : "None recorded"}</dd>
      </dl>
      {emailActions.length > 0 && <AccountSecurityPanel id={id.data} actions={emailActions} />}
      <h3>Recent email events</h3>
      {emailEvents?.length ? <ul>{emailEvents.map(event => <li key={event.id}>
        {event.action.replaceAll("_", " ")} · {event.outcome} · {dateTime(event.createdAt)}
      </li>)}</ul> : <p>No email events recorded.</p>}
    </section>}
    {lifecycle && <section className="card admin-section" aria-labelledby="account-lifecycle">
      <h2 id="account-lifecycle">Account lifecycle</h2>
      <p>Status: {lifecycle.status.replaceAll("_", " ")}</p>
      {lifecycle.changedAt && <p>Last transition: {dateTime(lifecycle.changedAt)}</p>}
      {lifecycle.deletedAt && <p>Soft deleted: {dateTime(lifecycle.deletedAt)}</p>}
      {lifecycle.recoveryPending && <p>Recovery awaiting account-holder confirmation.</p>}
      {lifecycle.status !== "soft_deleted" && <AccountSecurityPanel id={id.data} version={lifecycle.version}
        actions={lifecycleActions.filter(action => capabilityAllowed("accounts", role, action) &&
          (action === "soft_delete" || (action === "suspend" ? lifecycle.status === "active" :
            lifecycle.status === "suspended" && (action !== "recover" || account.emailVerified))))} />}
      {retention && <>
        <h3>Retention review</h3>
        <p>Permanent purge is blocked pending policy approval and operator document review.</p>
        <ul>
          {retention.internHub && <li>InternHub activity</li>}
          {retention.connect && <li>Connect activity</li>}
          {retention.notifications && <li>Notification data</li>}
        </ul>
      </>}
      <h3>Recent lifecycle events</h3>
      {lifecycle.events.length ? <ul>{lifecycle.events.map(event => <li key={event.id}>
        {event.action.replaceAll("_", " ")} · {event.outcome} · {dateTime(event.createdAt)}
        {event.reason && <> · {accountSecurityReasons[event.reason]}</>}
      </li>)}</ul> : <p>No lifecycle events recorded.</p>}
    </section>}
    {capabilityAllowed("accounts", role, "activity_read") && <AccountActivity id={id.data}
      canInspect={capabilityAllowed("accounts", role, "activity_detail")}
      canViewQueue={capabilityAllowed("accounts", role, "operations_read")} />}
  </>;
}
