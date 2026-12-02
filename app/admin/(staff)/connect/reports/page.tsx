import { reportPeriod } from "@/features/admin/schema";
import { ReportDownload } from "@/features/admin/report-download";
import { connectStaffPage } from "@/features/connect/access";
import { defaultReportPeriod } from "@/lib/server/operations-reports";
import { reports } from "@/lib/server/connect";
import { label } from "@/features/connect/view";

export default async function Reports({searchParams}:PageProps<"/admin/connect/reports">) {
  await connectStaffPage(true);
  const defaults = defaultReportPeriod();
  const values = await searchParams;
  const period = reportPeriod.safeParse({start:values.start??defaults.start,end:values.end??defaults.end});
  const rows = period.success?await reports(period.data.start,period.data.end):[];
  return <><h1>Connect reports</h1>
    <p>Reports use an inclusive UTC submission window, current statuses and recorded decisions. Turnaround measures elapsed hours from submission to the first staff status change.</p>
    <form className="admin-form" action="/admin/connect/reports">
      <label>Start date<input name="start" type="date" required defaultValue={period.data?.start??defaults.start}/></label>
      <label>End date<input name="end" type="date" required defaultValue={period.data?.end??defaults.end}/></label>
      <button className="button primary">Apply period</button>
    </form>
    {period.success?<><ReportDownload period={period.data} endpoint="/api/admin/connect/export" filename="palonex-connect.csv"/>
      <div className="admin-columns">{["Summary","Type","Status","Received (UTC)"].map(section=><section className="card admin-section" key={section}>
        <h2>{section}</h2>{rows.some(row=>row.section===section)?<ul className="admin-rows">{rows.filter(row=>row.section===section)
          .map(row=><li key={row.label}>{label(row.label)} · {row.value}</li>)}</ul>:<p>No submissions in this period.</p>}
      </section>)}</div></>:<p role="alert">Choose a date range of up to 366 inclusive days.</p>}
  </>;
}
