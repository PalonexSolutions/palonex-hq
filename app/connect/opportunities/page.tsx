import type { Metadata } from "next";
import Link from "next/link";
import { PageIntro } from "@/components/site";
import { kinds } from "@/features/connect/schema";
import { Pagination,pageNumber } from "@/features/connect/view";
import { publicOpportunities } from "@/lib/server/connect";

export const dynamic = "force-dynamic";
export const metadata:Metadata = {title:"Collaboration opportunities",description:"Find published PaLoNex collaboration opportunities.",alternates:{canonical:"/connect/opportunities"}};
export default async function Opportunities({searchParams}:PageProps<"/connect/opportunities">) {
  const params = await searchParams;
  const q = typeof params.q==="string"?params.q.replaceAll("\0","").trim().slice(0,120):"";
  const kind = kinds.find(value=>value===params.kind)??"";
  const page = pageNumber(params.page);
  const items = await publicOpportunities(q,kind,page);
  return <div className="shell content-page connect-workspace">
    <PageIntro label="Connect" title="Collaboration opportunities">Find a published opportunity or send a general proposal.</PageIntro>
    <form className="card product-filters" action="/connect/opportunities">
      <label>Search opportunities<input name="q" type="search" maxLength={120} defaultValue={q}/></label>
      <label>Collaboration type<select name="kind" defaultValue={kind}><option value="">All types</option>
        {kinds.map(value=><option key={value}>{value}</option>)}</select></label>
      <button className="button primary">Apply filters</button>
    </form>
    {items.length?<ul className="admin-rows">{items.slice(0,10).map(item=><li key={item.slug}><div>
      <h2><Link className="text-link" href={`/connect/opportunities/${item.slug}`}>{item.title}</Link></h2>
      <p>{item.kind} · {item.description.slice(0,240)}</p>
    </div></li>)}</ul>:<p className="lede">{q||kind?"No published opportunities match these filters.":"There are no published collaboration opportunities at the moment."}</p>}
    <Pagination page={page} more={items.length>10} href={next=>`?${new URLSearchParams({q,kind,page:String(next)})}`}/>
    <Link className="button" href="/connect/requests/new">Submit a general proposal</Link>
  </div>;
}
