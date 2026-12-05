import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { adminPage } from "@/features/admin/access";
import { dateTime } from "@/features/admin/view";
import { identityDetail } from "@/lib/server/identity-admin";
import { canStaff } from "@/lib/server/staff-capabilities";

export default async function PublicAccountDetail({ params }: { params: Promise<{ id: string }> }) {
  const staff = await adminPage();
  if (!await canStaff(staff.id, "accounts", "read")) notFound();

  const id = z.uuid().safeParse((await params).id);
  if (!id.success) notFound();
  const account = await identityDetail(id.data);
  if (!account) notFound();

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
  </>;
}
