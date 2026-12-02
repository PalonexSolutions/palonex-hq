import Link from "next/link";
import { dateTime } from "@/features/admin/view";
import type { RequestSummary } from "@/lib/server/connect";

export const label = (value:string)=>value.replaceAll("_"," ");
export function pageNumber(value:string|string[]|undefined) {
  return typeof value==="string"&&/^[1-9]\d{0,2}$/.test(value)?Number(value):1;
}
export function Pagination({page,more,href}:{page:number;more:boolean;href:(page:number)=>string}) {
  return <nav className="admin-actions" aria-label="Pages">
    {page>1&&<Link href={href(page-1)}>Previous page</Link>}
    {more&&page<999&&<Link href={href(page+1)}>Next page</Link>}
  </nav>;
}
export function RequestList({items,staff=false}:{items:RequestSummary[];staff?:boolean}) {
  return items.length?<ul className="admin-rows">{items.map(item=><li key={item.id}>
    <div><Link className="text-link" href={`${staff?"/admin":""}/connect/requests/${item.id}`}>{item.title}</Link>
      <p>{label(item.status)} · {item.submitted_at?`Submitted ${dateTime(item.submitted_at)}`:"Draft"}</p>
      <p>Updated {dateTime(item.updated_at)}</p></div>
  </li>)}</ul>:<p>No requests on this page.</p>;
}
export function Meetings({items}:{items:{id:string;kind:string;scheduled_at:Date;zone:string;details:string;cancelled_at:Date|null}[]}) {
  return items.length?<ul className="admin-rows">{items.map(item=><li key={item.id}><div>
    <p>{label(item.kind)} · {new Intl.DateTimeFormat("en-GB",{dateStyle:"medium",timeStyle:"short",timeZone:item.zone}).format(item.scheduled_at)} ({item.zone})</p>
    <p className="connect-text">{item.details}</p>
    {item.cancelled_at&&<p>Cancelled {dateTime(item.cancelled_at)}</p>}
  </div></li>)}</ul>:<p>No meetings to display.</p>;
}
