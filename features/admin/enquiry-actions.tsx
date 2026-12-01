"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import type { Status } from "../enquiries/schema";
import { priorities, type Priority } from "./schema";
import { adminRequest } from "./client";

const label = (status: Status) => status.toLowerCase().replaceAll("_", " ");

type FollowupItem = { id: string; staff: string | null; name: string | null; description: string; due: string; completed: string | null; overdue: boolean };

export function EnquiryActions({ id, status, allowed, priority, assignee, staff, manager, actorId, followups }: {
  id: string; status: Status; allowed: readonly Status[]; priority: Priority; assignee: string | null;
  staff: { id: string; name: string }[]; manager: boolean; actorId: string; followups: FollowupItem[];
}) {
  const router = useRouter();
  const [target, setTarget] = useState<Status | "">("");
  const [reason, setReason] = useState("");
  const [editing, setEditing] = useState<FollowupItem | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");

  async function save(body: object, message: string, onSuccess: () => void) {
    setBusy(true); setError(""); setFeedback("");
    try {
      await adminRequest(`/api/admin/enquiries/${id}`, "PATCH", body);
      onSuccess();
      setFeedback(message);
      router.refresh();
    } catch (error) { setError((error as Error).message); }
    finally { setBusy(false); }
  }

  function addNote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    void save({ action: "note", note: new FormData(form).get("note") }, "Internal note added.", () => form.reset());
  }

  function saveFollowup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const due = new Date(String(fields.get("due")) + "Z");
    if (!Number.isFinite(due.getTime())) { setError("Choose a valid date and time."); return; }
    void save({ action: "followup", id: editing?.id, staff: fields.get("staff"), due: due.toISOString(),
      description: fields.get("description") }, editing ? "Follow-up updated." : "Follow-up scheduled.", () => {
      setEditing(null);
      form.reset();
    });
  }

  return <section className="card admin-section">
    <h2>Manage enquiry</h2>
    {allowed.length ? <div className="admin-form">
      <label>New status
        <select value={target} onChange={event => { setTarget(event.target.value as Status | ""); setConfirm(false); }}
          disabled={busy}>
          <option value="">Select a status</option>
          {allowed.map(next => <option value={next} key={next}>{label(next)}</option>)}
        </select>
      </label>
      {(target === "CLOSED" || target === "SPAM") && <label>Closure reason
        <textarea value={reason} onChange={event => { setReason(event.target.value); setConfirm(false); }} maxLength={500} disabled={busy} />
      </label>}
      {confirm && target ? <>
        <p>Change status from <strong>{label(status)}</strong> to <strong>{label(target)}</strong>? The change will be recorded in the audit history.</p>
        <div className="admin-actions">
          <button className="button primary" disabled={busy} onClick={() => save({ action: "status", from: status, to: target, reason: target === "CLOSED" || target === "SPAM" ? reason.trim() : undefined },
            "Enquiry status updated.", () => { setConfirm(false); setTarget(""); setReason(""); })}>Confirm status change</button>
          <button className="button" disabled={busy} onClick={() => setConfirm(false)}>Cancel</button>
        </div>
      </> : <button className="button" disabled={busy || !target || ((target === "CLOSED" || target === "SPAM") && !reason.trim())} onClick={() => setConfirm(true)}>Review status change</button>}
    </div> : <p>No status changes are available with your current access.</p>}
    <form method="post" className="admin-form" onSubmit={event => {
      event.preventDefault();
      void save({ action: "priority", priority: new FormData(event.currentTarget).get("priority") }, "Priority updated.", () => {});
    }}>
      <label>Priority <select key={priority} name="priority" defaultValue={priority}>{priorities.map(value =>
        <option key={value} value={value}>{value.toLowerCase()}</option>)}</select></label>
      <button className="button" disabled={busy}>Save priority</button>
    </form>
    {manager && <form method="post" className="admin-form" onSubmit={event => {
      event.preventDefault();
      void save({ action: "assign", staff: new FormData(event.currentTarget).get("staff") || null }, "Assignment updated.", () => {});
    }}>
      <label>Assigned staff <select key={assignee} name="staff" defaultValue={assignee ?? ""}>
        <option value="">Unassigned</option>
        {assignee && !staff.some(member => member.id === assignee) && <option value={assignee} disabled>Inactive staff</option>}
        {staff.map(member => <option key={member.id} value={member.id}>{member.name}</option>)}
      </select></label>
      <button className="button" disabled={busy}>Save assignment</button>
    </form>}
    <form method="post" className="admin-form" onSubmit={addNote}>
      <label>Internal note <textarea name="note" rows={4} required maxLength={2000} /></label>
      <button className="button primary" disabled={busy}>Add note</button>
    </form>
    <h3>Follow-ups</h3>
    {followups.length ? <ul className="admin-rows">{followups.map(followup => <li key={followup.id}>
      <div><p className="admin-message">{followup.description}</p>
        <p><time dateTime={followup.due}>{followup.due.slice(0, 16).replace("T", " ")} UTC</time> · {followup.name ?? "Unassigned"}</p>
        <p>{followup.completed ? `Completed ${followup.completed.slice(0, 16).replace("T", " ")} UTC` : followup.overdue ? "Overdue" : "Pending"}</p>
        {!followup.completed && (manager || followup.staff === actorId) && <div className="admin-actions">
          {status !== "ARCHIVED" && <button className="button" disabled={busy} onClick={() => setEditing(followup)}>Edit follow-up</button>}
          <button className="button" disabled={busy} onClick={() => save({ action: "complete", id: followup.id }, "Follow-up completed.",
            () => { if (editing?.id === followup.id) setEditing(null); })}>Complete follow-up</button>
        </div>}
      </div>
    </li>)}</ul> : <p>No follow-ups on this enquiry.</p>}
    {status !== "ARCHIVED" && <form method="post" className="admin-form" key={editing?.id ?? "new"} onSubmit={saveFollowup}>
      <label>Follow-up assignee<select name="staff" defaultValue={editing?.staff ?? actorId} required>
        {staff.map(member => <option key={member.id} value={member.id}>{member.name}</option>)}
      </select></label>
      <label>Follow-up date and time (UTC)<input name="due" type="datetime-local" defaultValue={editing?.due.slice(0, 16)} required /></label>
      <label>Follow-up description<textarea name="description" defaultValue={editing?.description} maxLength={1000} required /></label>
      <div className="admin-actions"><button className="button" disabled={busy}>{editing ? "Update follow-up" : "Schedule follow-up"}</button>
        {editing && <button type="button" className="button" onClick={() => setEditing(null)}>Cancel edit</button>}</div>
    </form>}
    {busy && <p role="status">Saving changes…</p>}
    {feedback && <p role="status">{feedback}</p>}
    {error && <p role="alert" className="admin-error">{error}</p>}
  </section>;
}
