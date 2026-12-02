import Link from "next/link";
import { connectStaffPage } from "@/features/connect/access";
import { staffOpportunities } from "@/lib/server/connect";
export default async function Opportunities() {
  const actor = await connectStaffPage();
  const items = await staffOpportunities();
  return <><h1>Manage Connect opportunities</h1>
    {actor.role==="manager"&&<Link className="button primary" href="/admin/connect/opportunities/new">New opportunity</Link>}
    {items.length?<ul className="admin-rows">{items.map(item=><li key={item.slug}>
      <Link className="text-link" href={`/admin/connect/opportunities/${item.slug}`}>{item.title}</Link> · {item.status}
    </li>)}</ul>:<p>No opportunities.</p>}
  </>;
}
