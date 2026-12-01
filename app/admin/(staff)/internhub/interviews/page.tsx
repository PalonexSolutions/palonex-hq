import Link from "next/link";
import { recruitmentPage } from "@/features/internhub/access";
import { dateTime } from "@/features/admin/view";
import { label } from "@/features/internhub/view";
import { recruitmentInterviews } from "@/lib/server/internhub";
export default async function Interviews() {
  await recruitmentPage(true);
  const items = await recruitmentInterviews();
  return <>
    <h1>Interview schedule</h1>
    {items.length?<ul className="admin-rows">{items.map(item=><li key={item.id}>
      <Link className="text-link" href={`/admin/internhub/applications/${item.application_id}`}>{item.title}</Link>
      <p>{dateTime(item.scheduled_at)} · {label(item.state)}</p>
    </li>)}</ul>:<p>No pending interviews.</p>}
  </>;
}
