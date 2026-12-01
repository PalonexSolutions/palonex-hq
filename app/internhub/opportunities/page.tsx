import type { Metadata } from "next";
import Link from "next/link";
import { PageIntro } from "@/components/site";
import { label, Pages, pageNumber } from "@/features/internhub/view";
import { arrangements } from "@/features/internhub/schema";
import { openDepartments, openOpportunities } from "@/lib/server/internhub";
import { dateTime } from "@/features/admin/view";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title:"Internship opportunities",description:"Browse current PaLoNex internship opportunities.",alternates:{canonical:"/internhub/opportunities"},
};
export default async function Opportunities({searchParams}:PageProps<"/internhub/opportunities">) {
  const params = await searchParams;
  const field = (name:string)=>typeof params[name]==="string"?params[name].replaceAll("\0","").trim().slice(0,120):"";
  const [q,department,mode] = ["q","department","arrangement"].map(field);
  const arrangement = arrangements.find(value=>value===mode)??"";
  const page = pageNumber(params.page);
  const [items,departments] = await Promise.all([openOpportunities(q,department,arrangement,page),openDepartments()]);
  const href = (next:number)=>`?${new URLSearchParams({q,department,arrangement,page:String(next)})}`;
  return <div className="shell content-page internhub-workspace">
    <PageIntro label="InternHub" title="Open internship opportunities">Review the requirements and deadline before you apply.</PageIntro>
    <form className="card product-filters" action="/internhub/opportunities">
      <label>Search opportunities<input name="q" type="search" maxLength={120} defaultValue={q}/></label>
      <label>Department<select name="department" defaultValue={department}><option value="">All departments</option>
        {departments.map(item=><option key={item.department}>{item.department}</option>)}</select></label>
      <label>Work arrangement<select name="arrangement" defaultValue={arrangement}><option value="">All arrangements</option>
        {arrangements.map(value=><option key={value} value={value}>{label(value)}</option>)}</select></label>
      <button className="button primary">Apply filters</button>
    </form>
    {items.length?<ul className="admin-rows">{items.slice(0,10).map(item=><li key={item.slug}>
      <h2><Link className="text-link" href={`/internhub/opportunities/${item.slug}`}>{item.title}</Link></h2>
      <p>{item.department} · {label(item.arrangement)}{item.location?` · ${item.location}`:""}</p>
      <p>Apply by {dateTime(item.closes_at)}</p>
    </li>)}</ul>:<p className="lede">{q||department||arrangement?"No open opportunities match these filters.":"There are no open internship opportunities at the moment."}</p>}
    <Pages page={page} more={items.length>10} href={href}/>
  </div>;
}
