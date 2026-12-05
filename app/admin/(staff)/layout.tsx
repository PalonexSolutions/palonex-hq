import { canStaff } from "@/lib/server/staff-capabilities";
import { connectRole } from "@/lib/server/connect";
import Link from "next/link";
import { adminPage } from "@/features/admin/access";
import { recruitmentRole } from "@/lib/server/internhub";
import { productRole } from "@/lib/server/products";
import { operationsRole } from "@/lib/server/operations-access";
import { LogoutButton } from "@/features/admin/auth-controls";

export default async function StaffLayout({ children }: { children: React.ReactNode }) {
  const staff = await adminPage();
  const [role, catalogRole, hiringRole, partnershipRole, accounts, insights] = await Promise.all([operationsRole(staff.id), productRole(staff.id), recruitmentRole(staff.id), connectRole(staff.id), canStaff(staff.id,"accounts","manage"), canStaff(staff.id,"insights","read")]);
  return <div className="shell admin-shell">
    <header className="admin-header">
      <div><p className="eyebrow">PALONEX HQ ADMIN</p><p className="admin-staff-name">{staff.name}</p></div>
      <nav aria-label="Admin navigation">
        <Link href="/admin" prefetch={false}>Overview</Link>
        {role && <Link href="/admin/enquiries" prefetch={false}>Enquiries</Link>}
        {role === "manager" && <>
          <Link href="/admin/reports" prefetch={false}>Reports</Link>
          <Link href="/admin/notifications" prefetch={false}>Notifications</Link>
        </>}
        {catalogRole && <Link href="/admin/products" prefetch={false}>Products</Link>}
        {hiringRole && <Link href="/admin/internhub" prefetch={false}>Recruitment</Link>}
        {partnershipRole && <Link href="/admin/connect" prefetch={false}>Connect</Link>}
        {insights && <Link href="/admin/insights" prefetch={false}>Insights</Link>}
        {accounts && <Link href="/admin/accounts" prefetch={false}>Public accounts</Link>}
      </nav>
      <LogoutButton />
    </header>
    {children}
  </div>;
}
