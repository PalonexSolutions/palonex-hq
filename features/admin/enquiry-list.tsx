"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { statuses } from "../enquiries/schema";
import { priorities, type Priority } from "./schema";
import { categories } from "../enquiries/constants";
import { adminRequest } from "./client";

type Cursor = { time: string; id: string };
type Item = { id: string; priority: Priority; assignee_name: string | null; subject: string; category: keyof typeof categories; status: string; created_at: string };
type Page = { items: Item[]; nextCursor: Cursor | null };

export function EnquiryList({ initial, staff, manager }: { initial: Page; staff: { id: string; name: string }[]; manager: boolean }) {
  const [page, setPage] = useState(initial);
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [history, setHistory] = useState<(Cursor | null)[]>([null]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function load(query: Record<string, string>, cursors: (Cursor | null)[]) {
    setBusy(true); setError("");
    try {
      const cursor = cursors.at(-1);
      setPage(await adminRequest<Page>("/api/admin/enquiries", "POST", { ...query, ...(cursor ? { cursor } : {}) }));
      setHistory(cursors); setFilters(query);
    } catch (error) { setError((error as Error).message); }
    finally { setBusy(false); }
  }

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries([...new FormData(event.currentTarget)]
      .filter(([, value]) => typeof value === "string" && value !== "")) as Record<string, string>;
    void load(values, [null]);
  }

  return <>
    <form method="post" className="card admin-filters" onSubmit={search}>
      <label>Search enquiries <input name="search" type="search" maxLength={150} placeholder="Name, email or reference" /></label>
      <label>Status <select name="status"><option value="">All statuses</option>{statuses.map(status =>
        <option key={status} value={status}>{status.toLowerCase().replaceAll("_", " ")}</option>)}</select></label>
      <label>Priority <select name="priority"><option value="">All priorities</option>{priorities.map(priority =>
        <option key={priority} value={priority}>{priority.toLowerCase()}</option>)}</select></label>
      {manager && <label>Assignment <select name="assignment"><option value="">All assignments</option>
        <option value="mine">Assigned to me</option><option value="unassigned">Unassigned</option>
        {staff.map(member => <option key={member.id} value={member.id}>{member.name}</option>)}
      </select></label>}
      <label>Received from (UTC) <input name="start" type="date" /></label>
      <label>Received through (UTC) <input name="end" type="date" /></label>
      <label>Category <select name="category"><option value="">All categories</option>{Object.entries(categories).map(([key, name]) => <option key={key} value={key}>{name}</option>)}</select></label>
      <label>Sort by date <select name="order"><option value="newest">Newest first</option><option value="oldest">Oldest first</option></select></label>
      <button className="button primary" disabled={busy}>Apply filters</button>
    </form>
    {error && <p role="alert" className="admin-error">{error}</p>}
    <section className="card admin-section" aria-label="Enquiry results" aria-busy={busy}>
      {page.items.length ? <ul className="admin-rows">{page.items.map(item => <li key={item.id}>
        <div><Link className="text-link" prefetch={false} href={`/admin/enquiries/${item.id}`}>{item.subject}</Link>
          <p>{categories[item.category]} · {item.created_at.slice(0, 10)}</p>
          <p>{item.assignee_name ?? "Unassigned"} · {item.priority.toLowerCase()} priority</p>
        </div>
        <span className="status">{item.status.toLowerCase().replaceAll("_", " ")}</span>
      </li>)}</ul> : <p>No enquiries match these filters.</p>}
      <div className="admin-actions">
        <button className="button" disabled={busy || history.length < 2} onClick={() => load(filters, history.slice(0, -1))}>Previous page</button>
        <p role="status">{busy ? "Loading enquiries…" : `Page ${history.length} · ${page.items.length} results`}</p>
        <button className="button" disabled={busy || !page.nextCursor} onClick={() => load(filters, [...history, page.nextCursor])}>Next page</button>
      </div>
    </section>
  </>;
}
