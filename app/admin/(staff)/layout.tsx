import Link from "next/link";
import { adminPage } from "@/features/admin/access";
import { operationsRole } from "@/lib/server/operations-access";
import { LogoutButton } from "@/features/admin/auth-controls";

export default async function StaffLayout({ children }: { children: React.ReactNode }) {
  const staff = await adminPage();
  const role = await operationsRole(staff.id);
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
        <Link href="/admin/insights" prefetch={false}>Insights</Link>
        <Link href="/admin/accounts" prefetch={false}>Public accounts</Link>
      </nav>
      <LogoutButton />
    </header>
    {children}
  </div>;
}
