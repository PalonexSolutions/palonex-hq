"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
import { adminRequest } from "@/features/admin/client";
import { type ProfileInput, type ApplicationStatus, type OpportunityStatus, arrangements, opportunityTransitions, applicationTransitions } from "./schema";
import type { Opportunity, Interview } from "@/lib/server/internhub";

function ActionForm({endpoint,children,button,data,go,confirm}:{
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

const value = (fields:FormData,name:string) => String(fields.get(name) ?? "").trim();
const utc = (fields:FormData,name:string) => new Date(value(fields,name)+"Z").toISOString();
const display = (value:string) => value.replaceAll("_"," ");

export function ProfileForm({profile}:{profile?:ProfileInput}) {
  const fields = [
    ["education","Degree or education",160,true],["institution","Institution",160,true],["skills","Relevant skills",1000,true],
    ["experience","Project experience (optional)",1800,false],["location","City or region (optional)",120,false],
  ] as const;
  return <ActionForm endpoint="/api/internhub/profile" button="Save profile"
    data={data=>Object.fromEntries(fields.map(([key])=>[key,value(data,key)]))}>
    {fields.map(([key,title,max,required])=><label key={key}>{title}
      <textarea name={key} maxLength={max} required={required} rows={max>200?4:1} defaultValue={profile?.[key]}/>
    </label>)}
  </ActionForm>;
}

export function ApplyForm({slug}:{slug:string}) {
  return <ActionForm endpoint="/api/internhub/apply" button="Submit application" go={({id})=>`/internhub/applications/${id}`}
    data={form=>({opportunity:slug,statement:value(form,"statement"),consent:form.has("consent")})}>
    <label>Statement of interest (optional)<textarea name="statement" maxLength={2000} rows={5}/></label>
    <label className="internhub-check"><input type="checkbox" name="consent" required/>
      Share a snapshot of my profile and verified account name and email with authorized recruitment staff for this application.</label>
  </ActionForm>;
}
export function WithdrawForm({id}:{id:string}) {
  return <ActionForm endpoint="/api/internhub/withdraw" button="Withdraw application" data={()=>({id})}
    confirm="Withdraw this application? The original submission will remain in your history." />;
}

export function OpportunityForm({item}:{item?:Opportunity}) {
  const fields = [
    ["title","Title",140,true],["department","Department",100,true],["description","Description",3000,true],
    ["responsibilities","Responsibilities",2400,true],["skills","Required skills",1500,true],["eligibility","Eligibility",1500,true],
    ["education","Educational requirements",1000,false],["duration","Duration",100,true],["location","Location",120,false],
  ] as const;
  const status = item?.status ?? "draft";
  return <ActionForm endpoint="/api/admin/internhub/opportunity" button={item?"Save opportunity":"Create draft"}
    go={item?undefined:()=>"/admin/internhub/opportunities"} confirm={item?"Save the opportunity and its selected publication status?":undefined}
    data={form=>({
      ...Object.fromEntries(fields.map(([key])=>[key,value(form,key)])), slug:item?.slug ?? value(form,"slug"),
      arrangement:value(form,"arrangement"), openings:value(form,"openings")?Number(value(form,"openings")):null,
      opens_at:utc(form,"opens_at"),closes_at:utc(form,"closes_at"),status:value(form,"status"),version:item?.version??0,
    })}>
    <label>Slug<input name="slug" maxLength={80} required readOnly={Boolean(item)} defaultValue={item?.slug} pattern="[a-z0-9]+(?:-[a-z0-9]+)*"/></label>
    {fields.map(([key,title,max,required])=><label key={key}>{title}
      {max>200?<textarea name={key} required={required} maxLength={max} rows={4} defaultValue={item?.[key]}/>
        :<input name={key} required={required} maxLength={max} defaultValue={item?.[key]}/>}
    </label>)}
    <label>Work arrangement<select name="arrangement" defaultValue={item?.arrangement}>{arrangements.map(mode=><option key={mode} value={mode}>{display(mode)}</option>)}</select></label>
    <label>Number of confirmed openings<input name="openings" type="number" min={1} max={32767} defaultValue={item?.openings??""}/></label>
    <label>Applications open (UTC)<input name="opens_at" type="datetime-local" required defaultValue={item?.opens_at.toISOString().slice(0,16)}/></label>
    <label>Applications close (UTC)<input name="closes_at" type="datetime-local" required defaultValue={item?.closes_at.toISOString().slice(0,16)}/></label>
    <label>Publication status<select name="status" defaultValue={status}>{[status,...(item?opportunityTransitions[status]:[])].map((entry:OpportunityStatus)=>
      <option key={entry} value={entry}>{display(entry)}</option>)}</select></label>
  </ActionForm>;
}

export function ReviewForms({id,status,manager,staff,reviewer,interviews}:{id:string;status:ApplicationStatus;manager:boolean;
  staff:{id:string;name:string}[];reviewer:string|null;interviews:Interview[];
}) {
  const changes = applicationTransitions[status].filter(next=>manager || !["selected","rejected"].includes(next));
  const endpoint = "/api/admin/internhub/review";
  const active = interviews.find(item=>item.state==="invited" || item.state==="draft");
  const assignOptions = staff.map(member=><option key={member.id} value={member.id}>{member.name}</option>);
  return <>
    {changes.length>0 && <ActionForm endpoint={endpoint} button="Update status" confirm="Save this candidate-visible decision?"
      data={form=>({id,change:{action:"status",from:status,to:value(form,"status")}})}>
      <label>New status<select name="status">{changes.map(next=><option key={next} value={next}>{display(next)}</option>)}</select></label>
    </ActionForm>}
    <ActionForm endpoint={endpoint} button="Add private note" data={form=>({id,change:{action:"note",note:value(form,"note")}})}>
      <label>Internal evaluation note<textarea name="note" maxLength={2000} rows={4} required/></label>
    </ActionForm>
    {manager && <>
      <ActionForm endpoint={endpoint} button="Assign reviewer" data={form=>({id,change:{action:"assign",staff:value(form,"staff")||null}})}>
        <label>Reviewer<select name="staff" defaultValue={reviewer??""}><option value="">Unassigned</option>{assignOptions}</select></label>
      </ActionForm>
      {["shortlisted","interview"].includes(status) && <ActionForm endpoint={endpoint} button={active?"Save new interview schedule":"Schedule interview"}
        data={form=>({id,change:{action:"interview",scheduled_at:utc(form,"scheduled_at"),time_zone:value(form,"time_zone"),
          kind:value(form,"kind"),details:value(form,"details"),interviewer:value(form,"interviewer"),invite:form.has("invite")}})}>
        <label>Interview time (UTC)<input name="scheduled_at" type="datetime-local" required defaultValue={active?.scheduled_at.toISOString().slice(0,16)}/></label>
        <label>Display time zone (IANA)<input name="time_zone" defaultValue={active?.time_zone??"UTC"} maxLength={80} required/></label>
        <label>Interview type<select name="kind" defaultValue={active?.kind}>{["video","phone","in_person"].map(kind=><option key={kind} value={kind}>{display(kind)}</option>)}</select></label>
        <label>Meeting instructions<textarea name="details" required maxLength={1000} defaultValue={active?.details}/></label>
        <label>Interviewer<select name="interviewer" required defaultValue={active?.interviewer_id??""}><option value="">Select interviewer</option>{assignOptions}</select></label>
        <label className="internhub-check"><input name="invite" type="checkbox" defaultChecked={active?.state==="invited"}/> Show invitation to candidate</label>
      </ActionForm>}
      {active && <ActionForm endpoint={endpoint} button="Cancel interview" confirm="Cancel this interview?"
        data={()=>({id,change:{action:"cancel",id:active.id}})} />}
      {active?.state==="invited" && <ActionForm endpoint={endpoint} button="Complete interview"
        data={form=>({id,change:{action:"complete",id:active.id,evaluation:value(form,"evaluation")}})}>
        <label>Private interview evaluation<textarea name="evaluation" maxLength={2000} required/></label>
      </ActionForm>}
    </>}
  </>;
}
