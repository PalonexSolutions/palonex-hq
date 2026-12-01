import Link from "next/link";
import { candidatePage } from "@/features/internhub/access";
import { Pages,label,pageNumber } from "@/features/internhub/view";
import { candidateApplications } from "@/lib/server/internhub";
export default async function Applications({searchParams}:PageProps<"/internhub/applications">) {
  const actor = await candidatePage();
  const page = pageNumber((await searchParams).page);
  const items = await candidateApplications(actor.id,page);
  return <>
    <h1>My applications</h1>
    {items.length?<ul className="admin-rows">{items.slice(0,20).map(item=><li key={item.id}>
      <Link className="text-link" href={`/internhub/applications/${item.id}`}>{item.title}</Link> · {label(item.status)}
    </li>)}</ul>:<p>No applications on this page.</p>}
    <Pages page={page} more={items.length>20} href={next=>`?page=${next}`}/>
  </>;
}
