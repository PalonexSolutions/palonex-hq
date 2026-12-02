import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import pg from "pg";
import { proposal } from "../../features/connect/schema.ts";
import { applicantAction, applicantRequest, connectSitemap, publicOpportunities, reports, review, saveDraft,
  saveOpportunity, saveOrganization, staffRequest, submit } from "../../lib/server/connect.ts";

const url=process.env.TEST_DATABASE_URL;
if (!url||!["localhost","127.0.0.1"].includes(new URL(url).hostname)) throw new Error("Use local PostgreSQL.");
process.env.DATABASE_URL=url;

test("Connect preserves ownership, retry semantics, private notes, meeting history and reporting",async()=>{
  const db=new pg.Client({connectionString:url});
  const id=randomUUID(), owner=randomUUID(), slug=`fixture-${id}`;
  const actor={id:owner,name:"Connect fixture",email:`${owner}@example.test`};
  const other={...actor,id:randomUUID()};
  const manager={id:randomUUID(),role:"manager"} as const;
  const reviewer={id:randomUUID(),role:"reviewer"} as const;
  const viewer={id:randomUUID(),role:"viewer"} as const;
  const body=proposal.parse({title:"Fixture collaboration",kind:"technology partnership",summary:"Fixture summary",
    description:"Test proposal",objectives:"Test objective",technology:"",model:"",link:"",useOrganization:true,opportunity:slug});
  const opportunity={slug,title:"Fixture Connect opportunity",kind:body.kind,description:"Unpublished details",
    eligibility:"Synthetic eligibility",status:"draft",from:null} as const;
  const reportStart="2020-01-01",reportEnd="2020-01-01";
  await db.connect();
  try {
    await db.query(`INSERT INTO palonex_private.identity_user(id,name,email,"emailVerified","createdAt","updatedAt","consentVersion","consentedAt")
      VALUES($1,$2,$3,true,now(),now(),'fixture',now())`,[owner,actor.name,actor.email]);
    await db.query(`INSERT INTO palonex_private.admin_user(id,name,email,"emailVerified","createdAt","updatedAt")
      VALUES($1,'Fixture Connect reviewer',$1 || '@example.test',true,now(),now())`,[reviewer.id]);
    await db.query("INSERT INTO palonex_private.admin_staff(user_id,connect_role) VALUES($1,'reviewer')",[reviewer.id]);
    await saveOpportunity(manager,opportunity);
    assert.ok(!(await connectSitemap()).some(item=>item.slug===slug));
    await assert.rejects(saveDraft(actor,id,body),{status:409});
    await assert.rejects(saveOpportunity(reviewer,{...opportunity,status:"published",from:"draft"}),{status:403});
    await saveOpportunity(manager,{...opportunity,status:"published",from:"draft"});
    assert.ok((await publicOpportunities("Fixture Connect","technology partnership")).some(item=>item.slug===slug));
    assert.ok(!(await publicOpportunities("Fixture Connect","research collaboration")).some(item=>item.slug===slug));
    await saveDraft(actor,id,body);
    assert.equal(await staffRequest(id),null);
    await assert.rejects(submit(actor,id),{status:400});
    await saveOrganization(actor,{name:"Fixture organization",kind:"Research group",website:"",location:"",description:""});
    await Promise.all([submit(actor,id),submit(actor,id)]);
    assert.equal((await staffRequest(id))?.audit.filter(item=>item.action==="submitted").length,1);
    assert.equal((await staffRequest(id))?.item.organization?.name,"Fixture organization");
    assert.equal(await applicantRequest(other,id),null);
    await assert.rejects(applicantAction(other,id,"withdraw",""),{status:404});
    await assert.rejects(review(viewer,id,{action:"note",body:"Denied"}),{status:403});
    await assert.rejects(review(reviewer,id,{action:"status",from:"submitted",to:"accepted"}),{status:403});
    await assert.rejects(review(manager,id,{action:"status",from:"submitted",to:"accepted"}),{status:409});
    await db.query("UPDATE palonex_private.connect_request SET submitted_at='2020-01-01T12:00:00Z' WHERE id=$1",[id]);
    await review(reviewer,id,{action:"status",from:"submitted",to:"under_review"});
    await review(manager,id,{action:"assign",staff:reviewer.id});
    await review(reviewer,id,{action:"note",body:"Private fixture note"});
    await review(reviewer,id,{action:"information_requested",body:"Please supply context."});
    const detail=await applicantRequest(actor,id);
    assert.ok(detail?.informationPending);
    assert.ok(!JSON.stringify(detail).includes("Private fixture note"));
    assert.ok(!JSON.stringify(detail).includes(reviewer.id));
    await applicantAction(actor,id,"respond","Fixture response");
    await assert.rejects(applicantAction(actor,id,"respond","Second response"),{status:409});
    assert.equal((await applicantRequest(actor,id))?.informationPending,false);
    const day=(days:number)=>new Date(Date.now()+days*86_400_000).toISOString();
    const meeting={action:"meeting",at:day(1),zone:"Asia/Kolkata",kind:"phone",details:"Initial fixture call"} as const;
    await assert.rejects(review(reviewer,id,meeting),{status:403});
    await review(manager,id,meeting);
    await review(manager,id,{...meeting,at:day(2),details:"Updated fixture call"});
    assert.equal((await applicantRequest(actor,id))?.meetings[0].details,"Updated fixture call");
    assert.equal((await staffRequest(id))?.meetings.length,2);
    assert.ok((await staffRequest(id))?.audit.some(event=>event.action==="meeting_rescheduled"));
    await applicantAction(actor,id,"withdraw","");
    assert.equal((await applicantRequest(actor,id))?.meetings.length,0);
    assert.equal((await applicantRequest(actor,id))?.item.status,"withdrawn");
    const report=await reports(reportStart,reportEnd);
    assert.ok(report.some(item=>item.label==="Requests received"&&item.value==="1"));
    assert.ok(report.some(item=>item.label==="Open pipeline"&&item.value==="0"));
    await saveOpportunity(manager,{...opportunity,from:"published",status:"closed"});
    assert.ok(!(await connectSitemap()).some(item=>item.slug===slug));
  } finally {
    await db.query("DELETE FROM palonex_private.identity_user WHERE id=$1",[owner]);
    await db.query("DELETE FROM palonex_private.connect_audit WHERE opportunity=$1",[slug]);
    await db.query("DELETE FROM palonex_private.connect_opportunity WHERE slug=$1",[slug]);
    await db.query("DELETE FROM palonex_private.admin_user WHERE id=$1",[reviewer.id]);
    await db.end();
  }
});
