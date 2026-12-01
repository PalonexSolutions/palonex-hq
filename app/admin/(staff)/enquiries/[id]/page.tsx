import { notFound } from "next/navigation";
import Link from "next/link";
import { z } from "zod";
import { operationsPage } from "@/features/admin/operations-access";
import { mayChangeStatus } from "@/features/admin/schema";
import { EnquiryActions } from "@/features/admin/enquiry-actions";
import { dateTime, StatusPill } from "@/features/admin/view";
import { categories } from "@/features/enquiries/constants";
import { adminEnquiry, operationsStaff } from "@/lib/server/admin-enquiries";
import { transitions } from "@/lib/server/enquiries";

export default async function AdminEnquiry({ params }: { params: Promise<{ id: string }> }) {
  const actor = await operationsPage();
  const reference = z.uuid().safeParse((await params).id);
  if (!reference.success) notFound();
  const detail = await adminEnquiry(reference.data, actor);
  if (!detail) notFound();
  const { enquiry, notes, audit, followups } = detail;
  const manager = actor.role === "manager";
  const staff = manager ? await operationsStaff() : [{ id: actor.id, name: actor.name }];
  const allowed = transitions[enquiry.status].filter(status => mayChangeStatus(actor.role, enquiry.status, status));
  return <>
    <Link className="text-link admin-back" href="/admin/enquiries" prefetch={false}>Back to enquiries</Link>
    <h1>{enquiry.subject}</h1>
    <p className="lede admin-reference">Reference {enquiry.id} <StatusPill status={enquiry.status} /></p>
    <div className="admin-columns">
      <section className="card admin-section">
        <h2>Submission details</h2>
        <dl className="admin-details">
          <dt>Full name</dt><dd>{enquiry.full_name}</dd>
          <dt>Email</dt><dd>{enquiry.email}</dd>
          <dt>Organization</dt><dd>{enquiry.organization ?? "None provided"}</dd>
          <dt>Category</dt><dd>{categories[enquiry.category]}</dd>
          <dt>Submitted</dt><dd>{dateTime(enquiry.created_at)}</dd>
          <dt>Consent</dt><dd>Policy {enquiry.privacy_version} · {dateTime(enquiry.consented_at)}</dd>
          <dt>Status changed</dt><dd>{dateTime(enquiry.status_changed_at)}</dd>
          <dt>Priority</dt><dd>{enquiry.priority.toLowerCase()}</dd>
          <dt>Assigned staff</dt><dd>{enquiry.assignee_name ?? "Unassigned"}</dd>
          {enquiry.closure_reason && <><dt>Closure reason</dt><dd className="admin-message">{enquiry.closure_reason}</dd></>}
        </dl>
        <h3>Message</h3><p className="admin-message">{enquiry.message}</p>
      </section>
      <EnquiryActions id={enquiry.id} status={enquiry.status} allowed={allowed} priority={enquiry.priority}
        assignee={enquiry.assigned_to} staff={staff} manager={manager} actorId={actor.id}
        followups={followups.map(item => ({ id: item.id, staff: item.assigned_to, name: item.assignee_name,
          description: item.description, due: item.due_at.toISOString(), completed: item.completed_at?.toISOString() ?? null,
          overdue: !item.completed_at && item.due_at < new Date() }))} />
    </div>
    <div className="admin-columns">
      <section className="card admin-section">
        <h2>Internal notes</h2>
        {notes.length ? <><p>Most recent 50 notes.</p><ul className="admin-rows">{notes.map(note => <li key={note.id}><div>
          <p className="admin-message">{note.body}</p><p>{dateTime(note.created_at)} · {note.actor_name ?? "Staff"}</p>
        </div></li>)}</ul></> : <p>No internal notes.</p>}
      </section>
      <section className="card admin-section">
        <h2>Audit history</h2>
        <p>Most recent 50 actions and the original submission.</p>
        <ul className="admin-rows">{audit.map(entry => <li key={entry.id}><div>
          <strong>{entry.action === "status_changed" ? `Status changed from ${entry.previous_status} to ${entry.new_status}`
            : entry.action === "note_added" ? "Internal note added" : entry.action.replaceAll("_", " ")}</strong>
          {entry.detail && <p>{entry.detail}</p>}
          <p>{dateTime(entry.created_at)} · {entry.actor_name ?? "Staff"}</p>
        </div></li>)}
          <li><div><strong>Enquiry received</strong><p>{dateTime(enquiry.created_at)}</p></div></li>
        </ul>
      </section>
    </div>
  </>;
}
