import Link from "next/link";
import { dateTime } from "@/features/admin/view";
import { privatePageMetadata,verifiedAccountPage } from "@/features/identity/page";
import { notificationInbox,notificationModules } from "@/lib/server/platform-notifications";
import { MarkRead,Preference } from "./controls";

export const metadata = privatePageMetadata("Notifications");
const labels = {internhub:"InternHub",connect:"Connect"};
export default async function Notifications() {
  const user = await verifiedAccountPage();
  const {items,preferences} = await notificationInbox(user.id);
  return <div className="shell content-page identity-page">
    <header className="page-intro"><Link className="text-link" href="/account">Back to account</Link><h1>Notifications</h1></header>
    <section className="card"><h2>Recent updates</h2>
      {items.length?<ul>{items.map(item=><li key={item.id}>
        <p>{labels[item.module]} · {item.kind} · {item.read_at?"Read":"Unread"} · {dateTime(item.created_at)}</p>
        <Link className="text-link" href={item.module==="internhub"?`/internhub/applications/${item.resource_id}`:`/connect/requests/${item.resource_id}`}>Open update</Link>
        {!item.read_at&&<MarkRead id={item.id}/>}
      </li>)}</ul>:<p>No notifications yet.</p>}
    </section>
    <section className="card"><h2>Preferences</h2>
      <p>These settings control new in-app notifications. Account verification and recovery are separate.</p>
      {notificationModules.map(module=><Preference key={module} module={module} enabled={preferences[module]??true} label={labels[module]}/>)}
    </section>
  </div>;
}
