import Link from "next/link";
import "@/app/connect/connect.css";
import { connectStaffPage } from "@/features/connect/access";
export default async function Layout({children}:{children:React.ReactNode}) {
  const actor = await connectStaffPage();
  return <div className="connect-workspace"><nav className="admin-actions" aria-label="Connect staff workspace">
    <Link href="/admin/connect">Overview</Link><Link href="/admin/connect/requests">Requests</Link>
    <Link href="/admin/connect/opportunities">Opportunities</Link>
    {actor.role==="manager"&&<Link href="/admin/connect/reports">Reports</Link>}
  </nav>{children}</div>;
}
