import { notFound } from "next/navigation";
import { connectStaffPage } from "@/features/connect/access";
import { OpportunityForm } from "@/features/connect/forms";
import { slug as slugSchema } from "@/features/connect/schema";
import { staffOpportunity } from "@/lib/server/connect";
export default async function Opportunity({params}:PageProps<"/admin/connect/opportunities/[slug]">) {
  const actor = await connectStaffPage();
  const {slug} = await params;
  if (slug==="new") {
    if (actor.role!=="manager") notFound();
    return <><h1>New Connect opportunity</h1><OpportunityForm/></>;
  }
  const item = slugSchema.safeParse(slug).success?await staffOpportunity(slug):null;
  if (!item) notFound();
  return <><h1>{item.title}</h1><p>{item.status} · {item.kind}</p>
    {actor.role==="manager"&&item.status!=="closed"?<OpportunityForm value={item}/>:
      <><p className="connect-text">{item.description}</p><h2>Eligibility</h2><p className="connect-text">{item.eligibility}</p></>}
  </>;
}
