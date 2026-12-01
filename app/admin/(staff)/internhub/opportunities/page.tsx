import Link from "next/link";
import { recruitmentPage } from "@/features/internhub/access";
import { staffOpportunities } from "@/lib/server/internhub";
import { dateTime } from "@/features/admin/view";
import { label,Pages,pageNumber } from "@/features/internhub/view";
export default async function ManageOpportunities({searchParams}:PageProps<"/admin/internhub/opportunities">) {
  const actor = await recruitmentPage();
  const page = pageNumber((await searchParams).page);
  const items = await staffOpportunities(page);
  return <>
    <h1>Manage opportunities</h1>
    {actor.role==="manager"&&<Link className="button primary" href="/admin/internhub/opportunities/new">New opportunity</Link>}
    {items.length?<ul className="admin-rows">{items.slice(0,20).map(item=><li key={item.slug}>
      <Link className="text-link" href={`/admin/internhub/opportunities/${item.slug}`}>{item.title}</Link>
      <p>{label(item.status)} · Closes {dateTime(item.closes_at)}</p>
    </li>)}</ul>:<p>No opportunities on this page.</p>}
    <Pages page={page} more={items.length>20} href={next=>`?page=${next}`}/>
  </>;
}
