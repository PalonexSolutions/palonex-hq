import { notFound } from "next/navigation";
import { canStaff } from "@/lib/server/staff-capabilities";
import { adminPage } from "@/features/admin/access";
import { PublicAccounts } from "@/features/admin/public-accounts";
import { Metrics } from "@/features/admin/view";
import { identityCounts, identityListing } from "@/lib/server/identity-admin";

export default async function AdminAccounts() {
  const staff = await adminPage();
  if (!await canStaff(staff.id,"accounts","read")) notFound();
  const includeDeleted = await canStaff(staff.id,"accounts","read_lifecycle");
  const [counts, listing] = await Promise.all([identityCounts(includeDeleted), identityListing("", 1, includeDeleted)]);
  return <>
    <h1>Public accounts</h1>
    <Metrics values={[["Total accounts", counts.total], ["Verified", counts.verified], ["Suspended", counts.suspended], ...(includeDeleted ? [["Soft deleted", counts.softDeleted] as [string, number]] : [])]} />
    <PublicAccounts initial={{ ...listing, items: listing.items.map(account => ({
      ...account, createdAt: account.createdAt.toISOString(),
    })) }} />
  </>;
}
