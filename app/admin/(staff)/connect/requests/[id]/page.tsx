import { notFound } from "next/navigation";
import { z } from "zod";
import { dateTime } from "@/features/admin/view";
import { connectStaffPage } from "@/features/connect/access";
import { ReviewForms } from "@/features/connect/forms";
import { label,Meetings } from "@/features/connect/view";
import { connectStaff,staffRequest } from "@/lib/server/connect";

export default async function StaffRequest({params}:PageProps<"/admin/connect/requests/[id]">) {
  const actor = await connectStaffPage();
  const id = z.uuid().safeParse((await params).id);
  const detail = id.success?await staffRequest(id.data):null;
  if (!detail) notFound();
  const {item,updates,meetings,notes,audit} = detail;
  const staff = actor.role==="manager"?await connectStaff():[];
  const current = meetings.find(meeting=>!meeting.cancelled_at);
  const rows = [["Summary",item.payload.summary],["Proposal",item.payload.description],["Objectives",item.payload.objectives],
    ["Technology",item.payload.technology],["Model",item.payload.model],["Supporting link (unverified)",item.payload.link]];
  return <>
    <h1>{item.payload.title}</h1>
    <p>{label(item.status)} · {item.payload.kind} · Updated {dateTime(item.updated_at)}</p>
    <div className="admin-columns">
      <section className="card admin-section"><h2>Submission</h2>
        <p>{item.contact.name} · {item.contact.email}</p>
        <h3>{item.organization?.name??"Individual proposal"}</h3>
        {item.organization&&<dl className="admin-details">
          <dt>Type</dt><dd>{item.organization.kind}</dd><dt>Location</dt><dd>{item.organization.location}</dd>
          <dt>Website (unverified)</dt><dd>{item.organization.website}</dd><dt>Description</dt><dd>{item.organization.description}</dd>
        </dl>}
        {item.opportunity&&<p>Opportunity: {item.opportunity}</p>}
        {rows.map(([title,body])=>body&&<div key={title}><h3>{title}</h3><p className="connect-text">{body}</p></div>)}
      </section>
      {actor.role!=="viewer"&&<section className="card admin-section"><h2>Review actions</h2>
        <ReviewForms id={item.id} status={item.status} reviewer={item.reviewer_id} manager={actor.role==="manager"} staff={staff}
          meeting={current&&{id:current.id,at:current.scheduled_at.toISOString(),zone:current.zone,kind:current.kind,details:current.details}}/>
      </section>}
    </div>
    <section className="card admin-section"><h2>Applicant-visible history</h2>
      {updates.length?<ul className="admin-rows">{updates.map(update=><li key={update.id}><div>
        <p>{label(update.kind)} · {dateTime(update.created_at)}</p><p className="connect-text">{update.body}</p>
      </div></li>)}</ul>:<p>No applicant updates.</p>}
    </section>
    <section className="card admin-section"><h2>Meeting history</h2><Meetings items={meetings}/></section>
    <section className="card admin-section"><h2>Private notes and outcomes</h2>
      {notes.length?<ul className="admin-rows">{notes.map(note=><li key={note.id}><div>
        <p className="connect-text">{note.body}</p><p>{dateTime(note.created_at)}</p>
      </div></li>)}</ul>:<p>No private notes.</p>}
    </section>
    <section className="card admin-section"><h2>Audit trail</h2>
      <ul className="admin-rows">{audit.map(event=><li key={event.id}>
        {label(event.action)}{event.next_status?` · ${label(event.next_status)}`:""} · {dateTime(event.created_at)} · {event.actor_name??event.actor_kind}
      </li>)}</ul>
    </section>
  </>;
}
