import { notFound } from "next/navigation";
import { recruitmentPage } from "@/features/internhub/access";
import { OpportunityForm } from "@/features/internhub/forms";
import { label } from "@/features/internhub/view";
import { dateTime } from "@/features/admin/view";
import { slug as slugSchema } from "@/features/internhub/schema";
import { opportunity,opportunityHistory } from "@/lib/server/internhub";
export default async function ManageOpportunity({params}:PageProps<"/admin/internhub/opportunities/[slug]">) {
  const actor = await recruitmentPage();
  const {slug} = await params;
  if (slug==="new") {
    if (actor.role!=="manager") notFound();
    return <><h1>New opportunity</h1><OpportunityForm/></>;
  }
  const item = slugSchema.safeParse(slug).success?await opportunity(slug,true):null;
  if (!item) notFound();
  const history = await opportunityHistory(slug);
  return <>
    <h1>{item.title}</h1>
    <p>{label(item.status)} · {item.department} · {label(item.arrangement)} · {item.duration}</p>
    <p>Application window: {dateTime(item.opens_at)} to {dateTime(item.closes_at)}</p>
    {actor.role==="manager"&&item.status!=="archived"?<OpportunityForm item={item}/>:<>
      <p className="internhub-text">{item.description}</p>
      <h2>Responsibilities</h2><p className="internhub-text">{item.responsibilities}</p>
      <h2>Required skills</h2><p className="internhub-text">{item.skills}</p>
      <h2>Eligibility</h2><p className="internhub-text">{item.eligibility}</p>
    </>}
    <section className="card admin-section"><h2>Opportunity history</h2>
      {history.length?<ul className="admin-rows">{history.map(event=><li key={event.id}>
        {label(event.action)} · {event.new_status&&label(event.new_status)} · {dateTime(event.created_at)}
      </li>)}</ul>:<p>No recorded updates.</p>}
    </section>
  </>;
}
