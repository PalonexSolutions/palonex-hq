"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { adminRequest } from "@/features/admin/client";
import { statuses as connectStatuses } from "@/features/connect/schema";
import { applicationStatuses } from "./schema";
type Row = {id:string;title:string;status:string;created_at:string};

export function ApplicationSearch({initial, connect=false}:{initial:Row[];connect?:boolean}) {
  const noun = connect ? "requests" : "applications";
  const choices = connect ? connectStatuses.filter(status=>status!=="draft") : applicationStatuses;
  const [items,setItems] = useState(initial);
  const [page,setPage] = useState(1);
  const [filters,setFilters] = useState({q:"",status:""});
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  async function load(next:number, values=filters) {
    setBusy(true);setError("");
    try {
      const result = await adminRequest<{items:Row[]}>(connect?"/api/admin/connect/search":"/api/admin/internhub/search","POST",{...values,page:next});
      setItems(result.items);setPage(next);setFilters(values);
    } catch(error) { setError(error instanceof Error?error.message:"Search temporarily unavailable."); }
    finally { setBusy(false); }
  }
  function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void load(1,{q:String(data.get("q")??""),status:String(data.get("status")??"")});
  }
  return <>
    <form method="post" className="admin-form" onSubmit={submit}>
      <label>Search {noun}<input name="q" type="search" maxLength={120} placeholder={connect?"Organization, proposal or reference":"Candidate name, opportunity or reference"}/></label>
      <label>{connect?"Request":"Application"} status<select name="status"><option value="">All statuses</option>
        {choices.map(status=><option key={status} value={status}>{status.replaceAll("_"," ")}</option>)}</select></label>
      <button className="button primary" disabled={busy}>Search {noun}</button>
    </form>
    {error&&<p role="alert">{error}</p>}
    <section aria-label={connect?"Connect request results":"Application results"} aria-busy={busy}>
      {items.length?<ul className="admin-rows">{items.slice(0,20).map(item=><li key={item.id}>
        <Link className="text-link" href={`/admin/${connect?"connect/requests":"internhub/applications"}/${item.id}`}>{item.title}</Link>
        <span>{item.status.replaceAll("_"," ")} · <time dateTime={item.created_at}>{item.created_at.slice(0,10)}</time></span>
        <small>Reference {item.id}</small>
      </li>)}</ul>:<p>No {noun} match.</p>}
      <div className="admin-actions">
        <button className="button" disabled={busy||page===1} onClick={()=>load(page-1)}>Previous page</button>
        <p role="status">{busy?"Loading…":`Page ${page}`}</p>
        <button className="button" disabled={busy||items.length<=20||page===1000} onClick={()=>load(page+1)}>Next page</button>
      </div>
    </section>
  </>;
}
