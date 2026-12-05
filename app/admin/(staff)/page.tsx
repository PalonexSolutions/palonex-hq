import { canStaff } from "@/lib/server/staff-capabilities";
import Link from "next/link";
import { adminPage } from "@/features/admin/access";
import { dateTime, EnquiryLink, Metrics, StatusPill } from "@/features/admin/view";
import { overview, publishingActivity } from "@/lib/server/admin-enquiries";
import { operationsRole } from "@/lib/server/operations-access";

export default async function AdminHome() {
  const staff = await adminPage();
  const [role, publishing, accounts, insights] = await Promise.all([operationsRole(staff.id), publishingActivity(staff.id), canStaff(staff.id,"accounts","manage"), canStaff(staff.id,"insights","read")]);
  const data = role ? await overview({ id: staff.id, role }) : null;
  return <>
    <h1>Operations Center</h1>
    <nav className="admin-actions" aria-label="Operations shortcuts">
      {role && <Link className="button" href="/admin/enquiries">Open enquiry inbox</Link>}
      {role === "manager" && <><Link className="button" href="/admin/reports">View reports</Link>
        <Link className="button" href="/admin/notifications">Monitor delivery queue</Link></>}
      {insights && <Link className="button" href="/admin/insights">Insights publishing</Link>}
      {accounts && <Link className="button" href="/admin/accounts">Manage public accounts</Link>}
    </nav>
    {data ? <>
      <section className="admin-section">
        <h2>Enquiry overview</h2>
        {role === "agent" && <p>Shows enquiries assigned to you and your pending follow-ups on those enquiries.</p>}
        <Metrics values={[["Total enquiries", data.counts.total], ["New", data.counts.new],
          ["Reviewing", data.counts.reviewing], ["Qualified", data.counts.qualified],
          ["Pending follow-ups", data.pending.total], ["Overdue follow-ups", data.pending.overdue],
          ["Ever converted", data.counts.converted]]} />
      </section>
      <div className="admin-columns">
        <section className="card admin-section">
          <h2>Recent enquiries</h2>
          {data.recent.length ? <ul className="admin-rows">{data.recent.map(item => <li key={item.id}>
            <div><EnquiryLink id={item.id}>{item.subject}</EnquiryLink><p>{dateTime(item.created_at)}</p></div>
            <StatusPill status={item.status} />
          </li>)}</ul> : <p>No enquiries yet.</p>}
        </section>
        <section className="card admin-section">
          <h2>Upcoming and overdue follow-ups</h2>
          {data.followups.length ? <ul className="admin-rows">{data.followups.map(item => <li key={item.id}>
            <div><EnquiryLink id={item.enquiry_id}>View enquiry</EnquiryLink>
              <p>{dateTime(item.due_at)} · {item.assignee_name ?? "Unassigned"}</p></div>
            <StatusPill status={item.overdue ? "Overdue" : "Pending"} />
          </li>)}</ul> : <p>No pending follow-ups.</p>}
        </section>
        <section className="card admin-section">
          <h2>Recent enquiry activity</h2>
          {data.activity.length ? <ul className="admin-rows">{data.activity.map((item, index) => <li key={`${item.enquiry_id}-${index}`}>
            <div><EnquiryLink id={item.enquiry_id}>{item.action === "created" ? "Enquiry received" : item.action.replaceAll("_", " ")}</EnquiryLink>
              <p>{dateTime(item.created_at)}{item.actor_name ? ` · ${item.actor_name}` : ""}</p></div>
          </li>)}</ul> : <p>No enquiry activity yet.</p>}
        </section>
      </div>
    </> : <p className="lede">The enquiry workspace requires an Operations role.</p>}
    <section className="card admin-section">
      <h2>Recent publishing activity</h2>
      {publishing.length ? <ul className="admin-rows">{publishing.map((item, index) => <li key={`${item.created_at.toISOString()}-${index}`}>
        <span>{item.action.replaceAll("_", " ")}</span><span>{dateTime(item.created_at)}</span>
      </li>)}</ul> : <p>No publishing activity available with your current access.</p>}
    </section>
  </>;
}
