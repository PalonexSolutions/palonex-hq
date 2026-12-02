"use client";

import { ActionForm } from "@/components/action-form";
import { active, kinds, transitions, type Proposal, type Organization, type Status } from "./schema";
import type { ManagedOpportunity } from "@/lib/server/connect";

const field = (form:FormData,key:string)=>String(form.get(key)??"").trim();
const label = (value:string)=>value.replaceAll("_"," ");
const kindOptions = kinds.map(kind=><option key={kind}>{kind}</option>);

export function OrganizationForm({value}:{value?:Organization}) {
  const fields = [["name","Organization name",140,true],["kind","Organization type",80,true],
    ["website","Website (HTTPS)",300,false],["location","Country or general location",100,false],
    ["description","Organization description",500,false]] as const;
  return <ActionForm endpoint="/api/connect/organization" button="Save organization"
    data={form=>({input:Object.fromEntries(fields.map(([key])=>[key,field(form,key)]))})}>
    {fields.map(([key,title,max,required])=><label key={key}>{title}
      <input name={key} type={key==="website"?"url":"text"} required={required} maxLength={max} defaultValue={value?.[key]}/>
    </label>)}
  </ActionForm>;
}
export function ProposalForm({id,value,opportunity,hasOrganization}:{id:string;value?:Proposal;opportunity?:string|null;hasOrganization:boolean}) {
  const fields = [["title","Proposal title",140,true],["summary","Summary",500,true],["description","Detailed proposal",3500,true],
    ["objectives","Objectives",1200,true],["technology","Relevant product or technology",160,false],
    ["model","Expected collaboration model",600,false],["link","Supporting link (HTTPS)",300,false]] as const;
  return <ActionForm endpoint="/api/connect/draft" button="Save draft" go={value?undefined:({id})=>`/connect/requests/${id}`}
    data={form=>({id,input:{...Object.fromEntries(fields.map(([key])=>[key,field(form,key)])),kind:field(form,"kind"),
      useOrganization:form.has("useOrganization"),opportunity:form.has("keepOpportunity")?opportunity:null}})}>
    <label>Collaboration type<select name="kind" defaultValue={value?.kind}>{kindOptions}</select></label>
    {fields.map(([key,title,max,required])=><label key={key}>{title}
      {max>=500?<textarea name={key} required={required} maxLength={max} rows={4} defaultValue={value?.[key]}/>
        :<input name={key} required={required} maxLength={max} type={key==="link"?"url":"text"} defaultValue={value?.[key]}/>}
    </label>)}
    {opportunity&&<label className="connect-check"><input type="checkbox" name="keepOpportunity" defaultChecked/> Apply to opportunity {opportunity}</label>}
    {hasOrganization&&<label className="connect-check"><input type="checkbox" name="useOrganization" defaultChecked={value?.useOrganization}/> Include my organization profile</label>}
  </ActionForm>;
}
export function SubmitProposal({id}:{id:string}) {
  return <ActionForm endpoint="/api/connect/submit" button="Submit proposal" data={form=>({id,consent:form.has("consent")})}>
    <label className="connect-check"><input type="checkbox" name="consent" required/>
      Share my saved proposal, verified name and email, and selected organization profile with authorized Connect staff.</label>
  </ActionForm>;
}
export function ApplicantActions({id,status,pending}:{id:string;status:Status;pending:boolean}) {
  if (!active(status)) return null;
  return <>
    {pending&&<ActionForm endpoint="/api/connect/respond" button="Send response" data={form=>({id,body:field(form,"body")})}>
      <label>Requested information<textarea name="body" required maxLength={2000} rows={4}/></label>
    </ActionForm>}
    <ActionForm endpoint="/api/connect/withdraw" button="Withdraw request" data={()=>({id})}
      confirm="Withdraw this proposal? Its history will be retained."/>
  </>;
}
export function OpportunityForm({value}:{value?:ManagedOpportunity}) {
  const status = value?.status??"draft";
  const options = !value?["draft"]:status==="draft"?["draft","published","closed"]:["published","closed"];
  return <ActionForm endpoint="/api/admin/connect/opportunity" button={value?"Save opportunity":"Create draft"}
    go={value?undefined:()=>"/admin/connect/opportunities"} data={form=>Object.fromEntries([
      ...["slug","title","kind","description","eligibility","status"].map(key=>[key,field(form,key)]),["from",value?.status??null]
    ])}>
    <label>Slug<input name="slug" maxLength={80} required readOnly={Boolean(value)} defaultValue={value?.slug} pattern="[a-z0-9]+(?:-[a-z0-9]+)*"/></label>
    <label>Title<input name="title" maxLength={140} required defaultValue={value?.title}/></label>
    <label>Collaboration type<select name="kind" defaultValue={value?.kind}>{kindOptions}</select></label>
    <label>Description<textarea name="description" maxLength={3000} rows={5} required defaultValue={value?.description}/></label>
    <label>Eligibility<textarea name="eligibility" maxLength={1500} rows={4} required defaultValue={value?.eligibility}/></label>
    <label>Publication status<select name="status" defaultValue={status}>{options.map(option=><option key={option}>{option}</option>)}</select></label>
  </ActionForm>;
}
export function ReviewForms({id,status,manager,reviewer,staff,meeting}:{id:string;status:Status;manager:boolean;reviewer:string|null;
  staff:{id:string;name:string}[];meeting?:{id:string;at:string;zone:string;kind:string;details:string}
}) {
  const endpoint = "/api/admin/connect/review";
  const options = transitions[status].filter(next=>manager||!["accepted","declined","closed"].includes(next));
  return <>
    {options.length>0&&<ActionForm endpoint={endpoint} button="Change status" confirm="Save this applicant-visible status?"
      data={form=>({id,change:{action:"status",from:status,to:field(form,"to")}})}>
      <label>New status<select name="to">{options.map(value=><option value={value} key={value}>{label(value)}</option>)}</select></label>
    </ActionForm>}
    <ActionForm endpoint={endpoint} button="Save private note" data={form=>({id,change:{action:"note",body:field(form,"body")}})}>
      <label>Private note or meeting outcome<textarea name="body" maxLength={2000} required rows={3}/></label>
    </ActionForm>
    <ActionForm endpoint={endpoint} button="Post applicant update" data={form=>({id,change:{action:field(form,"action"),body:field(form,"body")}})}>
      <label>Update type<select name="action"><option value="message">Message</option>
        {active(status)&&<option value="information_requested">Request information</option>}</select></label>
      <label>Applicant-visible message<textarea name="body" maxLength={2000} required rows={3}/></label>
    </ActionForm>
    {manager&&<>
      <ActionForm endpoint={endpoint} button="Assign reviewer" data={form=>({id,change:{action:"assign",staff:field(form,"staff")||null}})}>
        <label>Reviewer<select name="staff" defaultValue={reviewer??""}><option value="">Unassigned</option>
          {staff.map(member=><option key={member.id} value={member.id}>{member.name}</option>)}</select></label>
      </ActionForm>
      {active(status)&&<ActionForm key={meeting?.id??"new"} endpoint={endpoint} button={meeting?"Reschedule meeting":"Schedule meeting"}
        data={form=>({id,change:{action:"meeting",at:new Date(field(form,"at")+"Z").toISOString(),zone:field(form,"zone"),
          kind:field(form,"kind"),details:field(form,"details")}})}>
        <label>Meeting time (UTC)<input type="datetime-local" name="at" required defaultValue={meeting?.at.slice(0,16)}/></label>
        <label>Display time zone<input name="zone" maxLength={80} required defaultValue={meeting?.zone??"UTC"}/></label>
        <label>Meeting type<select name="kind" defaultValue={meeting?.kind}>{["phone","video","in_person"].map(value=>
          <option key={value} value={value}>{label(value)}</option>)}</select></label>
        <label>Applicant-visible meeting details<textarea name="details" required maxLength={1000} defaultValue={meeting?.details}/></label>
      </ActionForm>}
      {meeting&&<ActionForm endpoint={endpoint} button="Cancel meeting" confirm="Cancel this meeting?"
        data={()=>({id,change:{action:"meeting_cancelled",id:meeting.id}})}/>}
    </>}
  </>;
}
