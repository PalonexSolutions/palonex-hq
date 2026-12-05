"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import type { LifecycleState } from "./account-lifecycle";
import { adminRequest } from "./client";

type Account = {
  id: string; name: string; email: string; emailVerified: boolean; createdAt: string; status: LifecycleState;
};
type Results = { items: Account[]; more: boolean };

export function PublicAccounts({ initial }: { initial: Results }) {
  const [results, setResults] = useState(initial);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const api = "/api/admin/accounts";

  async function load(next: number, query: string) {
    setResults(await adminRequest<Results>(api, "POST", { action: "list", search: query, page: next }));
    setPage(next); setSearch(query);
  }

  async function browse(next: number, query: string) {
    setBusy(true); setError("");
    try { await load(next, query); }
    catch (error) { setError((error as Error).message); }
    finally { setBusy(false); }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void browse(1, String(new FormData(event.currentTarget).get("search") ?? ""));
  }

  return <>
    <form method="post" className="card admin-form" onSubmit={submit}>
      <label>Search public accounts <input name="search" type="search" maxLength={150} placeholder="Name, email or account reference" /></label>
      <button className="button primary" disabled={busy}>Search accounts</button>
    </form>
    {error && <p role="alert" className="admin-error">{error}</p>}
    <section className="card admin-section" aria-label="Public account results" aria-busy={busy}>
      {results.items.length ? <ul className="admin-rows">{results.items.map(account => <li key={account.id}>
        <div>
          <strong>{account.name}</strong><p>{account.email}</p>
          <Link href={`/admin/accounts/${account.id}`} prefetch={false}>View details for {account.name}</Link>
          <p>{account.status === "soft_deleted" ? "Soft deleted" : `${account.emailVerified ? "Verified" : "Unverified"} · ${account.status}`} · Created {account.createdAt.slice(0, 10)}</p>
          <p>Account reference {account.id}</p>
        </div>
      </li>)}</ul> : <p>No public accounts match this search.</p>}
      <div className="admin-actions">
        <button className="button" disabled={busy || page <= 1} onClick={() => browse(page - 1, search)}>Previous page</button>
        <p role="status">Page {page}</p>
        <button className="button" disabled={busy || page >= 400 || !results.more} onClick={() => browse(page + 1, search)}>Next page</button>
      </div>
    </section>
  </>;
}
