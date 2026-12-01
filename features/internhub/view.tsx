import Link from "next/link";

export const label = (value: string) => value.replaceAll("_"," ");
export function pageNumber(value: string | string[] | undefined) {
  return typeof value==="string" && /^[1-9]\d{0,2}$/.test(value) ? Number(value) : 1;
}
export function Pages({page,more,href}:{page:number;more:boolean;href:(page:number)=>string}) {
  return <nav className="admin-actions" aria-label="Pages">
    {page>1 && <Link href={href(page-1)}>Previous page</Link>}
    {more && page<999 && <Link href={href(page+1)}>Next page</Link>}
  </nav>;
}
export function CandidateLinks() {
  return <nav className="admin-actions" aria-label="Candidate portal">
    <Link href="/internhub/dashboard">Dashboard</Link>
    <Link href="/internhub/profile">Profile</Link>
    <Link href="/internhub/applications">Applications</Link>
    <Link href="/account">Account settings</Link>
    <Link href="/internhub/opportunities">Open opportunities</Link>
  </nav>;
}
export function RecruitmentLinks({manager}:{manager:boolean}) {
  return <nav className="admin-actions" aria-label="Recruitment portal">
    <Link href="/admin/internhub">Overview</Link>
    <Link href="/admin/internhub/opportunities">Opportunities</Link>
    <Link href="/admin/internhub/applications">Applications</Link>
    {manager&&<><Link href="/admin/internhub/interviews">Interviews</Link><Link href="/admin/internhub/reports">Reports</Link></>}
  </nav>;
}

export function interviewTime(date: Date, zone: string) {
  return new Intl.DateTimeFormat("en-GB", {
    year:"numeric",month:"short",day:"numeric",hour:"2-digit",minute:"2-digit",timeZone:zone,timeZoneName:"short",
  }).format(date) + ` (${zone})`;
}
