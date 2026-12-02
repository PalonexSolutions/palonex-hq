import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import pg from "pg";
import { candidateApplication, openOpportunities, opportunitySitemap, recruitmentReport, reviewApplication,
  saveCandidateProfile, saveOpportunity, staffApplication, submitApplication, withdrawApplication } from "../../lib/server/internhub.ts";
import { opportunityInput } from "../../features/internhub/schema.ts";

const url = process.env.TEST_DATABASE_URL;
if (!url || !["localhost","127.0.0.1"].includes(new URL(url).hostname)) throw new Error("Use dedicated local PostgreSQL.");
process.env.DATABASE_URL = url;
test("InternHub recruitment lifecycle, application race, ownership, interviews and private audit",async()=>{
  const db = new pg.Client({connectionString:url});
  const candidate = {id:randomUUID(),name:"Candidate fixture",email:`${randomUUID()}@example.test`};
  const other = {...candidate,id:randomUUID()};
  const manager = {id:randomUUID(),role:"manager"} as const;
  const reviewer = {id:randomUUID(),role:"reviewer"} as const;
  const slug = `fixture-${randomUUID()}`;
  const day = (offset:number)=>new Date(Date.now()+offset*86_400_000).toISOString();
  const input = opportunityInput.parse({slug,title:"Synthetic internship",department:"Synthetic research",
    description:"Isolated role fixture", responsibilities:"Fixture tasks",skills:"Fixture skills",eligibility:"Fixture eligibility",
    education:"", duration:"Fixture duration",location:"",openings:null,arrangement:"remote",
    opens_at:day(-1),closes_at:day(2),status:"draft",version:0});
  await db.connect();
  try {
    await db.query(`INSERT INTO palonex_private.identity_user(id,name,email,"emailVerified","createdAt","updatedAt","consentVersion","consentedAt")
      VALUES ($1,$2,$3,true,now(),now(),'fixture',now())`,[candidate.id,candidate.name,candidate.email]);
    await db.query(`INSERT INTO palonex_private.admin_user(id,name,email,"emailVerified","createdAt","updatedAt")
      VALUES ($1,'Fixture manager',$1 || '@example.test',true,now(),now())`,[manager.id]);
    await db.query("INSERT INTO palonex_private.admin_staff(user_id,recruitment_role) VALUES ($1,'manager')",[manager.id]);
    await assert.rejects(saveOpportunity(reviewer,input),{status:403});
    await saveOpportunity(manager,input);
    await assert.rejects(submitApplication(candidate,slug,""),{status:409});
    assert.ok(!(await opportunitySitemap()).some(item=>item.slug===slug));
    await saveOpportunity(manager,{...input,status:"published",opens_at:day(1),version:1});
    assert.equal((await openOpportunities("Synthetic internship","Synthetic research","remote")).some(item=>item.slug===slug),false);
    await saveOpportunity(manager,{...input,status:"published",version:2});
    assert.equal((await openOpportunities("Synthetic internship","Synthetic research","remote")).some(item=>item.slug===slug),true);
    assert.equal((await openOpportunities("Synthetic internship","Synthetic research","hybrid")).some(item=>item.slug===slug),false);
    await assert.rejects(submitApplication(candidate,slug,""),{status:400});
    await saveCandidateProfile(candidate,{education:"Fixture degree",institution:"Fixture institution",skills:"Fixture skills",location:"",experience:""});
    const submissions = await Promise.allSettled([submitApplication(candidate,slug,"fixture statement"),submitApplication(candidate,slug,"fixture statement")]);
    const successes = submissions.filter(item=>item.status==="fulfilled");
    assert.equal(successes.length,1);
    const id = successes[0].value;
    assert.deepEqual(submissions.filter(item=>item.status==="rejected").map(item=>item.reason.status),[409]);
    assert.equal(await candidateApplication(other,id),null);
    await assert.rejects(withdrawApplication(other,id),{status:404});
    await assert.rejects(reviewApplication(reviewer,id,{action:"status",from:"submitted",to:"rejected"}),{status:403});
    await assert.rejects(reviewApplication(manager,id,{action:"status",from:"submitted",to:"selected"}),{status:409});
    await reviewApplication(reviewer,id,{action:"status",from:"submitted",to:"under_review"});
    await reviewApplication(reviewer,id,{action:"status",from:"under_review",to:"shortlisted"});
    await reviewApplication(reviewer,id,{action:"note",note:"Private evaluation fixture"});
    const interview = {action:"interview",scheduled_at:day(1),time_zone:"Asia/Kolkata",kind:"phone",
      details:"Initial instructions",interviewer:manager.id,invite:false} as const;
    await assert.rejects(reviewApplication(reviewer,id,interview),{status:403});
    await reviewApplication(manager,id,interview);
    assert.equal((await candidateApplication(candidate,id))?.interviews.length,0);
    await reviewApplication(manager,id,{...interview,invite:true});
    await reviewApplication(manager,id,{...interview,invite:true,scheduled_at:day(2),details:"Updated instructions"});
    const visible = await candidateApplication(candidate,id);
    assert.equal(visible?.app.status,"interview");
    assert.equal(visible?.interviews[0].details,"Updated instructions");
    assert.ok(!JSON.stringify(visible).includes(manager.id));
    assert.ok(!JSON.stringify(visible).includes("Private evaluation fixture"));
    assert.ok(visible?.events.some(event=>event.action==="interview_rescheduled"));
    const notifications = await db.query("SELECT kind FROM palonex_private.platform_notification WHERE owner_id=$1 AND module='internhub' ORDER BY source_id",[candidate.id]);
    assert.deepEqual(notifications.rows.map(row=>row.kind),["activity","activity","interview","interview"]);
    const staff = await staffApplication(id);
    assert.ok(staff?.events.some(event=>event.detail==="Private evaluation fixture"));
    await withdrawApplication(candidate,id);
    assert.equal((await candidateApplication(candidate,id))?.app.status,"withdrawn");
    assert.equal((await candidateApplication(candidate,id))?.interviews.length,0);
    const report = await recruitmentReport(day(-1).slice(0,10),day(1).slice(0,10));
    assert.ok(report.some(row=>row.group_name==="Opportunity"&&row.label===slug&&row.total===1));
    await db.query("UPDATE palonex_private.intern_opportunity SET opens_at=now()-interval '2 days',closes_at=now()-interval '1 day' WHERE slug=$1",[slug]);
    assert.ok(!(await opportunitySitemap()).some(item=>item.slug===slug));
    await assert.rejects(submitApplication(candidate,slug,""),{status:409});
    await saveOpportunity(manager,{...input,status:"closed",version:3});
    await assert.rejects(submitApplication(candidate,slug,""),{status:409});
    await saveOpportunity(manager,{...input,status:"archived",version:4});
    assert.ok(!(await opportunitySitemap()).some(item=>item.slug===slug));
  } finally {
    await db.query("DELETE FROM palonex_private.identity_user WHERE id=$1",[candidate.id]);
    await db.query("DELETE FROM palonex_private.intern_audit WHERE opportunity=$1",[slug]);
    await db.query("DELETE FROM palonex_private.intern_opportunity WHERE slug=$1",[slug]);
    await db.query("DELETE FROM palonex_private.admin_user WHERE id=$1",[manager.id]);
    await db.end();
  }
});
