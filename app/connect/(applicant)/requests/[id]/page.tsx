import { notFound } from "next/navigation";
import { z } from "zod";
import { verifiedAccountPage } from "@/features/identity/page";
import { ApplicantActions,ProposalForm,SubmitProposal } from "@/features/connect/forms";
import { label,Meetings } from "@/features/connect/view";
import { dateTime } from "@/features/admin/view";
import { applicantRequest,getOrganization } from "@/lib/server/connect";

export default async function Request({params}:PageProps<"/connect/requests/[id]">) {
  const actor = await verifiedAccountPage();
  const id = z.uuid().safeParse((await params).id);
  const detail = id.success?await applicantRequest(actor,id.data):null;
  if (!detail) notFound();
  const {item,updates,meetings,informationPending} = detail;
  return <>
    <h1>{item.payload.title}</h1>
    <p>Status: {label(item.status)} · Updated {dateTime(item.updated_at)}</p>
    {item.submitted_at&&<p>Submitted {dateTime(item.submitted_at)}</p>}
    {item.status==="draft"?<>
      <ProposalForm id={item.id} value={item.payload} opportunity={item.opportunity} hasOrganization={Boolean(await getOrganization(actor.id))}/>
      <section className="card admin-section"><h2>Submit saved proposal</h2>
        <p>Save any edits above before submitting.</p><SubmitProposal id={item.id}/>
      </section>
    </>:<>
      <section className="card admin-section"><h2>Submitted proposal</h2><p>{item.organization?.name??"Individual"} · {item.payload.kind}</p>
        <p className="connect-text">{item.payload.summary}</p>
        <details><summary>View proposal details</summary>
          {Object.entries({Description:item.payload.description,Objectives:item.payload.objectives,Technology:item.payload.technology,
            "Collaboration model":item.payload.model,"Supporting link":item.payload.link}).filter(([,body])=>body).map(([title,body])=>
            <div key={title}><h3>{title}</h3><p className="connect-text">{body}</p></div>)}
        </details>
      </section>
      <section className="card admin-section"><h2>Updates</h2>
        {updates.length?<ul className="admin-rows">{updates.map(update=><li key={update.id}><div>
          <p><strong>{label(update.kind)}</strong> · {dateTime(update.created_at)}</p><p className="connect-text">{update.body}</p>
        </div></li>)}</ul>:<p>No updates yet.</p>}
      </section>
      <section className="card admin-section"><h2>Meetings</h2><Meetings items={meetings}/></section>
      <ApplicantActions id={item.id} status={item.status} pending={informationPending}/>
    </>}
  </>;
}
