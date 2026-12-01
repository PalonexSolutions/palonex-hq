import { recruitmentPage } from "@/features/internhub/access";
import { label } from "@/features/internhub/view";
import { reportPeriod } from "@/features/admin/schema";
import { defaultReportPeriod } from "@/lib/server/operations-reports";
import { recruitmentReport } from "@/lib/server/internhub";
export default async function Reports({searchParams}:PageProps<"/admin/internhub/reports">) {
  await recruitmentPage(true);
  const params = await searchParams;
  const defaults = defaultReportPeriod();
  const parsed = reportPeriod.safeParse({start:params.start??defaults.start,end:params.end??defaults.end});
  const rows = parsed.success?await recruitmentReport(parsed.data.start,parsed.data.end):[];
  return <>
    <h1>Recruitment reports</h1>
    <p>Applications are grouped by submission date in UTC and counted by their current status. Interview records include reschedules and cancellations. Catalog counts reflect current publication status.</p>
    <form className="admin-form" action="/admin/internhub/reports">
      <label>Start date<input name="start" type="date" required defaultValue={parsed.data?.start??defaults.start}/></label>
      <label>End date<input name="end" type="date" required defaultValue={parsed.data?.end??defaults.end}/></label>
      <button className="button primary">Apply period</button>
    </form>
    {!parsed.success?<p role="alert">Choose an inclusive date range of up to 366 days.</p>:
      <div className="admin-columns">{["Status","Opportunity","Received (UTC)","Interview","Catalog"].map(group=>
        <section className="card admin-section" key={group}><h2>{group}</h2>
          {rows.some(row=>row.group_name===group)?<ul className="admin-rows">
            {rows.filter(row=>row.group_name===group).map(row=><li key={row.label}>{label(row.label)} · {row.total}</li>)}
          </ul>:<p>No activity to report.</p>}
        </section>)}</div>}
  </>;
}
