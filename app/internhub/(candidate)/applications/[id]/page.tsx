import { notFound } from "next/navigation";
import { z } from "zod";
import { dateTime } from "@/features/admin/view";
import { candidatePage } from "@/features/internhub/access";
import { WithdrawForm } from "@/features/internhub/forms";
import { withdrawable } from "@/features/internhub/schema";
import { interviewTime, label } from "@/features/internhub/view";
import { candidateApplication } from "@/lib/server/internhub";

export default async function Application({params}:PageProps<"/internhub/applications/[id]">) {
  const actor = await candidatePage();
  const id = z.uuid().safeParse((await params).id);
  const detail = id.success ? await candidateApplication(actor,id.data) : null;
  if (!detail) notFound();
  const {app,events,interviews} = detail;
  return <>
    <h1>{app.title}</h1>
    <p>Status: {label(app.status)} · Submitted {dateTime(app.created_at)}</p>
    <section className="card admin-section"><h2>Interviews</h2>
      {interviews.length?<ul className="admin-rows">{interviews.map(item=><li key={item.id}>
        <p>{label(item.kind)} · {label(item.state)} · {interviewTime(item.scheduled_at,item.time_zone)}</p>
        <p className="internhub-text">{item.details}</p>
      </li>)}</ul>:<p>No interview invitations yet.</p>}
    </section>
    <section className="card admin-section"><h2>Application updates</h2>
      <ul className="admin-rows">{events.map(item=><li key={item.id}>
        {label(item.action)}{item.new_status&&item.action!==item.new_status?` · ${label(item.new_status)}`:""} · {dateTime(item.created_at)}
      </li>)}</ul>
    </section>
    {withdrawable(app.status)&&<WithdrawForm id={app.id}/>}
  </>;
}
