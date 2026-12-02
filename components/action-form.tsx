"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
import { adminRequest } from "@/features/admin/client";

export function ActionForm({endpoint,children,button,data,go,confirm}:{
  endpoint:string;children?:ReactNode;button:string;data:(fields:FormData)=>object;
  go?:(result:{id?:string})=>string;confirm?:string;
}) {
  const router = useRouter();
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [saved,setSaved] = useState(false);
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || (confirm && !window.confirm(confirm))) return;
    const form = event.currentTarget;
    setBusy(true);
    setError("");
    setSaved(false);
    try {
      const result = await adminRequest<{id?:string}>(endpoint,"POST",data(new FormData(form)));
      setSaved(true);
      if (go) router.push(go(result)); else router.refresh();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Unable to save.");
    } finally { setBusy(false); }
  }
  return <form method="post" className="admin-form" onSubmit={submit}>
    <fieldset className="admin-form" disabled={busy}>
      {children}<button className="button primary" disabled={busy}>{busy?"Saving…":button}</button>
    </fieldset>
    {error && <p role="alert" className="admin-error">{error}</p>}
    {saved && <p role="status">Saved.</p>}
  </form>;
}
