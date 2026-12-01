import { ReportDownload } from "@/features/admin/report-download";
import { operationsPage } from "@/features/admin/operations-access";
import { reportPeriod } from "@/features/admin/schema";
import { Metrics, StatusPill } from "@/features/admin/view";
import { categories } from "@/features/enquiries/constants";
import { defaultReportPeriod, operationsReport } from "@/lib/server/operations-reports";

export default async function Reports({ searchParams }: PageProps<"/admin/reports">) {
  await operationsPage(true);
  const query = await searchParams;
  const fallback = defaultReportPeriod();
  const parsed = reportPeriod.safeParse({ start: query.start ?? fallback.start, end: query.end ?? fallback.end });
  const report = parsed.success ? await operationsReport(parsed.data) : null;
  return <>
    <h1>Operations reports</h1>
    <p className="lede">Choose a UTC date range. Enquiries are grouped by receipt date, with current outcomes.</p>
    <form className="card admin-filters" action="/admin/reports">
      <label>Start date<input name="start" type="date" defaultValue={typeof query.start === "string" ? query.start : fallback.start} required /></label>
      <label>End date<input name="end" type="date" defaultValue={typeof query.end === "string" ? query.end : fallback.end} required /></label>
      <button className="button primary">Apply period</button>
    </form>
    {parsed.success && report ? <>
      <ReportDownload period={parsed.data} />
      <Metrics values={[["Received", report.received], ["Ever converted", report.converted], ["Open", report.open], ["Closed", report.closed]]} />
      <p>Conversion rate: {report.received ? `${(100 * report.converted / report.received).toFixed(1)}%` : "Unavailable for an empty period"}</p>
      <div className="admin-columns">
        <section className="card admin-section"><h2>Current status</h2>{report.statuses.length ? <ul className="admin-rows">{report.statuses.map(row => <li key={row.label}><StatusPill status={row.label} /> <strong>{row.total}</strong></li>)}</ul> : <p>No enquiries in this period.</p>}</section>
        <section className="card admin-section"><h2>Enquiry type</h2>{report.categories.length ? <ul className="admin-rows">{report.categories.map(row => <li key={row.label}>{categories[row.label as keyof typeof categories]} <strong>{row.total}</strong></li>)}</ul> : <p>No enquiry types in this period.</p>}</section>
        <section className="card admin-section"><h2>Enquiries over time</h2>{report.days.length ? <ul className="admin-rows">{report.days.map(row => <li key={row.label}><time dateTime={row.label}>{row.label}</time> <strong>{row.total}</strong></li>)}</ul> : <p>No submissions in this period.</p>}</section>
        <section className="card admin-section"><h2>Follow-ups created in the period</h2><dl className="admin-details">
          <dt>Total</dt><dd>{report.followups.scheduled}</dd>
          <dt>Completed</dt><dd>{report.followups.completed}</dd>
          <dt>Overdue</dt><dd>{report.followups.overdue}</dd>
        </dl></section>
      </div>
    </> : <p role="alert">Choose a valid period of up to 366 inclusive days.</p>}
  </>;
}
