import Link from "next/link";
import { recruitmentPage } from "@/features/internhub/access";
import { Metrics,dateTime } from "@/features/admin/view";
import { recruitmentReport,staffApplications } from "@/lib/server/internhub";
import { defaultReportPeriod } from "@/lib/server/operations-reports";
import { label } from "@/features/internhub/view";

export default async function Recruitment() {
  const actor = await recruitmentPage();
  const period = defaultReportPeriod();
  const [items,report] = await Promise.all([staffApplications("","",1),
    actor.role==="manager"?recruitmentReport(period.start,period.end):[]]);
  const applications = report.filter(row=>row.group_name==="Status");
  return <>
    <h1>InternHub recruitment</h1>
    {actor.role==="manager"&&<Metrics values={[
      ["Applications received in 30 days",applications.reduce((sum,row)=>sum+row.total,0)],
      ["Selected in that cohort",applications.find(row=>row.label==="selected")?.total??0],
      ["Published opportunities",report.find(row=>row.group_name==="Catalog"&&row.label==="published")?.total??0],
    ]}/>}
    <section className="card admin-section"><h2>Recent applications</h2>
      {items.length?<ul className="admin-rows">{items.slice(0,5).map(item=><li key={item.id}>
        <Link className="text-link" href={`/admin/internhub/applications/${item.id}`}>{item.title}</Link>
        <p>{label(item.status)} · {dateTime(item.created_at)}</p>
      </li>)}</ul>:<p>No applications yet.</p>}
    </section>
  </>;
}
