import { notFound } from "next/navigation";
import { z } from "zod";
import { recruitmentPage } from "@/features/internhub/access";
import { ReviewForms } from "@/features/internhub/forms";
import { interviewTime, label } from "@/features/internhub/view";
import { dateTime } from "@/features/admin/view";
import { recruitmentStaff,staffApplication } from "@/lib/server/internhub";

export default async function ReviewApplication({params}:PageProps<"/admin/internhub/applications/[id]">) {
  const actor = await recruitmentPage();
  const id = z.uuid().safeParse((await params).id);
  const details = id.success?await staffApplication(id.data):null;
  if (!details) notFound();
  const {app,events,interviews} = details;
  const manager = actor.role==="manager";
  const staff = manager?await recruitmentStaff():[];
  const profile = app.profile_snapshot;
  return <>
    <h1>{app.title}</h1>
    <p>{label(app.status)} · {dateTime(app.created_at)}</p>
    <div className="admin-columns">
      <section className="card admin-section"><h2>Submitted profile</h2>
        <dl className="admin-details">
          <dt>Name</dt><dd>{profile.name}</dd><dt>Email</dt><dd>{profile.email}</dd>
          <dt>Education</dt><dd>{profile.education}</dd><dt>Institution</dt><dd>{profile.institution}</dd>
          <dt>Skills</dt><dd className="internhub-text">{profile.skills}</dd>
          {profile.location&&<><dt>Location</dt><dd>{profile.location}</dd></>}
          {profile.experience&&<><dt>Experience</dt><dd className="internhub-text">{profile.experience}</dd></>}
        </dl>
        {app.statement&&<><h3>Statement</h3><p className="internhub-text">{app.statement}</p></>}
      </section>
      <section className="card admin-section"><h2>Recruitment actions</h2>
        <ReviewForms id={app.id} status={app.status} manager={manager} staff={staff} reviewer={app.reviewer_id} interviews={interviews}/>
      </section>
    </div>
    <section className="card admin-section"><h2>Interview history</h2>
      {interviews.length?<ul className="admin-rows">{interviews.map(item=><li key={item.id}>
        <p>{label(item.kind)} · {label(item.state)} · {interviewTime(item.scheduled_at,item.time_zone)}</p>
        <p className="internhub-text">{item.details}</p>{item.evaluation&&<p className="internhub-text">{item.evaluation}</p>}
      </li>)}</ul>:<p>No interviews scheduled.</p>}
    </section>
    <section className="card admin-section"><h2>Recruitment history and notes</h2>
      <ul className="admin-rows">{events.map(event=><li key={event.id}>
        <p>{label(event.action)}{event.new_status?` · ${label(event.new_status)}`:""} · {dateTime(event.created_at)}
          {event.actor_name?` · ${event.actor_name}`:""}</p>
        {event.detail&&<p className="internhub-text">{event.detail}</p>}
      </li>)}</ul>
    </section>
  </>;
}
