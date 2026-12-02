import Link from "next/link";
import { privatePageMetadata,verifiedAccountPage } from "@/features/identity/page";

export const metadata = privatePageMetadata("Connect applicant portal");
export default async function Layout({children}:{children:React.ReactNode}) {
  await verifiedAccountPage();
  return <div className="shell content-page connect-workspace">
    <nav className="admin-actions" aria-label="Connect applicant portal">
      <Link href="/connect/dashboard">My requests</Link><Link href="/connect/requests/new">New proposal</Link>
      <Link href="/connect/organization">Organization profile</Link><Link href="/connect/opportunities">Opportunities</Link>
      <Link href="/account">Account settings</Link>
    </nav>{children}
  </div>;
}
