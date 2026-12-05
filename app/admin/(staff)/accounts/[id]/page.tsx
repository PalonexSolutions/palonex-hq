import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { adminPage } from "@/features/admin/access";
import { dateTime } from "@/features/admin/view";
import { identityDetail } from "@/lib/server/identity-admin";
import { accountSecurityReasons } from "@/features/admin/account-security";
import { AccountSecurityPanel } from "@/features/admin/account-security-panel";
import { accountSecurityAudit, accountSecurityStatus } from "@/lib/server/account-security";
import { capabilityAllowed, staffRole } from "@/lib/server/staff-capabilities";

export default async function PublicAccountDetail({ params }: { params: Promise<{ id: string }> }) {
  const staff = await adminPage();
  const role = await staffRole("accounts", staff.id);
  if (!capabilityAllowed("accounts", role, "read")) notFound();

  const id = z.uuid().safeParse((await params).id);
  if (!id.success) notFound();
  const account = await identityDetail(id.data);
  if (!account) notFound();

  const canRevoke = capabilityAllowed("accounts", role, "revoke_sessions");
  const canReset = capabilityAllowed("accounts", role, "require_password_reset");
  const [security, events] = await Promise.all([
    capabilityAllowed("accounts", role, "security_read") ? accountSecurityStatus(id.data) : null,
    capabilityAllowed("accounts", role, "audit_read") ? accountSecurityAudit(id.data) : null,
  ]);

  return <>
    <Link href="/admin/accounts" prefetch={false}>Back to public accounts</Link>
    <h1>Public account details</h1>
    <section className="card admin-section" aria-labelledby="public-account-name">
      <h2 id="public-account-name">{account.name}</h2>
      <dl className="admin-details">
        <dt>Email address</dt><dd>{account.email}</dd>
        <dt>Account ID</dt><dd>{account.id}</dd>
        <dt>Registration date</dt><dd><time dateTime={account.createdAt.toISOString()}>{dateTime(account.createdAt)}</time></dd>
        <dt>Email verification</dt><dd>{account.emailVerified ? "Verified" : "Unverified"}</dd>
        <dt>Account status</dt><dd>{account.status === "active" ? "Active" : "Suspended"}</dd>
      </dl>
    </section>
    {(security || events || canRevoke || canReset) && <section className="card admin-section" aria-labelledby="account-security">
      <h2 id="account-security">Account security</h2>
      {security && <p>Password reset: {security.resetRequired ? "Required" : "Not required"}</p>}
      {(canRevoke || canReset) && <AccountSecurityPanel id={id.data} canRevoke={canRevoke} canReset={canReset} />}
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
  </>;
}
